import type { Group } from '../../game/infrastructure/controller';
import type { InfrastructureRun } from '../../game/infrastructure/runtime';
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

/** Report only the reader's reservations. An unrelated worker may be ready
 * on the same host, or have its own backlog of pending Pods. */
function lookupMiss(
	run: InfrastructureRun, hosts: HostedPods, group: Group, pad: number, at: number,
	refusedBy?: string, deadline?: number, powerPad?: number,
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
		const load = ready + (ready === 1 ? ' Pod busy' : ' Pods busy');
		return { pad, summary: load + (deadline === undefined ? '' : ' · cannot meet ' + deadline + ' ms') };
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

/** A response does not identify which of two overlapping waves sent it. */
function readDeadline(run: InfrastructureRun, service: string | undefined, at: number) {
	let deadline: number | undefined;
	for (const wave of run.demand.requests ?? []) {
		if (wave.service !== service || at < wave.at * 1000 || at >= wave.until * 1000) continue;
		if (deadline !== undefined && deadline !== wave.deadline) return;
		deadline = wave.deadline;
	}
	return deadline;
}

interface ReadTrace {
	route: Pick<Mark, 'loss' | 'from' | 'departed' | 'cutAt'>;
	wait?: number;
	service?: Mark;
}

/** One public leg each way. The reader hands the call to its selected host
 * at arrival and takes the answer at departure without another network hop. */
function traceRead(
	s: Slip, run: InfrastructureRun, hosts: HostedPods, reader: Reader, id: number, home: string, label: string,
): ReadTrace | undefined {
	const entrance = 'fiber-' + home;
	const call = run.traffic.legs.findLast((l) => l.id === id && !l.reply && l.from === entrance);
	if (!call) return;
	const host = hosts.pads.get(call.to);
	const input = s.mark(call.t1, reader.pad, 'read', id, label + ' · blueprint request', reader.client);
	input.deliveryId = id;
	input.departed = call.t0;
	if (call.lost) input.cutAt = call.t1;
	if (call.lost || host === undefined) return;
	const stay = run.traffic.stays.findLast((v) => v.id === id && v.node === call.to && v.arrive === call.t1);
	if (!stay) return;
	const { arrive, start, end } = stay;
	const waited = start > arrive;
	const visit = s.mark(arrive, host, waited ? 'wait' : 'read', id,
		label + (waited ? ' · waiting for a reader Pod' : ' · reached ' + call.to), reader.pad, waited ? start : end);
	visit.departed = arrive;
	visit.deliveryId = id;
	if (stay.rejected) return { route: { loss: { kind: 'refused', at: arrive, from: host } } };
	let service = visit;
	if (waited) {
		visit.waitingFor = 'read';
		service = s.mark(start, host, 'read', id, label + ' · waited ' + ms(start - arrive), undefined, end);
		service.deliveryId = id;
	}
	const reply = run.traffic.legs.findLast((l) => l.id === id && l.reply && l.from === entrance);
	// A host can lose power after admitting a wait and before returning
	// the data. Retain that queue observation exactly once without a flight.
	if (!reply) return { route: {}, service, wait: start - arrive };
	const output = s.mark(reply.t0, reader.pad, 'reply', id, label + ' · return from ' + call.to, host);
	output.departed = reply.t0;
	output.deliveryId = id;
	return {
		route: { from: reader.pad, departed: reply.t0, cutAt: reply.lost ? reply.t1 : undefined },
		service,
		wait: start - arrive,
	};
}

/** Count every response. Keep a success and a miss per dispatch second,
 * the first queued success, and a refusal alongside the next queued success. */
export function observeReads(
	s: Slip, run: InfrastructureRun, hosts: HostedPods, reader: Reader, powerPad?: number,
): () => number {
	const group = run.controller.groups.find((g) => g.spec.id === reader.workload);
	const { model, parts, revision } = reader.blueprint;
	const shared = !!run.demand.jobs?.length;
	const wanted = parts.map((part) => piece(part, model, revision));
	const samples = new Set<number>();
	const waiting = new Set<number>();
	// The inspector samples receipts. The rack still sees every admission,
	// including waits that outlive the observation window.
	const traced = new Set<number>();
	let queuedSuccess = false, refusedAt: number | undefined, correct = 0;
	run.onAdmission = (stay, _region, entry) => {
		if (!entry) return;
		const pad = hosts.pads.get(stay.node);
		if (pad === undefined) return;
		const log = hosts.fitted[pad].admissions ??= { reached: 0, waited: 0, refused: 0, events: [] };
		const { id, arrive: at, start } = stay;
		log.reached++;
		if (!stay.rejected) hosts.admitted(id);
		if (stay.rejected) {
			log.refused++;
			log.events.push({ at, pad, key: id, deliveryId: id, op: 'drop', text: model + ' refused',
				loss: { kind: 'refused', from: pad, at } });
		} else if (start > at) {
			if (!queuedSuccess) waiting.add(id);
			log.waited++;
			log.events.push({ at, until: start, pad, key: id, deliveryId: id, op: 'wait',
				waitingFor: 'read', text: model + ' · waiting for a reader Pod' });
		}
	};
	run.onResponse = (at, end, version, home, _logged, _want, id, _cached, _blocked, _entry, refusedBy) => {
		const slot = id === undefined ? undefined : hosts.finishRead(id);
		const ok = version === revision;
		if (ok) correct++;
		const waited = id !== undefined && waiting.delete(id);
		const firstWait = !queuedSuccess && ok && waited && (refusedAt === undefined || at >= refusedAt);
		const firstRefusal = refusedAt === undefined && refusedBy === reader.workload;
		const sample = 2 * Math.floor(at / 1000) + Number(ok);
		if (samples.has(sample) && !firstWait && !firstRefusal) return;
		samples.add(sample);
		queuedSuccess ||= firstWait;
		if (firstRefusal) {
			refusedAt = at;
			queuedSuccess = false;
		}
		const text = version === undefined
			? end === at ? 'No ready Pod for this read.' : 'Read failed after ' + ms(end - at) + '.'
			: model + ' v' + version + ' returned in ' + ms(end - at) + '.';
		// The engine also numbers newly placed Pods. A dispatch time identifies
		// the same crew's read across builds, even when that number changes.
		const sent = (id === undefined ? 'requested at ' : 'sent at ') + ms(at);
		const label = model + ' · ' + sent;
		const trace = id !== undefined && home ? traceRead(s, run, hosts, reader, id, home, label) : undefined;
		const service = trace?.service;
		if (service && slot !== undefined && id !== undefined && version !== undefined) {
			service.workerSlot = slot;
			// Follow an opening delivery, the first queued one and the next
			// queued one after a refusal. All reservations drive their fans.
			const host = hosts.fitted[service.pad].host!;
			const reads = host.reads ??= [];
			if ((!reads.length || firstWait) && service.until !== undefined && service.until > service.at &&
				(!reads.length || reads[reads.length - 1].end <= service.at)) {
				reads.push({ id, slot, start: service.at, end: service.until, queued: !!trace.wait, version });
			}
		}
		if (id !== undefined && (trace?.wait || trace?.route.loss)) traced.add(id);
		const m = s.mark(end, reader.client, version === undefined ? 'drop' : 'reply', id ?? sample, text);
		if (id !== undefined) m.deliveryId = id;
		if (trace) Object.assign(m, trace.route);
		const actual = version === undefined ? [] : parts.map((part) => piece(part, model, version));
		const deadline = readDeadline(run, group?.spec.service, at);
		pack(m, requestSlip(at, 'Read', 'Blueprint', model), wanted, actual,
			version === undefined ? 'Blocked' : 'Result', deadline);
		if (!ok) {
			if (version !== undefined)
				m.diagnosis = { pad: reader.pad, summary: model + ' v' + version + ' · expected v' + revision };
			else if (group)
				m.diagnosis = lookupMiss(run, hosts, group, reader.pad, at, refusedBy, deadline, powerPad);
			const prior = s.focus.get('service');
			if (!prior || (!prior.diagnosis && m.diagnosis)) s.focus.set('service', m);
		}
		// On a mixed floor the customer can distinguish a blueprint from a
		// simultaneous package receipt without opening the route journal.
		if (shared) {
			if (version === undefined) {
				const status = m.loss?.kind === 'refused' ? 'Refused' : text;
				m.text = label + ' · ' + status + (m.diagnosis ? ' · ' + m.diagnosis.summary : '');
			} else {
				const queue = trace?.wait ? ' · waited ' + ms(trace.wait) : '';
				m.text = model + ' v' + version + ' · ' + sent + queue + ' · ' + ms(end - at) + ' total';
			}
		}
		if (ok && !s.review) s.review = { box: m };
	};
	return () => {
		// A detailed journey already contains its own wait or impact. Keep
		// just the supplementary events on the host, in arrival order.
		for (const { admissions } of hosts.fitted) {
			if (!admissions) continue;
			const { events } = admissions;
			let n = 0;
			for (const event of events) if (!traced.has(event.key)) events[n++] = event;
			events.length = n;
		}
		return correct;
	};
}
