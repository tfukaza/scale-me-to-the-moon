import type { Group } from '../../game/infrastructure/controller';
import type { InfrastructureRun } from '../../game/infrastructure/runtime';
import type { TrafficStay } from '../../game/traffic';
import { piece, requestSlip } from '../../game/resources/order';
import type { Slip } from './fleet-model';
import { pack } from './fleet-orders';
import type { HostedPods } from './hosted-pods';
import type { Mark } from './types';

export interface Reader {
	workload: string;
	pad: number;
	client: number;
	blueprint: { model: string; revision: number; parts: readonly number[] };
}

/** One client dispatch, including attempts that never acquired an address.
 * The ordinal stays stable when a different build allocates different Pod IDs. */
export interface ReadVisit {
	index: number;
	id?: number;
	service: string;
	/** Keep the requested address even when the journal skips this dispatch. */
	readonly address: string;
	at: number;
	due: number;
	pad?: number;
	host?: string;
	pod?: number;
	/** Stable display slot across hosts. Offset is the cell on this host. */
	slot?: number;
	offset?: number;
	arrive?: number;
	/** End of an actual outbound flight that never reached admission. */
	stopped?: number;
	/** CPU reservation. Removal can interrupt it before the booked end. */
	start?: number;
	end?: number;
	cutAt?: number;
	/** Departure on the public return leg. May be later than CPU finish. */
	returnAt?: number;
	delivered?: number;
	/** Customer expectation, never included in the address-only request. */
	readonly expected: number;
	version?: number;
	/** Undefined when the operation did not deliver a reply or did not observe logging. */
	logged?: boolean;
	diagnosis?: Mark['diagnosis'];
	status: 'ok' | 'wrong' | 'refused' | 'interrupted' | 'unavailable' | 'pending';
	/** Set only on a journey sampled into the physical journal. */
	mark?: Mark;
}

export interface ClusterReads {
	readonly client: number;
	readonly visits: readonly ReadVisit[];
	/** Project a real terminal receipt without adding a new stop or changing pace. */
	receipt(visit: ReadVisit): Mark | undefined;
}

/** Report only the reader's reservations. An unrelated worker may be ready
 * on the same host, or have its own backlog of pending Pods. */
function lookupMiss(
	run: InfrastructureRun, hosts: HostedPods, group: Group, pad: number, at: number,
	visit: ReadVisit, refusedBy?: string, powerPad?: number,
): Mark['diagnosis'] {
	const { nodes } = run.controller;
	const { ready, spec, pending } = group;
	if (pending.length && (!ready || refusedBy === spec.id)) {
		const blocked = hosts.shortage((w) => w.id === spec.id);
		if (blocked) {
			const { needed, pool } = blocked;
			return {
				pad: blocked.pad,
				summary: 'Reader needs ' + needed + (needed === 1 ? ' slot' : ' slots') +
					' · ' + (pool.size - pool.used) + ' free on ' + pool.spec.id,
			};
		}
	}
	if (refusedBy === spec.id) {
		// Admission tests only the chosen Pod. A different ready Pod
		// may already have room, especially just after scaling up.
		const host = visit.host ? visit.host + ' · ' : '';
		return { pad: visit.pad ?? pad, summary: host + 'Pod busy · ' + ms(visit.due - at) + ' limit' };
	}
	if (ready) return;
	const feed = nodes[0]?.spec;
	if (powerPad !== undefined && feed && nodes.length > 1 &&
		run.network.down('zone', feed.region + '/' + feed.zone, at) &&
		nodes.every((n) => n.phase === 'offline' && n.spec.region === feed.region && n.spec.zone === feed.zone))
		return { pad: powerPad, summary: 'Zone ' + feed.zone + ' off · ' + nodes.length + ' hosts · 0 ready Pods' };
	let starting = 0;
	for (const pod of group.pods.values()) if (pod.phase === 'starting') starting++;
	return {
		pad, summary: '0/' + group.desired + ' Pods ready' +
			(starting ? ' · ' + starting + ' starting' : '') + (pending.length ? ' · ' + pending.length + ' pending' : ''),
	};
}

