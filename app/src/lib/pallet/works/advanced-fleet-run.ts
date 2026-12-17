import { excluded } from '../../game/infrastructure/capacity';
import { InfrastructureRun } from '../../game/infrastructure/runtime';
import type { Infrastructure, Requests } from '../../game/infrastructure/plan';
import { connects, type Transit } from '../../game/infrastructure/regions';
import { piece, requestSlip, type Piece, type RequestSlip } from '../../game/resources/order';
import { Slip } from './fleet-model';
import { cableKey } from './cable-key';
import { pack, PackageNumbers } from './fleet-orders';
import type { Cluster } from './advanced-fleet-cluster';
import { HostedPods, occupants } from './hosted-pods';
import { RegionalIntake } from './regional-intake';
import type { ScheduleEntry } from './schedule-trace';
import type { Mark } from './types';

/** Apply independent equipment edits before mounting the real cluster. */
export function installed(card: Cluster, pins: readonly number[]): Infrastructure {
	if (pins.length !== card.sockets.length) throw RangeError('Fit each socket.');
	const p = structuredClone({ ...card.base, hosts: card.hosts, workloads: card.workloads });
	const room = new Map<number, number>();
	for (const [i, socket] of card.sockets.entries()) {
		const part = socket.parts[pins[i]];
		if (!part) throw RangeError('Missing part ' + i);
		part.hosts?.forEach((edit, j) => Object.assign(p.hosts[j], edit));
		part.workloads?.forEach((edit, j) => Object.assign(p.workloads[j], edit));
		if (part.reserve) room.set(part.reserve.host, (room.get(part.reserve.host) ?? 0) + part.reserve.slots);
		if (part.ttl !== undefined) p.ttl = part.ttl;
		if (part.routing) p.routing = part.routing;
		if (part.links) p.links = part.links;
	}
	for (const [i, slots] of room) p.hosts[i].width += slots;
	p.workloads = p.workloads.filter((w) => w.replicas > 0);
	return p;
}

interface Parcel {
	service: string;
	request: RequestSlip;
	wanted: Piece[];
	step: Mark;
	due?: number;
}

/** A service can have several worker pools. Only name a pool when the
 * placement rules select a single one, and ask the scheduler why it refused. */
function backlog(
	run: InfrastructureRun,
	hosts: HostedPods,
	workerPad: number | undefined,
	parcel: Parcel,
): Mark['diagnosis'] {
	if (parcel.step.op === 'work' && parcel.due !== undefined && parcel.due > run.now) {
		parcel.step.serviceEnd = parcel.due;
		return { pad: parcel.step.pad, summary: '#' + parcel.step.key + ' due at ' + parcel.due + ' ms · closed at ' + run.now + ' ms' };
	}
	const groups = run.controller.groups.filter((g) => g.spec.service === parcel.service);
	if (groups.length !== 1) return;
	const { spec, pending, completed } = groups[0];
	const pools = run.controller.nodes.filter(
		({ spec: h }) => h.region === spec.region && (!spec.selector || h.pool === spec.selector),
	);
	const pool = pools.length === 1 ? pools[0] : undefined;
	const hostPad = pool && hosts.pads.get(pool.spec.id);
	if (parcel.step.op === 'wait') {
		const blocked = hosts.conflict((w) => w === spec);
		if (blocked) return blocked;
	}
	if (pool && hostPad !== undefined && pending.length) {
		const reason = pool.reason(spec);
		if (reason) {
			// A missing GPU belongs to the host. Once that requirement is
			// met, an untolerated taint is edited on the requesting template.
			const template = hosts.templatePad(spec.id);
			const permission = template !== undefined && excluded(pool.taint, spec.tolerate) &&
				!pool.exclusion({ ...spec, tolerate: true });
			return { pad: permission ? template : hostPad, summary: 'Pod blocked · ' + reason };
		}
	}
	const pad = workerPad ?? hostPad;
	if (pad === undefined) return;
	const state = parcel.step.op === 'work' ? 'working' : 'queued';
	const capacity =
		spec.controller === 'CronJob'
			? spec.every + ' s CronJob'
			: spec.replicas + (spec.replicas === 1 ? ' Pod' : ' Pods');
	return { pad, summary: capacity + ' · ' + completed + ' done · #' + parcel.step.key + ' ' + state };
}

