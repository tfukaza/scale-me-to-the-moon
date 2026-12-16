import { InfrastructureRun } from '../../game/infrastructure/runtime';
import type { Infrastructure, Requests } from '../../game/infrastructure/plan';
import { connects } from '../../game/infrastructure/regions';
import { piece, requestSlip, type Piece, type RequestSlip } from '../../game/resources/order';
import { Slip } from './fleet-model';
import { pack } from './fleet-orders';
import type { Cluster } from './advanced-fleet-cluster';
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
}

/** A service can have several worker pools. Only name a pool when the
 * placement rules select a single one, and ask the scheduler why it refused. */
function backlog(
	run: InfrastructureRun,
	hostPads: Map<string, number>,
	workerPad: number | undefined,
	parcel: Parcel,
): Mark['diagnosis'] {
	const groups = run.controller.groups.filter((g) => g.spec.service === parcel.service);
	if (groups.length !== 1) return;
	const { spec, pending, completed } = groups[0];
	const hosts = run.controller.nodes.filter(
		({ spec: h }) => h.region === spec.region && (!spec.selector || h.pool === spec.selector),
	);
	const pool = hosts.length === 1 ? hosts[0] : undefined;
	const hostPad = pool && hostPads.get(pool.spec.id);
	if (pool && hostPad !== undefined && pending.length) {
		const reason = pool.reason(spec);
		if (reason) return { pad: hostPad, summary: 'Pod blocked · ' + reason };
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

/** Measure one customer job across redeliveries. Only a settled output can earn credit. */
function jobs(card: Cluster, run: InfrastructureRun, slip: Slip, hostPads: Map<string, number>) {
	const parcels = new Map<number, Parcel>();
	const interruptions = new Map<string, Mark>();
	let completed = 0;
	const queue = card.queue!;
	function finish(id: number, parcel: Parcel, at: number, from?: number) {
		const arrived = from !== undefined;
		const contents = arrived ? parcel.request.order.actual : [];
		const mark = pack(
			slip.mark(
				at,
				0,
				arrived ? 'reply' : 'drop',
				id,
				parcel.request.address + (arrived ? ' finished at ' + at + ' ms.' : ' still owed at close.'),
				from,
			),
			parcel.request,
			parcel.wanted,
			contents,
			arrived ? 'Result' : 'Held',
		);
		if (mark.slip?.complete) {
			completed++;
			slip.review = { box: mark };
		} else {
			mark.op = 'drop';
			if (arrived) mark.text = parcel.request.address + ' finished with the wrong parts.';
			else mark.diagnosis = backlog(run, hostPads, card.workerPads?.[parcel.service], parcel);
			// A requeued job can finish ahead of another that never started.
			// Trace the actual interrupted job without relabelling the one still owed.
			const retry = !arrived && interruptions.get(parcel.service);
			if (!slip.focus.has('completed')) slip.focus.set('completed', retry || mark);
		}
	}
	run.onJob = (event, id, at, service, node) => {
		const machine = hostPads.get(node ?? '');
		const worker = card.workerPads?.[service] ?? machine;
		const label = service + ' #' + id;
		if (event === 'queued') {
			const batch = card.batches![service];
			const incoming = batch.contents.map((part) => piece(part, id));
			const step = slip.mark(at, queue, 'wait', id, label + ' waiting in RabbitMQ.', 0, slip.duration);
			parcels.set(id, {
				service,
				request: requestSlip(at, 'Create', 'Package', label, incoming),
				wanted: batch.wanted.map((part) => piece(part, id)),
				step,
			});
			return;
		}
		const parcel = parcels.get(id)!;
		parcel.step.until = at;
		if (event === 'assigned') {
			parcel.step = slip.mark(
				at,
				worker!,
				'work',
				id,
				label + ' dispatched to ' + node + '.',
				queue,
				slip.duration,
			);
			if (worker !== machine)
				slip.mark(at + 4, machine!, 'work', id, node + ' received ' + label + '.', worker);
		} else if (event === 'retry') {
			parcel.step = slip.mark(
				at,
				queue,
				'wait',
				id,
				label + ' interrupted on ' + node + '. Same stamp back in the queue.',
				worker,
				slip.duration,
			);
			if (machine !== undefined && !interruptions.has(service)) {
				parcel.step.diagnosis = { pad: machine, summary: label + ' interrupted · ' + at / 1000 + ' s' };
				interruptions.set(service, parcel.step);
			}
		} else {
			finish(id, parcel, at, worker);
			parcels.delete(id);
		}
	};
	return () => {
		for (const [id, parcel] of parcels) finish(id, parcel, slip.duration);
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
	if (elapsed > wave.deadline && 2 * link.latencyMs > wave.deadline)
		return {
			pad: fiber.wan,
			summary: link.latencyMs + ' ms each way · ' + Math.round(elapsed) + ' ms total',
		};
}

/** Sample one reply per second, route and observed outcome. Gates use all responses. */
function reads(card: Cluster, run: InfrastructureRun, s: Slip) {
	const seen = new Set<string>();
	const trial = run.plan.workloads.find((w) => w.service === 'web' && w.version === 2);
	run.onResponse = (at, end, version, home, logged, want) => {
		const key = Math.floor(at / 1000);
		const stamp = key + '/' + home + '/' + version + '/' + logged + '/' + want;
		if (seen.has(stamp)) return;
		seen.add(stamp);
		const service = home ? card.services[home] : undefined;
		const lost = version === undefined;
		// The shared response observer does not disambiguate overlapping
		// waves. Only name a dependency when the request identifies one.
		const waves = run.demand.requests?.filter((w) => key >= w.at && key < w.until);
		const wave = waves?.length === 1 ? waves[0] : undefined;
		// During a trial either release is valid. Exposure is graded for the entire wave.
		const required = want ?? 1;
		const allowed = want === undefined && !!trial;
		const kit = (revision: number) => [piece(0, 'Sky', revision), piece(2, 'Sky', revision)];
		const wanted = kit(allowed && version === 2 ? 2 : required);
		const address = home ? home + ' · ' : '';
		const text =
			address +
			(lost
				? home
					? 'Blueprint read failed.'
					: 'No working entrance for this address.'
				: 'Sky via v' +
					version +
					' in ' +
					Number((end - at).toFixed(1)) +
					' ms.' +
					(card.logPad !== undefined ? (logged ? ' Logged.' : ' No log.') : ''));
		const source =
			version === 2 &&
			trial &&
			card.trialPad !== undefined &&
			at < (run.plan.workloads[0].rollAt || Infinity) * 1000
				? card.trialPad
				: service;
		const m = pack(
			s.mark(end, 0, lost ? 'drop' : 'reply', key, text, lost ? undefined : source),
			requestSlip(at, 'Read', 'Blueprint', 'Sky'),
			wanted,
			lost ? [] : kit(version),
			lost ? 'Blocked' : 'Result',
			wave?.deadline ?? 200,
		);
		if (home && service !== undefined && card.fiber)
			s.mark(at, service, 'read', key, 'DNS sent the crew to ' + home + '.', card.fiber.dns);
		if (lost && home && wave && card.fiber)
			m.diagnosis = dependencyFault(card.fiber, run.plan, wave, home, end - at);
		if (lost && !s.focus.has('service')) s.focus.set('service', m);
		if (card.logPad !== undefined && !lost) {
			if (logged) s.mark(end, card.logPad, 'write', key, 'Reply logged on the serving host.', service);
			else if (!s.focus.has('logged')) s.focus.set('logged', m);
		}
		if (want !== undefined && want !== version) {
			const field = want === 1 ? 'original' : 'updated';
			if (!s.focus.has(field)) s.focus.set(field, m);
		}
		if (want === undefined && (!s.focus.has('trial') || version === 2)) s.focus.set('trial', m);
		if (!lost && m.slip?.complete && (!s.review || want === 2)) s.review = { box: m };
	};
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
	const hosts = new Map(plan.hosts.map((h, i) => [h.id, card.hostPads[i]]));
	const close = card.batches ? jobs(card, run, s, hosts) : undefined;
	reads(card, run, s);
	if (card.fiber)
		s.mark(0, card.fiber.dns, 'work', 0, 'Address lifetime ' + plan.ttl + ' s · ' + plan.routing + '.', 0);
	const prior = new Map<string, string>();
	let crossings = 0;
	for (let second = 0; second < demand.duration; second++) {
		const at = 1000 * second;
		run.advanceTo(at + 1);
		const frame = run.snapshot();
		for (const node of frame.nodes) {
			const pad = hosts.get(node.id)!;
			const ready = node.pods.filter((p) => p.phase === 'ready').length;
			const signature = [node.phase, node.used, ready, node.pods.some((p) => p.phase === 'failed')].join('/');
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
				node.phase === 'ready' ? 'work' : 'off',
				second,
				node.id +
					' ' +
					(reclaimed ? 'Spot reclaimed' : node.phase) +
					' · ' +
					node.used +
					'/' +
					node.size +
					' slots · ' +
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
					hosts.get(fault.target) ?? card.services[fault.target] ?? card.fiber?.wan ?? card.hostPads[0];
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
			if (g.pending && prior.get(id) !== g.reason)
				s.mark(at, card.queue ?? 1, 'work', second, g.id + ' · ' + g.pending + ' waiting · ' + g.reason);
			prior.set(id, g.reason);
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
					1,
				);
				s.mark(
					at + 1000,
					card.fiber.destination,
					'work',
					second,
					'Circuit traffic · ' + total + ' crossings so far.',
					card.fiber.wan,
				);
			}
			crossings = total;
		}
	}
	const f = run.snapshot();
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
	return s.receipt(card.targets, { ...f, trial, completed });
}