const ms = (value: number) => Number(value.toFixed(2)) + ' ms';

/** The service chooses a Pod at dispatch. Its host receives the only
 * incoming flight. The Pod controller neither forwards nor settles it. */
function traceRead(s: Slip, client: number, v: ReadVisit, label: string) {
	const { id, pad: host, start, end, slot } = v;
	const arrive = v.arrive ?? v.stopped;
	if (id === undefined || host === undefined || arrive === undefined || arrive <= v.at) return;
	const waited = start !== undefined && start > arrive;
	const visit = s.mark(arrive, host, waited ? 'wait' : 'read', id,
		label + (v.stopped !== undefined ? ' · interrupted' : waited ? ' · waiting for a reader Pod' : ' · reached ' + v.host),
		client, waited ? start : end);
	visit.departed = v.at;
	visit.deliveryId = id;
	visit.workerSlot = slot;
	if (v.stopped !== undefined) visit.cutAt = arrive;
	if (!waited) return visit;
	visit.waitingFor = 'read';
	const service = s.mark(start, host, 'read', id, label + ' · waited ' + ms(start - arrive), undefined, end);
	service.deliveryId = id;
	service.workerSlot = slot;
	return service;
}

function dispatchLabel(visit: ReadVisit) {
	return (visit.id === undefined ? 'requested at ' : 'sent at ') + ms(visit.at);
}

/** The sample journal and a manually selected dispatch use exactly the
 * same receipt. Do not retain the run or duplicate thousands of manifests. */
function readLog(client: number, model: string, parts: readonly number[], shared: boolean) {
	const visits: ReadVisit[] = [];
	const selected = new WeakMap<ReadVisit, Mark>();
	function receipt(v: ReadVisit, journal?: Slip) {
		const { id, at, delivered, version, diagnosis, status } = v;
		if (delivered === undefined) return;
		const known = v.mark ?? selected.get(v);
		if (known) return known;
		const op = version === undefined ? 'drop' : 'reply';
		const key = id ?? v.index + 1;
		const elapsed = ms(delivered - at);
		const text = version !== undefined ? model + ' v' + version + ' returned in ' + elapsed + '.'
			: status === 'unavailable' ? 'No ready Pod for this read.'
			: status === 'refused' ? 'Read refused after ' + elapsed + '.' : 'Read failed after ' + elapsed + '.';
		const mark: Mark = journal ? journal.mark(delivered, client, op, key, text)
			: { at: delivered, pad: client, op, key, text };
		mark.deliveryId = id;
		if (v.returnAt !== undefined && v.returnAt < delivered) {
			mark.from = v.pad;
			mark.departed = v.returnAt;
			if (version === undefined) mark.cutAt = delivered;
		}
		if (status === 'refused' && v.pad !== undefined)
			mark.loss = { kind: 'refused', at: delivered, from: v.pad };
		if (diagnosis) mark.diagnosis = diagnosis;
		const wanted = parts.map(part => piece(part, model, v.expected));
		const actual = version === undefined ? [] : parts.map(part => piece(part, model, version));
		pack(mark, requestSlip(at, 'Read', 'Blueprint', v.address), wanted, actual,
			version === undefined ? 'Blocked' : 'Result', v.due - at);
		if (shared) {
			const sent = dispatchLabel(v);
			if (version === undefined) {
				mark.text = model + ' · ' + sent + ' · ' + (mark.loss ? 'Refused' : text) +
					(diagnosis ? ' · ' + diagnosis.summary : '');
			} else {
				const queue = v.start !== undefined && v.arrive !== undefined && v.start > v.arrive
					? ' · waited ' + ms(v.start - v.arrive) : '';
				mark.text = model + ' v' + version + ' · ' + sent + queue + ' · ' + elapsed + ' total';
			}
		}
		if (v.logged !== undefined) mark.text += v.logged ? ' · logged' : ' · no log';
		if (journal) v.mark = mark;
		else selected.set(v, mark);
		return mark;
	}
	return { visits, receipt, client };
}