// Hardware is editable. The scheduler's immutable host id can still
// say GPU when this run has no accelerator installed.
function hostLabel(card: Pick<Cluster, 'sockets' | 'hostPads' | 'pads'>, run: InfrastructureRun, pad: number, id: string) {
	if (!card.sockets.some((socket) => socket.pad === pad && socket.podControl === 'hardware')) return id;
	const hardware = run.plan.hosts[card.hostPads.indexOf(pad)];
	return card.pads[pad].name + (hardware.gpu ? ' · GPU' : ' · CPU');
}

/** Measure one customer job across redeliveries. Only a settled output can earn credit. */
function jobs(card: Cluster, run: InfrastructureRun, slip: Slip, hosts: HostedPods) {
	const numbers = new PackageNumbers();
	const parcels = new Map<number, Parcel>();
	const interruptions = new Map<string, { at: number; pad: number }>();
	let completed = 0;
	const queue = card.queue!;
	function finish(parcel: Parcel, at: number, from?: number) {
		const arrived = from !== undefined;
		const contents = arrived ? parcel.request.order.actual : [];
		const mark = pack(
			slip.mark(
				at,
				0,
				arrived ? 'reply' : 'drop',
				parcel.step.key,
				parcel.request.address + (arrived ? ' finished at ' + at + ' ms.' : ' still owed at close.'),
				from,
			),
			parcel.request,
			parcel.wanted,
			contents,
			arrived ? 'Result' : 'Held',
		);
		// Settlement is observed locally, without another network leg.
		if (arrived) mark.departed = at;
		mark.deliveryId = parcel.step.deliveryId;
		if (mark.slip?.complete) {
			const product = card.batches![parcel.service].product;
			if (product) mark.product = parcel.step.product = product;
			else mark.deliverySummary = 'Package #' + mark.key + ' in ' + (at - parcel.request.at) + ' ms';
			completed++;
			slip.review = { box: mark };
		} else {
			mark.op = 'drop';
			if (arrived) mark.text = parcel.request.address + ' finished with the wrong parts.';
			else mark.diagnosis = backlog(run, hosts, card.workerPads?.[parcel.service], parcel);
			// A requeued job may already have finished. Keep the receipt on
			// the order still owed and point back to the interrupted host.
			const cut = interruptions.get(parcel.service);
			if (cut && parcel.step.op === 'wait') {
				mark.diagnosis = { pad: cut.pad, summary: '#' + mark.key + ' queued · host lost at ' + cut.at / 1000 + ' s' };
			}
			if (!slip.focus.has('completed')) slip.focus.set('completed', mark);
		}
	}
	run.onJob = (event, id, at, service, node, pod, start, due) => {
		const machine = hosts.pads.get(node ?? '');
		const worker = card.workerPads?.[service] ?? machine;
		const key = numbers.numberFor(id);
		const label = service + ' #' + key;
		if (event === 'queued') {
			const batch = card.batches![service];
			const incoming = batch.contents.map((part) => piece(part, key));
			const step = slip.mark(at, queue, 'wait', key, label + ' waiting in RabbitMQ.', 0, slip.duration);
			// The workload starts at admission, already inside the broker.
			step.departed = at;
			step.deliveryId = id;
			const request = requestSlip(at, 'Create', 'Package', label, incoming);
			step.inFlight = request;
			parcels.set(id, {
				service,
				request,
				wanted: batch.wanted.map((part) => piece(part, key)),
				step,
			});
			return;
		}
		const parcel = parcels.get(id)!;
		parcel.step.until = at;
		if (event === 'assigned') {
			// The scheduler reserves a Pod at dispatch. Its motor starts
			// after the actual four-millisecond transfer to the host.
			const host = hostLabel(card, run, machine!, node!);
			// A controller schedules the work. The only data transfer
			// recorded by the broker goes straight to the chosen host.
			if (worker !== machine)
				slip.mark(at, worker!, 'work', key, label + ' dispatched to ' + host + '.').inFlight = parcel.request;
			parcel.step = slip.mark(start!, machine!, 'work', key, host + ' received ' + label + '.', queue, slip.duration);
			parcel.step.deliveryId = id;
			parcel.step.departed = at;
			parcel.step.inFlight = parcel.request;
			parcel.due = due;
			if (pod !== undefined) parcel.step.workerSlot = hosts.slot(pod);
		} else if (event === 'retry') {
			// The broker still owns the unacknowledged delivery. No packet
			// travels back from a powerless host. Preserve FIFO position.
			parcel.step.stage = 'Held';
			parcel.step = slip.mark(
				at,
				queue,
				'wait',
				key,
				label + ' interrupted on ' + hostLabel(card, run, machine!, node!) + '. Same stamp back in the queue.',
				undefined,
				slip.duration,
			);
			parcel.step.deliveryId = id;
			parcel.step.retryAt = at;
			parcel.step.inFlight = parcel.request;
			if (machine !== undefined && !interruptions.has(service)) {
				parcel.step.diagnosis = { pad: machine, summary: label + ' interrupted · ' + at / 1000 + ' s' };
				interruptions.set(service, { at, pad: machine });
			}
		} else {
			if (node) hosts.released(node, at);
			finish(parcel, at, machine);
			parcels.delete(id);
		}
	};
	return () => {
		for (const parcel of parcels.values()) finish(parcel, slip.duration);
		return completed;
	};
}

