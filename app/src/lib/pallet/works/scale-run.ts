import { host, workload, type Demand, type Infrastructure } from '../../game/infrastructure/plan';
import { InfrastructureRun } from '../../game/infrastructure/runtime';
import type { NodeCapacity } from '../../game/infrastructure/capacity';
import { fit } from './fitting';
import { Slip } from './fleet-model';
import type { ScaleCard } from './scale-course';
import { capacityLabel, ScaleEvents, ScaleTrace, type CapacityWait, type ScaleFrame, type ScaleHost, type ScaleMiss } from './scale-trace';
import type { Application, Receipt } from './types';

export interface ScalePolicy {
	warm: number;
	reserved: number;
	limit: number;
	base: number;
	max: number;
	zones: 1 | 2 | 4;
}
export type ScaleMetric = 'served' | 'completed' | 'peak' | 'bill';

const capacity = 64;
const region = 'West';
const zones = ['A', 'B', 'C', 'D'];

/** Stripe leases over the active power zones, retaining a fixed physical
 * position for each host. Each quadrant has sixteen service contacts. */
export function allocationRank(index: number, count: number) {
	const block = Math.floor(index / 16);
	return Math.floor(block / count) * count * 16 + (index % 16) * count + block % count;
}

/** Each connected host offers one unit. Capped sockets do not join the
 * cluster, request machines or incur rent. Reservations can be cold. */
export function scalePlan(policy: ScalePolicy): Infrastructure {
	const { warm, reserved, limit, base, max } = policy;
	const count = policy.zones ?? 1;
	const hosts: Infrastructure['hosts'] = [];
	for (let i = 0; i < capacity; i++) {
		const rank = allocationRank(i, count);
		const booked = rank < limit && rank >= warm && rank < warm + reserved;
		const block = Math.floor(i / 16);
		const x = 5 + (block % 2) * 4 + i % 4, y = 1 + Math.floor(block / 2) * 4 + Math.floor((i % 16) / 4);
		const rect = { x, y, width: 1, height: 1 };
		const node = host('H' + (i + 1), region, rect, booked ? 'reserved' : 'on-demand');
		node.joined = rank < limit;
		node.zone = zones[block % count];
		node.start = node.joined && rank < warm ? 'always' : 'automatic';
		hosts[rank] = node;
	}
	return {
		hosts, links: [], routing: 'weighted', ttl: 0,
		regions: [{ id: region, weight: 1, managed: 0, control: { x: 0, y: 0 } }],
		workloads: [{ ...workload('readers', region, 'nodejs'), replicas: base, autoscale: true,
			max: Math.max(base, max), spread: 'zone' }],
	};
}

/** Dispatch selects a serving Pod. Only the caller and that Pod exchange
 * application data. The control plane has its own placement history. */
function pulse(slip: Slip, id: number, start: number, arrive: number, leave: number, end: number) {
	slip.mark(arrive, 2, 'read', id, 'Node.js Pod reached', 0).departed = start;
	slip.mark(end, 0, 'reply', id, 'Schematic returned', 2).departed = leave;
}

/** One service, one slot per joined machine. Count only boots the scheduler
 * earmarked for pending work. A simultaneous power cut may be fully covered
 * by replacements. If there is still a gap, report the blocked host counts
 * separately, since several unavailable hosts can explain the same gap. */
function capacityWaits(nodes: readonly NodeCapacity[], indices: ReadonlyMap<string, number>,
	desired: number, waiting: number): CapacityWait[] {
	const waits: CapacityWait[] = [];
	if (!waiting) return waits;
	let joined = 0;
	let boot: CapacityWait | undefined, sold: CapacityWait | undefined, power: CapacityWait | undefined;
	let outside = -1;
	for (const node of nodes) {
		const index = indices.get(node.spec.id)!;
		if (!node.spec.joined) {
			if (outside < 0) outside = index;
			continue;
		}
		joined++;
		if (node.planned) {
			boot ??= { kind: 'boot', host: index, count: 0 };
			boot.count += node.planned;
		} else if (node.phase === 'unavailable') {
			sold ??= { kind: 'sold', host: index, count: 0 };
			sold.count++;
		} else if (node.phase === 'offline') {
			power ??= { kind: 'power', host: index, count: 0 };
			power.count++;
		}
	}
	const beyond = Math.min(waiting, Math.max(0, desired - joined));
	if (waiting > beyond + (boot?.count ?? 0)) {
		if (sold) waits.push(sold);
		if (power) waits.push(power);
	}
	if (beyond && outside >= 0) waits.push({ kind: 'limit', host: outside, count: beyond });
	if (boot) waits.push(boot);
	return waits;
}