/** Capture all public dispatches before the application samples its journal.
 * Only the first Pod owns the public crossing. A collector or worker on
 * the same host is not an extra stop. */
export function trackReads(
	run: InfrastructureRun, hosts: HostedPods, client: number,
	blueprint: { model: string; parts: readonly number[]; revision?: number },
	admitted?: (visit: ReadVisit, stay: Readonly<TrafficStay>) => void,
) {
	const { model, parts, revision } = blueprint;
	const reads = readLog(client, model, parts, !!run.demand.jobs?.length);
	const pending = new Map<number | undefined, ReadVisit>();
	run.onDispatch = (at, due, service, id, host, pod, request) => {
		const visit: ReadVisit = { index: reads.visits.length, id, service, address: model, at, due, host, pod,
			expected: revision ?? request?.want ?? 1, status: 'pending' };
		if (host !== undefined) visit.pad = hosts.pads.get(host);
		if (pod !== undefined) visit.slot = hosts.slot(pod);
		reads.visits.push(visit);
		// No address means no packet ID. That failure is reported in
		// the same engine call, before the next request can be dispatched.
		pending.set(id, visit);
	};
	run.onAdmission = (stay, _region, entry) => {
		if (!entry) return;
		const { id, arrive: at, start, end } = stay;
		const visit = pending.get(id)!;
		visit.arrive = at;
		if (!stay.rejected) {
			visit.start = start;
			visit.end = end;
		}
		admitted?.(visit, stay);
	};
	function settle(id: number | undefined, end: number, version?: number, home?: string, refusedBy?: string) {
		const v = pending.get(id)!;
		pending.delete(id);
		v.delivered = end;
		v.version = version;
		if (id !== undefined && home && v.pad !== undefined) {
			const entrance = 'fiber-' + home;
			if (v.arrive === undefined) {
				v.stopped = run.traffic.legs.findLast(l => l.id === id && !l.reply && l.from === entrance)?.t1;
			} else if (v.start !== undefined) {
				v.returnAt = run.traffic.legs.findLast(l => l.id === id && l.reply && l.from === entrance)?.t0;
			}
		}
		const ok = version === v.expected;
		v.status = ok ? 'ok' : version !== undefined ? 'wrong' : refusedBy !== undefined ? 'refused'
			: v.pod === undefined ? 'unavailable' : 'interrupted';
		return v;
	}
	function finish(onCut?: (visit: ReadVisit) => void) {
		// Placements are recorded after the controller tick. Use the
		// physical layout at dispatch, not the potentially repacked return.
		for (const v of reads.visits) if (v.pad !== undefined && v.pod !== undefined) {
			const positions = hosts.fitted[v.pad].host!.placements;
			v.offset = positions.findLast(frame => frame.at <= v.at)?.pods.find(p => p.id === v.pod)?.offset;
			if (v.status !== 'interrupted') continue;
			// Failure can be observed at the next scheduled arrival or
			// service end, later than the controller actually lost the Pod.
			const cut = positions.find(f => f.at > v.at && f.at <= v.delivered! &&
				!f.pods.some(p => p.id === v.pod && (p.ready || p.draining)));
			if (!cut) continue;
			v.cutAt = cut.at;
			const reason = cut.phase === 'offline' ? 'offline' : cut.phase === 'idle' ? 'lease ended' : 'Pod stopped';
			v.diagnosis = { pad: v.pad, summary: v.host + ' · ' + reason + ' at ' + ms(cut.at) };
			onCut?.(v);
		}
		return reads;
	}
	return { reads, settle, finish };
}

/** Every dispatch has its own compact record. Sample a hit and a miss
 * per second and the first answer from each actual Pod. A fixed-rate
 * workload can otherwise always sample the same round-robin endpoint. */