/** Only attribute an absent dependency or a provably impossible round trip.
 * A late reply alone cannot distinguish line delay from a busy processor. */
function dependencyFault(
	fiber: NonNullable<Cluster['fiber']>,
	plan: Infrastructure,
	wave: Requests,
	home: string,
	elapsed: number,
): Mark['diagnosis'] {
	const via = wave.via;
	if (!via) return;
	const entries = plan.workloads.filter((w) => w.region === home && w.service === wave.service);
	if (!entries.length) return;
	if (entries.every((w) => !w.calls))
		return { pad: fiber.destination, summary: home + ' · ' + via + ' skipped' };
	if (entries.some((w) => w.calls !== via)) return;
	const slash = via.indexOf('/');
	const target = slash < 0 ? home : via.slice(0, slash);
	const service = via.slice(slash + 1);
	if (!plan.workloads.some((w) => w.region === target && w.service === service))
		return { pad: fiber.destination, summary: via + ' · 0 Pods' };
	if (target === home) return;
	const link = plan.links.find((l) => connects(l, home, target));
	if (!link) return { pad: fiber.wan, summary: home + ' → ' + target + ' · no WAN' };
	if (elapsed >= wave.deadline && 2 * link.latencyMs > wave.deadline)
		return {
			pad: fiber.wan,
			summary: link.latencyMs + ' ms each way · ' + wave.deadline + ' ms limit',
		};
}

/** Match each sampled response to its own private call. Show the attempt on
 * both sides of the WAN at its measured serialization boundary. An East-local
 * read goes straight to its neighbor and never crosses the private circuit. */