export function runScale(policy: ScalePolicy, demand: Demand, seed: number, slip?: Slip) {
	const run = new InfrastructureRun(scalePlan(policy), demand, seed);
	const { groups, ledger } = run.controller;
	const nodes = Array.from({ length: capacity }, (_, i) => run.controller.nodes[allocationRank(i, policy.zones ?? 1)]);
	const indices = new Map(nodes.map((node, i) => [node.spec.id, i]));
	type Trip = { index: number; ordinal: number; dispatched: number; arrive?: number; leave?: number };
	const pending = new Map<number | undefined, Trip>();
	let ordinal = 0;
	const frames: ScaleFrame[] = [], log: ScaleEvents[] = [];
	let events: ScaleEvents;
	let firstMiss: ScaleMiss | undefined;
	let sampled = -1;
	function missed(at: number, trip: Trip, reason: string, refused = false) {
		if (firstMiss !== undefined) return;
		const { index, ordinal, dispatched } = trip;
		const name = index < 0 ? 'Service' : nodes[index].spec.id;
		firstMiss = { at, source: name, reason, refused, ordinal, dispatched };
		if (!slip) return;
		const mark = slip.mark(at, index < 0 ? 0 : 2, 'drop', 0, name + ' · ' + reason);
		mark.notice = 'summary';
		slip.focus.set('served', mark);
		slip.focus.set('completed', mark);
	}
	run.onDispatch = (at, _due, _service, id, host) => {
		const index = host === undefined ? -1 : indices.get(host)!;
		pending.set(id, { index, ordinal: ++ordinal, dispatched: at });
		events.record(at, index, 'sent', ordinal);
	};
	if (slip) run.onAdmission = stay => {
		if (stay.rejected) return;
		const trip = pending.get(stay.id)!;
		trip.arrive = stay.arrive;
		trip.leave = stay.end;
	};
	run.onResponse = (origin, at, version, _home, _logged, want, id, _cached, _path, _entry, refused, _lookup, failure) => {
		const trip = pending.get(id)!;
		const correct = version !== undefined && (want === undefined || version === want);
		if (!correct) {
			missed(at, trip, version !== undefined ? 'Wrong edition' :
				refused ? 'No slot before deadline' : failure === 'offline' ? 'Pod offline' :
				failure === 'deadline' ? 'Timed out' :
				trip.index < 0 ? (groups[0].ready ? 'No reachable Pod' : 'No ready Pod') :
				'Interrupted', !!refused);
		} else if (slip && id !== undefined && Math.floor(at / 200) !== sampled &&
			trip.arrive !== undefined && trip.leave !== undefined) {
			sampled = Math.floor(at / 200);
			pulse(slip, id, origin, trip.arrive, trip.leave, at);
		}
		events.record(at, trip.index, correct ? 'served' : 'missed', trip.ordinal);
		pending.delete(id);
	};
	const charged = new Set<string>();
	ledger.onHostCharge = node => charged.add(node.spec.id);
	for (let second = 0; second < demand.duration; second++) {
		const from = second * 1000, until = from + 1000;
		charged.clear();
		events = new ScaleEvents();
		log.push(events);
		run.advanceTo(until);
		// Host and Pod transitions are made only at the controller opening.
		// Here the ledger has just closed, before the next reconciliation.
		const prior = frames[second - 1];
		const hosts = nodes.map((node, i): ScaleHost => {
			const phase = node.spec.joined ? node.phase : 'off';
			const old = prior?.hosts[i];
			return {
				phase, zone: node.spec.zone, since: old?.phase === phase ? old.since : from,
				until: phase === 'starting' ? node.until : undefined,
				pod: 'none', podSince: old?.pod === 'none' ? old.podSince : from,
				podUntil: undefined,
				warm: node.spec.start === 'always', reserved: node.spec.purchase === 'reserved',
				billed: charged.has(node.spec.id), sent: 0, served: 0, missed: 0,
			};
		});
		const group = groups[0];
		let warming = 0;
		for (const pod of group.pods.values()) {
			const i = indices.get(pod.node.spec.id)!;
			hosts[i].pod = pod.phase;
			if (pod.phase === 'starting') hosts[i].podUntil = pod.until;
			const old = prior?.hosts[i];
			hosts[i].podSince = old?.pod === pod.phase ? old.podSince : from;
			if (pod.phase === 'starting') warming++;
		}
		// In-flight requests still owed at close have no fabricated reply.
		if (until === run.engine.durationMs && pending.size) {
			for (const trip of pending.values()) {
				missed(until, trip, 'No reply by close');
				events.record(until, trip.index, 'missed', trip.ordinal);
			}
		}
		// A ready host can still be empty. Starting or draining Pods occupy
		// their socket even when the controller cannot send them a read.
		let ready = 0, vacant = 0, starting = 0;
		for (const h of hosts) {
			if (h.phase === 'ready') {
				ready++;
				if (h.pod === 'none') vacant++;
			} else if (h.phase === 'starting') starting++;
		}
		const frame: ScaleFrame = {
			from, until, hosts, active: group.ready, desired: group.desired, warming,
			loadTarget: group.loadTarget,
			constraints: capacityWaits(run.controller.nodes, indices, group.desired, group.pending.length),
			waiting: group.pending.length, ready, vacant, starting, billed: charged.size,
			down: zones.slice(0, policy.zones ?? 1).filter(z => run.network.down('zone', region + '/' + z, from)),
			cost: Math.round(ledger.total(run.network) * 100) / 100,
			sent: 0, served: 0, missed: 0, throughput: 0, returned: prior?.returned ?? 0, lost: prior?.lost ?? 0,
		};
		events.close();
		events.read(frame, until);
		frame.returned += frame.served;
		frame.lost += frame.missed;
		frame.throughput = frame.served;
		frames.push(frame);
	}
	return new ScaleTrace(policy, frames, log, firstMiss);
}