export function observeReads(
	s: Slip, run: InfrastructureRun, hosts: HostedPods, reader: Reader, powerPad?: number,
) {
	const group = run.controller.groups.find(g => g.spec.id === reader.workload);
	const { model, revision } = reader.blueprint;
	const samples = new Set<number>();
	const answered = new Set<number>();
	const traced = new Set<number>();
	const services = new Set(run.plan.workloads.map(w => w.service));
	let queuedSuccess = false, refusedAt: number | undefined, correct = 0;

	const trace = trackReads(run, hosts, reader.client, reader.blueprint, (visit, stay) => {
		const { id, arrive: at, start } = stay;
		const pad = visit.pad;
		if (pad === undefined) return;
		const log = hosts.fitted[pad].admissions ??= { reached: 0, waited: 0, refused: 0, events: [] };
		log.reached++;
		if (stay.rejected) {
			log.refused++;
			log.events.push({ at, pad, key: id, deliveryId: id, op: 'drop', text: model + ' refused',
				loss: { kind: 'refused', from: pad, at } });
		} else if (start > at) {
			log.waited++;
			log.events.push({ at, until: start, pad, key: id, deliveryId: id, op: 'wait',
				waitingFor: 'read', text: model + ' · waiting for a reader Pod' });
		}
	});
	run.onResponse = (at, end, version, home, _logged, _want, id, _cached, _blocked, _entry, refusedBy) => {
		const v = trace.settle(id, end, version, home, refusedBy);
		const ok = v.status === 'ok';
		if (ok) correct++;
		else if (version !== undefined)
			v.diagnosis = { pad: reader.pad, summary: model + ' v' + version + ' · expected v' + revision };
		else if (!services.has(v.service))
			v.diagnosis = { pad: reader.pad, summary: 'No reader for ' + v.service };
		else if (group)
			v.diagnosis = lookupMiss(run, hosts, group, reader.pad, at, v, refusedBy, powerPad);

		const waited = v.start !== undefined && v.arrive !== undefined && v.start > v.arrive;
		const firstWait = !queuedSuccess && ok && waited && (refusedAt === undefined || at >= refusedAt);
		const firstRefusal = refusedAt === undefined && refusedBy === reader.workload;
		const opening = version !== undefined && v.pod !== undefined && !answered.has(v.pod);
		const sample = 2 * Math.floor(at / 1000) + Number(ok);
		if (samples.has(sample) && !opening && !firstWait && !firstRefusal) return;
		samples.add(sample);
		if (v.pod !== undefined && version !== undefined) answered.add(v.pod);
		queuedSuccess ||= firstWait;
		if (firstRefusal) {
			refusedAt = at;
			queuedSuccess = false;
		}

		const label = model + ' · ' + dispatchLabel(v);
		const service = traceRead(s, reader.client, v, label);
		if (service && v.slot !== undefined && id !== undefined && version !== undefined) {
			const host = hosts.fitted[service.pad].host!;
			const rail = host.reads ??= [];
			if ((!rail.length || opening || firstWait) && service.until !== undefined && service.until > service.at &&
				(!rail.length || rail[rail.length - 1].end <= service.at)) {
				rail.push({ id, slot: v.slot, start: service.at, end: service.until, queued: waited, version });
			}
		}
		if (id !== undefined && (waited || v.status === 'refused')) traced.add(id);
		const mark = trace.reads.receipt(v, s)!;
		if (!ok) {
			const prior = s.focus.get('service');
			if (!prior || (!prior.diagnosis && mark.diagnosis)) s.focus.set('service', mark);
		} else if (!s.review) s.review = { box: mark };
	};
	return () => {
		const reads = trace.finish(v => {
			if (v.mark) v.mark.diagnosis = v.diagnosis;
		});
		for (const { admissions } of hosts.fitted) {
			if (!admissions) continue;
			const { events } = admissions;
			let n = 0;
			for (const event of events) if (!traced.has(event.key)) events[n++] = event;
			events.length = n;
		}
		return { correct, reads };
	};
}