function dependencies(card: Cluster, run: InfrastructureRun, s: Slip, hosts: HostedPods) {
	const fiber = card.fiber;
	if (!fiber) return;
	const { dns, wan, destination } = fiber;
	const activity: Mark[] = [];
	hosts.fitted[wan].activity = hosts.fitted[destination].activity = activity;
	type Hop = { entrance: number; at: number; flight: Transit; reply: boolean; cut: boolean; deadline: number };
	const pending = new Map<number, Hop[]>();
	const introduced = new Set<number>();
	run.onDependency = (id, region, at, flight, reply, deadline) => {
		const entrance = card.services[region];
		if (entrance === undefined) return;
		const hops = pending.get(id) ?? [];
		const cut = flight.interrupted !== undefined && flight.interrupted < deadline;
		hops.push({ entrance, at, flight, reply, cut, deadline });
		pending.set(id, hops);
	};
	function observe(id: number, sample: boolean, end: number) {
		const hops = pending.get(id);
		if (!hops) return;
		pending.delete(id);
		// Keep interrupted calls even if an earlier request in the same
		// second already illustrated a deadline miss.
		if (!sample && !hops.some((h) => h.cut)) return;
		const firstCall = hops[0], last = hops[hops.length - 1];
		if (sample) {
			// The caller can serve other work during the downstream round trip.
			// Stop waiting when the answer reaches it, before the public reply.
			const until = last.reply ? Math.min(end, last.flight.due) : end;
			const wait = s.mark(
				firstCall.at, firstCall.entrance, 'wait', id, 'Sky #' + id + ' · waiting for edition', undefined, until,
			);
			wait.deliveryId = id;
			wait.waitingFor = 'read';
		}
		for (const { entrance, at, flight, reply, cut } of hops) {
			const { sent, due, interrupted } = flight;
			const source = reply ? destination : entrance;
			const target = reply ? entrance : destination;
			function leg(from: number, pad: number, start: number, end: number) {
				const op = reply ? 'reply' : 'read';
				const text = (sent === undefined ? 'Local' : 'WAN') + (reply ? ' · Return #' : ' · Call #') + id;
				const path = 2 * cableKey(from, pad) + Number(from > pad);
				// Give just the first complete trip a journal stop and the
				// shared pace's close look. Repeated flights stay on the floor.
				const first = !introduced.has(path) && interrupted === undefined;
				const mark: Mark = first ? s.mark(end, pad, op, id, text, from)
					: { at: end, pad, from, op, key: id, text };
				if (first) introduced.add(path);
				mark.deliveryId = id;
				mark.departed = start;
				if (interrupted !== undefined && interrupted <= end) {
					mark.cutAt = interrupted;
					// A caller deadline retires a pulse too, but the wire survived.
					if (cut) mark.loss = { kind: 'link', at: interrupted, from, to: pad, departed: start, due: end };
				}
				activity.push(mark);
			}
			if (sent === undefined) leg(source, target, at, due);
			else {
				leg(source, wan, at, sent);
				if (interrupted === undefined || interrupted > sent) leg(wan, target, sent, due);
			}
		}
		return last;
	}
	function finish(journal: readonly Mark[]) {
		// Disable only installed paths. Losing the public entrance does not
		// sever a private dependency or make a host disappear.
		const cables = new Set<number>();
		for (const log of [journal, activity])
			for (const m of log) if (m.from !== undefined) cables.add(cableKey(m.from, m.pad));
		for (const fault of run.demand.faults ?? []) {
			const { kind, target } = fault;
			function cut(cutFrom: number, pad: number) {
				if (!cables.has(cableKey(cutFrom, pad))) return;
				activity.push({
					pad, cutFrom, at: fault.at * 1000, until: fault.until * 1000,
					key: 0, op: 'work', text: kind + ' · ' + target,
				});
			}
			for (const [region, entrance] of Object.entries(card.services)) {
				if ((kind === 'fiber' || kind === 'region') && (target === '*' || region === target)) {
					cut(dns, entrance);
					cut(entrance, 0);
					if (kind === 'region') cut(entrance, destination);
				}
				if (!cables.has(cableKey(entrance, wan))) continue;
				for (const { a, b } of run.plan.links) {
					if (a !== region && b !== region) continue;
					if (
						(kind === 'link' && (target === '*' || target === a + '>' + b || target === b + '>' + a)) ||
						(kind === 'region' && (target === '*' || target === a || target === b))
					) {
						cut(entrance, wan);
						cut(wan, destination);
					}
				}
			}
		}
		activity.sort((a, b) => a.at - b.at);
	}
	return { observe, finish };
}