export function measureScale(card: Application<ScaleCard>, pins: readonly number[], seed: number): Receipt {
	const policy = fit<ScalePolicy>({ warm: 1, reserved: 0, limit: capacity, base: 1, max: capacity, zones: 1 }, card.sockets, pins);
	const slip = new Slip(card.demand.duration * 1000);
	const scale = runScale(policy, card.demand, seed, slip);
	for (const frame of scale.frames) {
		const { from, until, active, sent, served, missed } = frame;
		if (sent) slip.mark(from, 0, 'read', from, sent + ' requests/s', undefined, until).notice = 'summary';
		const status = active + ' Pods ready · ' + served + ' returned' + (missed ? ' · ' + missed + ' missed' : '');
		const mark = slip.mark(until, 0, missed ? 'drop' : 'reply', from, status);
		mark.notice = 'summary';
		if (frame === scale.peak) slip.focus.set('peak', mark);
		if (frame === scale.peak && scale.firstMiss === undefined) {
			slip.focus.set('served', mark);
			slip.focus.set('completed', mark);
		}
	}
	const bill = slip.mark(slip.duration, 2, 'work', 0, scale.bill + ' credits for the fleet');
	bill.notice = 'summary';
	slip.focus.set('bill', bill);
	const receipt = slip.receipt(card.targets, {
		served: scale.total ? 100 * scale.served / scale.total : 0,
		completed: scale.served, peak: scale.peak.served, bill: scale.bill,
	}, [{}, { controller: scale.frames.map(f => ({
		at: f.from, desired: f.desired, starting: f.warming, ready: f.active,
		pending: f.waiting, reason: f.constraints.map(capacityLabel).join(' · '),
	})) }, {}]);
	receipt.scale = scale;
	return receipt;
}