/** Sample one reply per second, route and observed outcome. Gates use all responses. */
function reads(card: Cluster, run: InfrastructureRun, s: Slip, hosts: HostedPods) {
	const seen = new Set<string>();
	const calls = dependencies(card, run, s, hosts);
	const intake = new RegionalIntake(card, run, hosts.fitted);
	if (card.logPad !== undefined) hosts.observeLogs();
	run.onResponse = (at, end, version, home, logged, want, id, cachedAddress, blockedPath, entryWorkload, refusedBy) => {
		// Retire the actual reservation before sampling the inspection journal.
		if (card.logPad !== undefined && id !== undefined)
			hosts.finishRead(id, logged && version !== undefined ? end : undefined);
		const key = Math.floor(at / 1000);
		// Two Deployments can serve the same edition even after rollout. Keep
		// their samples separate and follow the actual dispatch, not the timer.
		const service = home ? card.services[home] : undefined;
		const source = entryWorkload === undefined ? service : hosts.templatePad(entryWorkload) ?? service;
		const stamp = key + '/' + home + '/' + version + '/' + logged + '/' + want + '/' + cachedAddress + '/' + source + '/' + refusedBy;
		const hop = id === undefined ? undefined : calls?.observe(id, !seen.has(stamp), end);
		if (seen.has(stamp)) {
			if (card.fiber && id !== undefined) intake.response(id, end);
			return;
		}
		seen.add(stamp);
		const lost = version === undefined;
		// The shared response observer does not disambiguate overlapping
		// waves. Only name a dependency when the request identifies one.
		const waves = run.demand.requests?.filter((w) => key >= w.at && key < w.until);
		const wave = waves?.length === 1 ? waves[0] : undefined;
		// During a trial either release is valid. Exposure is graded for the entire wave.
		const required = want ?? 1;
		const allowed = want === undefined && card.trialPad !== undefined;
		const kit = (revision: number) => [piece(0, 'Sky', revision), piece(2, 'Sky', revision)];
		const wanted = kit(allowed && version === 2 ? 2 : required);
		const ticket = card.fiber ? id : undefined;
		const label = ticket === undefined ? 'Sky' : 'Sky #' + ticket;
		const closed = !home && cachedAddress && card.fiber
			? 'Cached ' + cachedAddress + (run.network.down('region', cachedAddress, at) ? ' · region down' : ' · public fiber down')
			: undefined;
		let missed = 'Blueprint read failed.';
		if (hop?.flight.interrupted !== undefined) {
			const section = (hop.flight.sent === undefined ? 'Local' : 'WAN') + (hop.reply ? ' return' : ' call');
			missed = section + (hop.cut ? ' interrupted' : ' · ' + Math.round(end - at) + ' ms deadline');
		} else if (card.fiber && blockedPath) {
			missed = blockedPath === 'private' ? 'Private path unavailable' : 'Public path unavailable';
		}
		const address = home ? home + ' · ' : '';
		const text =
			address +
			(lost
				? home
					? (ticket === undefined ? '' : '#' + ticket + ' · ') + missed
					: closed ?? 'No working entrance for this address.'
				: label + ' via v' +
					version +
					' in ' +
					Number((end - at).toFixed(1)) +
					' ms.' +
					(card.logPad !== undefined ? (logged ? ' Logged.' : ' No log.') : ''));
		const m = pack(
			s.mark(end, 0, lost ? 'drop' : 'reply', ticket ?? key, text, lost ? undefined : source),
			requestSlip(at, 'Read', 'Blueprint', label),
			wanted,
			lost ? [] : kit(version),
			lost ? 'Blocked' : 'Result',
			wave?.deadline ?? 200,
		);
		if (ticket !== undefined) m.deliveryId = ticket;
		if (card.fiber && closed) {
			m.diagnosis = { pad: card.fiber.dns, summary: closed };
			s.mark(at, card.fiber.dns, 'read', key, closed);
		}
		if (home && service !== undefined && card.fiber && ticket !== undefined) {
			// Lookup is instantaneous. The public call starts here, not a hop
			// before the customer arrived. Use its own traffic record.
			const entrance = 'fiber-' + home;
			const leg = run.traffic.legs.findLast((l) => l.id === ticket && !l.reply && l.from === entrance);
			if (leg) {
				const path = (cachedAddress ? 'cached ' : 'DNS → ') + home;
				const arrival = s.mark(leg.t1, service, 'read', ticket, label + ' · ' + path, card.fiber.dns);
				arrival.deliveryId = ticket;
				arrival.departed = leg.t0;
				if (leg.lost) arrival.cutAt = leg.t1;
			}
		}
		if (ticket !== undefined) intake.response(ticket, end, m, hop?.deadline);
		if (lost && home && wave && card.fiber && !m.diagnosis)
			m.diagnosis = dependencyFault(card.fiber, run.plan, wave, home, end - at);
		if (home && wave && !m.diagnosis && (lost || (want !== undefined && want !== version)))
			m.diagnosis = hosts.conflict((w) => refusedBy !== undefined ? w.id === refusedBy :
				w.region === home && w.service === wave.service);
		if (lost && refusedBy !== undefined && !m.diagnosis) {
			const pad = hosts.templatePad(refusedBy);
			if (pad !== undefined) {
				const count = hosts.fitted[pad].controller?.at(-1)?.ready;
				const load = count ? count + (count === 1 ? ' Pod' : ' Pods') + ' busy' : 'No capacity';
				m.diagnosis = { pad, summary: load + (wave ? ' · cannot meet ' + wave.deadline + ' ms' : '') };
			}
		}
		// A cached address is repairable. Prefer its actual rejection over a
		// simultaneous in-flight loss with no identified point of failure.
		if (lost && (!s.focus.has('service') || (closed && !s.focus.get('service')?.diagnosis)))
			s.focus.set('service', m);
		if (card.logPad !== undefined && !lost) {
			// The response confirms a host-local log. A sidecar or agent
			// never sends the request down a second, imaginary cable.
			if (logged) s.mark(end, card.logPad, 'write', key, 'Reply logged on the serving host.');
			else if (!s.focus.has('logged')) {
				m.diagnosis ??= hosts.conflict((w) => w.region === home && w.image === 'otel');
				s.focus.set('logged', m);
			}
		}
		if (want !== undefined && want !== version) {
			const field = want === 1 ? 'original' : 'updated';
			if (home && wave && !lost) m.diagnosis ??= hosts.readiness(home, wave.service);
			const prior = s.focus.get(field);
			if (!prior || (!prior.diagnosis && m.diagnosis)) s.focus.set(field, m);
		}
		if (want === undefined && (!s.focus.has('trial') || version === 2)) s.focus.set('trial', m);
		if (!lost && m.slip?.complete && (!s.review || want === 2)) s.review = { box: m };
	};
	return { calls, intake };
}

/** Point to an editable lease when there is only one. Multiple hosts or
 * circuits share one bill, with no evidence that a particular one is wrong. */
function leasePad(card: Cluster) {
	let pad: number | undefined;
	for (const socket of card.sockets) {
		if (socket.parts.length < 2 || !socket.parts.some((p) => p.hosts || p.reserve || p.links)) continue;
		if (pad !== undefined && pad !== socket.pad) return;
		pad = socket.pad;
	}
	return pad;
}

export function runCluster(card: Cluster, pins: readonly number[], seed: number) {
	const plan = installed(card, pins);
	const demand = {
		...card.demand,
		jobs: card.demand.jobs?.map((job) => {
			const spec = card.batches![job.service];
			return { ...job, workMs: spec.contents.length * spec.ms };
		}),
	};
	const run = new InfrastructureRun(plan, demand, seed);
	const s = new Slip(demand.duration * 1000);
	const hosts = new HostedPods(run, card.pads.length, card.hostPads);
	for (const [id, pad] of Object.entries(card.templatePads ?? {})) hosts.template(id, pad);
	const timers = run.controller.groups.flatMap(group => {
		const pad = card.workerPads?.[group.spec.service];
		if (pad === undefined || card.pads[pad].kind !== 'cron') return [];
		const entries: ScheduleEntry[] = [];
		hosts.fitted[pad].schedule = {
			kind: 'controller', entries,
			every: group.spec.controller === 'CronJob' ? group.spec.every : 0,
		};
		return group.spec.controller === 'CronJob' ? [{ group, entries }] : [];
	});
	const close = card.batches ? jobs(card, run, s, hosts) : undefined;
	const { calls, intake } = reads(card, run, s, hosts);
	if (card.fiber)
		s.mark(0, card.fiber.dns, 'work', 0, 'Address lifetime ' + plan.ttl + ' s · ' + plan.routing + '.', 0);
	const prior = new Map<string, string>();
	let crossings = 0;
	for (let second = 0; second < demand.duration; second++) {
		const at = 1000 * second;
		run.advanceTo(at + 1);
		// The controller issues a worker even if no packet is waiting.
		// Dispatch and completion stay on the separate job trace.
		for (const { group, entries } of timers) {
			const previous = entries.at(-1);
			if (previous?.value !== group.due || previous.waiting !== group.pending.length)
				entries.push({ at, value: group.due, waiting: group.pending.length });
		}
		const frame = run.snapshot();
		hosts.recordControllers(frame, at);
		for (const node of frame.nodes) {
			const pad = hosts.pads.get(node.id)!;
			hosts.record(node, at);
			const ready = node.pods.filter((p) => p.phase === 'ready').length;
			const content = occupants(node);
			const signature = [node.phase, node.used, ready, node.pods.some((p) => p.phase === 'failed'), content].join('/');
			if (prior.get(node.id) === signature) continue;
			prior.set(node.id, signature);
			const stalled = node.pods.some((p) => p.phase === 'failed') ? ' Readiness failed.' : '';
			const reclaimed =
				node.phase === 'offline' &&
				run.network.down('spot', node.region, at) &&
				plan.hosts.some((h) => h.id === node.id && h.purchase === 'spot');
			s.mark(
				at,
				pad,
				node.phase === 'ready' || node.phase === 'starting' ? 'work' : 'off',
				second,
				hostLabel(card, run, pad, node.id) +
					' ' +
					(reclaimed ? 'Spot reclaimed' : node.phase === 'starting' ? 'booting · ' + node.seconds + ' s until ready' : node.phase) +
					' · ' +
					node.used +
					'/' +
					node.size +
					' slots · ' + (content ? content + ' · ' : '') +
					ready +
					' Pods ready.' +
					stalled,
			);
		}
		for (const fault of demand.faults ?? [])
			// A Spot loss is already recorded on the affected host. The
			// region's web service can be healthy throughout the interruption.
			if (fault.at === second && fault.kind !== 'spot') {
				const pad =
					hosts.pads.get(fault.target) ?? card.services[fault.target] ?? card.fiber?.wan ?? card.hostPads[0];
				s.mark(
					at,
					pad,
					'work',
					second,
					fault.kind + ' · ' + fault.target + ' · ' + second + '–' + fault.until + ' s.',
				);
			}
		for (const g of frame.groups) {
			const id = 'pending/' + g.id;
			const signature = g.pending + '/' + g.reason;
			if (g.pending && prior.get(id) !== signature) {
				const blocked = hosts.conflict((w) => w.id === g.id);
				const mark = s.mark(at, blocked?.pad ?? card.templatePads?.[g.id] ?? card.queue ?? 1, 'work', second, g.id + ' · ' + g.pending + ' waiting · ' + g.reason);
				if (blocked) mark.diagnosis = blocked;
			}
			prior.set(id, signature);
		}
		run.advanceTo(at + 1000);
		if (card.fiber) {
			const total = run.network.transfers;
			if (total !== crossings) {
				s.mark(
					at + 1000,
					card.fiber.wan,
					'work',
					second,
					total - crossings + ' private crossings this second.',
				);
			}
			crossings = total;
		}
	}
	const f = run.snapshot();
	const overload = intake.majority(f.total - f.served);
	if (overload) s.focus.set('service', overload.first);
	// Keep the sampled reply at its destination. A known slot conflict
	// takes precedence over the logging control and the run-wide totals.
	const unlogged = s.focus.get('logged');
	if (unlogged && card.logPad !== undefined && f.logged < f.served)
		unlogged.diagnosis ??= { pad: card.logPad, summary: 'Run · ' + f.logged + '/' + f.served + ' replies logged' };
	const completed = close?.() ?? f.completed;
	const trial = (f.versions[2] ?? 0) - f.updated;
	if (card.fiber)
		s.focus.set(
			'crossings',
			s.mark(
				s.duration,
				card.fiber.wan,
				'work',
				0,
				f.crossings + ' WAN crossings · ' + f.transfer + ' cr transfer.',
			),
		);
	const note = [
		f.total ? f.served + '/' + f.total + ' timely.' : '',
		card.batches ? completed + ' ready · ' + f.retries + ' retries.' : '',
		card.trialPad !== undefined ? trial + ' trial v2 · ' + f.updated + ' later v2.' : '',
		f.cost + ' cr.',
		overload?.note ?? '',
	]
		.filter(Boolean)
		.join(' ');
	// The ledger includes idle capacity in rent. Each installed circuit
	// contributes one fixed credit even when it carried no traffic.
	const charges = [
		f.cost + ' cr',
		f.rent ? 'Rent ' + f.rent + (f.idle ? ' (' + f.idle + ' idle)' : '') : '',
		f.purchase ? 'Purchase ' + f.purchase : '',
		f.storage ? 'Storage ' + f.storage : '',
		f.managed ? 'Managed ' + f.managed : '',
		f.links.length ? 'Link fees ' + f.links.length : '',
		f.transfer ? 'Transfer ' + f.transfer : '',
	].filter(Boolean);
	const pad = leasePad(card);
	const bill = s.mark(s.duration, pad ?? 0, 'work', 0, charges.join(' · '));
	if (pad === undefined) bill.stage = 'Ledger';
	s.focus.set('cost', bill);
	if (s.review) s.review.note = note;
	const receipt = s.receipt(card.targets, { ...f, trial, completed }, hosts.finish());
	calls?.finish(receipt.marks);
	return receipt;
}
