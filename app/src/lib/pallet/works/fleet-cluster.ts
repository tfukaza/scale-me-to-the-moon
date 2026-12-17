import { clusterById, type Targets } from '../../campaign/infrastructure';
import type { Demand, HostPlan, Infrastructure, WorkloadPlan } from '../../game/infrastructure/plan';
import { InfrastructureRun, type InfrastructureFrame } from '../../game/infrastructure/runtime';
import { HostedPods } from './hosted-pods';
import type { Mark } from './types';
import { piece, requestSlip, type Piece, type RequestSlip } from '../../game/resources/order';
import { pack, PackageNumbers } from './fleet-orders';
import { deck, fit, mount, positions } from './fitting';
import { Slip, type Fixture } from './fleet-model';

type Placement = Pick<WorkloadPlan, 'units' | 'replicas' | 'spread' | 'volume' | 'autoscale' | 'max'> & {
	zone: string;
	start: HostPlan['start'];
	from: number;
	until: number;
};
type Reading = 'first' | 'completed' | 'reads' | 'service' | 'cost';
export interface ClusterCard extends Fixture<Placement, Reading> {
	kind: 'cluster';
	plan: Infrastructure;
	demand: Demand;
	shipment?:
		| { kind: 'assembly'; wanted: readonly number[]; contents: readonly number[]; msPerPart: number; due: number }
		| { kind: 'lookup'; model: string; revision: number; parts: readonly number[] }
		| { kind: 'row'; wanted: readonly number[]; contents: readonly number[] };
}

const pin = mount<Placement>();
const sizes = [1, 2, 4, 5, 10] as const;
const size = pin(
	2,
	'units',
	'Units per Pod',
	'Each unit reserves one slot on the host. A worker with four units finishes one file in half the time.',
	positions(sizes),
);
const copies = pin(
	1,
	'replicas',
	'Pods',
	'Each Pod runs one FFmpeg worker in a container. It takes one file at a time. All its slots must fit on one host.',
	positions(sizes),
);
size.dial = copies.dial = false;
size.podGauge = { axis: 'units', stops: sizes };
copies.podGauge = { axis: 'copies', stops: sizes };
const minimum = [1, 2, 3, 4] as const;
const web = pin(
	1,
	'replicas',
	'Base Pods',
	'Each Pod runs one Node.js container in one host slot. It starts in 1 s and handles 88 seat checks per second.',
	positions(minimum),
);
web.podGauge = { axis: 'minimum', stops: minimum };
const spread = pin(
	1,
	'spread',
	'Place Pods',
	'Kubernetes places each Pod on one host. Pack fills the busiest host first. Host spreads copies across machines. Zone favors separate power supplies.',
	[
		['Pack', 'pack'],
		['Host', 'host'],
		['Zone', 'zone'],
	],
);
const power = pin(
	3,
	'zone',
	'H2 power',
	'When fitted, H2 can share H1’s power in A or use B. A zonal disk stays in its first zone.',
	[
		['A', 'A'],
		['B', 'B'],
	],
);
power.powerZones = power.parts.map((part) => part.zone!);
const volume = pin(
	1,
	'volume',
	'Row storage',
	'A Pod keeps its local rows across a process restart. A volume can attach to another Pod in the same zone.',
	[
		['Local', false],
		['Volume', true],
	],
);
const boot = pin(
	3,
	'start',
	'H2 lease',
	'Rent continuously, follow the timer or boot when a Pod cannot fit. A cold rental takes three seconds.',
	[
		['Warm', 'always'],
		['Timer', 'scheduled'],
		['On demand', 'automatic'],
	],
);
const on = pin(
	3,
	'from',
	'Timer on',
	'The timer starts the rental and its boot sequence at this time.',
	positions([1, 4, 6, 8], ' s'),
);
const off = pin(
	3,
	'until',
	'Timer off',
	'The timer returns the host and evicts resident Pods at this time.',
	positions([12, 16, 22, 26], ' s'),
);
const auto = pin(
	1,
	'autoscale',
	'Pod scaling',
	'Follow load uses last second’s demand to request more Pods. It aims for 66 checks per Pod each second.',
	[
		['Fixed', false],
		['Follow load', true],
	],
);
const limit = pin(
	1,
	'max',
	'Scale limit',
	'Cap extra copies requested by the autoscaler. Base Pods are always requested.',
	positions([2, 3, 4, 6, 10]),
);
for (const port of [size, copies, web, limit, on, off]) port.dialLabel = true;

function thresholds(t: Targets): ClusterCard['targets'] {
	const out: Array<ClusterCard['targets'][number]> = [];
	if (t.first !== undefined) out.push(['first', 'First file', t.first, true, 'ms']);
	if (t.completed !== undefined) out.push(['completed', 'Files finished', t.completed]);
	if (t.reads !== undefined) out.push(['reads', 'Rows recovered', t.reads]);
	if (t.service !== undefined) out.push(['service', 'Within 200 ms', t.service, false, '%']);
	out.push(['cost', 'Cost', t.cost, true, 'cr']);
	return out;
}

function pair(
	id: string,
	pads: ClusterCard['pads'],
	sockets: ClusterCard['sockets'],
	rows: [string, string, number[]][],
): ClusterCard[] {
	const chapter = clusterById.get(id)!;
	return rows.map(([brief, lesson, start], index) => {
		const { title, starter, demand, targets } = chapter.goals[index];
		return {
			id,
			goal: index + 1,
			title,
			brief,
			lesson,
			pads,
			sockets,
			start,
			kind: 'cluster',
			plan: starter,
			demand,
			targets: thresholds(targets),
		};
	});
}
const hosts = deck(['client', 'Tickets'], ['app', 'Node.js'], ['worker', 'H1'], ['worker', 'H2']);
export const clusterCards: ClusterCard[] = [
	...pair(
		'shared-machine',
		[{ kind: 'queue', name: 'RabbitMQ' }, { kind: 'worker', name: 'FFmpeg', templateDeck: true }, { kind: 'app', name: 'H1' }],
		[size, copies],
		[
			[
				'A trailer enters RabbitMQ at 1 s. Deliver it by 6.1 s on a ten-unit host. One unit needs ten seconds to encode it.',
				'A wider Pod finishes one file sooner. Extra copies can take other files while that one runs.',
				[0, 0],
			],
			[
				'Ten previews arrive together at 1 s. Finish all ten by 12 s on the same ten units. Each Pod encodes one file at a time.',
				'Vertical scaling speeds up one job. Horizontal scaling runs independent jobs together. A large footprint can leave the queue waiting.',
				[4, 0],
			],
		],
	),
	...pair(
		'keep-three',
		hosts,
		[web, spread, power],
		[
			[
				'H1 goes dark from 6 to 12 s. Keep up with 170 seat checks per second. Each host has room for two Pods.',
				'Count ready copies on surviving hosts. A replacement needs a free slot and startup time.',
				[0, 1, 0],
			],
			[
				'From 6 to 12 s all of zone A loses power. Nova needs 160 checks per second. H1 is in A. Where can a copy still run?',
				'Two hosts can share a failure domain. Check which copies remained powered and where replacements started.',
				[2, 1, 0],
			],
		],
	),
	...pair(
		'recover-data',
		deck(['client', 'Seat desk'], ['store', 'PostgreSQL'], ['worker', 'H1'], ['worker', 'H2']),
		[volume, power],
		[
			[
				'Seat 17 is saved at 2 s. The process crashes at 4 s and the Pod is replaced at 7 s. Find the booking after both events. Only H1 is installed.',
				'The first restart keeps the Pod. Replacing that Pod loses its temporary disk. A persistent volume carries the row across both events.',
				[0, 0],
			],
			[
				'H1 in zone A loses power from 5 to 11 s. A replacement writer must find the original booking on H2 at 8 s.',
				'The new writer needs both a surviving volume and permission to mount it. The volume stays in the zone of the first writer.',
				[1, 1],
			],
		],
	),
	...pair(
		'opening-night',
		hosts,
		[web, auto, limit, boot, on, off],
		[
			[
				'Seat checks jump from 40 to 320 per second at 8 s and fall at 16 s. H1 holds one Pod. H2 holds three and charges during boot.',
				'A new rental needs three seconds and its Pods need one more. An early start reduces missed requests and increases idle rent.',
				[0, 0, 4, 2, 1, 1],
			],
			[
				'An encore brings 320 checks per second from 5 to 21 s. Handle the surprise without paying for an idle fleet.',
				'Adding Pods changes demand for machines. Renting a machine changes where Pods can start. Both control loops take time to catch up.',
				[0, 0, 4, 2, 1, 1],
			],
		],
	),
];

function setup(card: ClusterCard, pins: readonly number[]) {
	const plan = structuredClone(card.plan);
	const w = plan.workloads[0],
		h = plan.hosts[1];
	const settings = fit<Placement>(
		{ ...w, zone: h?.zone ?? 'A', start: h?.start ?? 'always', from: h?.from ?? 0, until: h?.until ?? 60 },
		card.sockets,
		pins,
	);
	const { units, replicas, spread, volume, autoscale, max, zone, start, from, until } = settings;
	Object.assign(w, { units, replicas, spread, volume, autoscale, max });
	if (h) Object.assign(h, { zone, start, from, until });
	return plan;
}

/** Hosts can share a zone even when just one of them lost power. */
function outage(run: InfrastructureRun, h: HostPlan, at: number) {
	if (run.network.down('region', h.region, at)) return 'Region ' + h.region + ' lost power. ' + h.id + ' offline.';
	if (run.network.down('zone', h.region + '/' + h.zone, at)) return 'Zone ' + h.zone + ' lost power. ' + h.id + ' offline.';
	if (run.network.down('host', h.id, at)) return h.id + ' lost power in zone ' + h.zone + '.';
	return h.id + ' offline.';
}

/** A Pod with a slot can still be starting. Only unplaced requests are pending. */
function podStatus(run: InfrastructureRun, pending: number) {
	let starting = 0;
	for (const pod of run.controller.pods.values()) if (pod.phase === 'starting') starting++;
	return (starting ? ' · ' + starting + ' starting' : '') + (pending ? ' · ' + pending + ' pending' : '');
}

/** Read placement just after each controller tick. Only transitions create marks. */
function placement(
	s: Slip,
	frame: InfrastructureFrame,
	run: InfrastructureRun,
	at: number,
	inactive: (Mark | undefined)[],
	prior?: InfrastructureFrame,
) {
	const { plan } = run;
	for (const [i, n] of frame.nodes.entries()) {
		const h = plan.hosts[i],
			old = prior?.nodes[i],
			pad = i + 2;
		const ready = n.pods.filter((p) => p.phase === 'ready').length;
		if (
			n.phase === old?.phase &&
			n.used === old.used &&
			ready === old.pods.filter((p) => p.phase === 'ready').length
		)
			continue;
		const label = h.id + ' · zone ' + h.zone;
		// Power can return long before a host is ready to accept Pods.
		// End the previous phase on the observed tick, including interrupted boots.
		const last = inactive[i];
		if (last) last.until = at;
		inactive[i] = undefined;
		if (n.phase === 'offline') inactive[i] = s.mark(at, pad, 'off', i, outage(run, h, at));
		else if (n.phase === 'starting')
			inactive[i] = s.mark(
				at,
				pad,
				'wait',
				i,
				label + ' is booting. ' + n.seconds + ' s until ready.',
				undefined,
				Math.min(at + 1000 * n.seconds, s.duration),
			);
		else if (n.phase === 'idle')
			inactive[i] = s.mark(at, pad, 'off', i, label + ' is idle and not leased.');
		else
			s.mark(
				at,
				pad,
				'work',
				i,
				label +
					' · ' +
					n.used +
					'/' +
					n.size +
					' slots occupied. ' +
					ready +
					' of ' +
					n.pods.length +
					' Pods ready.',
				1,
			);
	}
	if (frame.desired !== prior?.desired || frame.ready !== prior.ready || frame.pending !== prior.pending) {
		const reason = frame.groups[0].reason;
		s.mark(
			at,
			1,
			frame.pending ? 'wait' : 'work',
			frame.ready,
			frame.ready +
				' of ' +
				frame.desired +
				' requested Pods ready' +
				podStatus(run, frame.pending) +
				(frame.pending ? '. ' + reason : '.'),
		);
	}
	if (frame.crashes !== (prior?.crashes ?? 0))
		s.mark(at, 1, 'off', 0, 'Process crashed. The Pod restarts with its own disk.');
	const removed = frame.replacements - (prior?.replacements ?? 0);
	if (removed) {
		const w = plan.workloads[0];
		const local = w.image === 'postgresql' && !w.volume;
		const removal = s.mark(
			at,
			1,
			frame.ready ? 'work' : 'off',
			1,
			local
				? 'Pod removed. Its local disk left with it.'
				: removed + (removed === 1 ? ' Pod removed' : ' Pods removed') + podStatus(run, frame.pending) + '.',
		);
		if (local) removal.wipe = true;
	}
	const disk = frame.groups[0].volume,
		oldDisk = prior?.groups[0].volume;
	if (disk && (disk.attached !== oldDisk?.attached || disk.size !== oldDisk?.size)) {
		s.mark(
			at,
			1,
			disk.attached === undefined ? 'wait' : 'work',
			17,
			'Volume in ' +
				disk.zone +
				' · ' +
				disk.size +
				(disk.size === 1 ? ' row · ' : ' rows · ') +
				(disk.attached === undefined ? 'detached' : 'attached to Pod ' + disk.attached),
		);
	}
}

/** Data belongs to the write that put it on disk. A new Pod only gets that
 * write ID after the volume is mounted and its row has been read back. */
class MountedPackages {
	private readonly writes = new Map<number, readonly Piece[]>();
	private readonly committed = new Map<number, number>();
	recovered = 0;
	constructor(
		run: InfrastructureRun,
		private readonly plan: Extract<Shipment, { kind: 'row' }>,
	) {
		run.onRecord = (id, write) => this.committed.set(id, write);
	}
	trace(s: Slip, result: Mark, at: number, key: string, write: boolean, id?: number) {
		const payload = write ? this.plan.contents.map((part) => piece(part, key)) : [];
		const request = requestSlip(at, write ? 'Create' : 'Read', 'Package', key, payload);
		const commit = id === undefined ? undefined : this.committed.get(id);
		if (write && commit !== undefined) this.writes.set(commit, request.order.actual);
		const wanted = this.plan.wanted.map((part) => piece(part, key));
		const actual = result.op === 'reply' && commit !== undefined ? (this.writes.get(commit) ?? []) : [];
		pack(result, request, wanted, actual, result.op !== 'reply' ? 'Blocked' : write ? 'Stored' : 'Result');
		if (write) return;
		if (result.slip?.complete) {
			this.recovered++;
			s.review = { box: result };
		} else if (!s.focus.has('reads')) s.focus.set('reads', result);
	}
}

/** Attribute a missing writer to the mount only when a ready host
 * qualifies for this pending Pod with every other restriction in place. */
function blockedMount(run: InfrastructureRun, service: string): Mark['diagnosis'] {
	const group = run.controller.groups.find((g) => g.spec.service === service);
	if (!group?.pending.length || group.ready || !group.disk || group.disk.attached !== undefined) return;
	const zone = group.disk.zone;
	for (const node of run.controller.nodes) {
		const host = node.spec;
		if (host.region !== group.spec.region || node.phase !== 'ready' ||
			node.reason(group.spec) || !node.reason(group.spec, zone)) continue;
		const index = run.plan.hosts.findIndex((h) => h.id === host.id);
		if (index >= 0) return { pad: 2 + index, summary: host.id + ' in zone ' + host.zone + ' · volume in ' + zone };
	}
}

function traceRows(s: Slip, run: InfrastructureRun, second: number, packages?: MountedPackages) {
	for (const row of run.demand.records ?? []) {
		if (row.at !== second) continue;
		const at = second * 1000;
		const leg = run.traffic.legs.find((l) => l.key === row.key && !l.reply && l.t0 === at);
		const reply = leg && run.traffic.legs.find((l) => l.id === leg.id && l.reply && !l.lost);
		const key = Number.isSafeInteger(Number(row.key)) ? Number(row.key) : second;
		s.mark(at, 0, row.action, key, 'Client requests ' + row.action + ' of row ' + row.key + '.');
		if (leg) {
			const pad = 2 + run.plan.hosts.findIndex((h) => h.id === leg.to);
			s.mark(leg.t1, pad, row.action, key, 'Row ' + row.key + ' reached ' + leg.to + '.', 0);
			if (reply)
				s.mark(
					reply.t0,
					1,
					row.action,
					key,
					'PostgreSQL ' + (row.action === 'write' ? 'stored' : 'found') + ' row ' + row.key + '.',
					pad,
				);
		}
		const result = reply
			? s.mark(
					reply.t1,
					0,
					'reply',
					key,
					(packages ? 'Package ' : 'Row ') +
						row.key +
						(row.action === 'write' ? ' saved.' : ' recovered.') +
						(packages ? ' Via ' + reply.to + '.' : ''),
					1,
				)
			: s.mark(
					at + 900,
					0,
					'drop',
					key,
					(packages ? 'Package ' : 'Row ') +
						row.key +
						' unavailable. ' +
						(leg ? 'No matching value returned.' : 'No ready writer.'),
				);
		if (!leg) result.diagnosis = blockedMount(run, row.service);
		packages?.trace(s, result, at, row.key, row.action === 'write', leg?.id);
	}
}

type Shipment = NonNullable<ClusterCard['shipment']>;

class AssemblyOrders {
	readonly numbers = new PackageNumbers();
	private readonly active = new Map<number, Mark>();
	start(work: Mark) {
		this.active.set(work.key, work);
	}
	readonly pending = new Map<number, RequestSlip>();
	completed = 0;
	first?: number;

	constructor(
		private readonly s: Slip,
		private readonly plan: Extract<Shipment, { kind: 'assembly' }>,
	) {}

	enqueue(mark: Mark) {
		const { key, at } = mark;
		const cargo = this.plan.contents.map((part) => piece(part, key));
		const request = requestSlip(at, 'Create', 'Package', String(key), cargo);
		this.pending.set(key, request);
		mark.request = request;
		mark.order = request.order;
		mark.stage = 'Queued';
	}
	finish(mark: Mark) {
		const request = this.pending.get(mark.key);
		if (!request) return;
		const shipped = mark.op === 'reply';
		const wanted = this.plan.wanted.map((part) => piece(part, mark.key));
		pack(
			mark,
			request,
			wanted,
			shipped ? request.order.actual : [],
			shipped ? 'Result' : 'Held',
			this.plan.due - request.at,
		);
		const work = this.active.get(mark.key);
		if (work && shipped && mark.slip?.late) {
			// A late reply arrives at the controller. Locate the delay on
			// the worker if service alone exhausted the package budget.
			const service = mark.at - work.at;
			if (service > this.plan.due - request.at) {
				const count = this.plan.contents.length;
				mark.diagnosis = {
					pad: work.pad,
					summary: '1 Pod · ' + count + (count === 1 ? ' part' : ' parts') + ' in ' + service + ' ms',
				};
			}
		}
		this.pending.delete(mark.key);
		this.active.delete(mark.key);
		if (mark.slip?.complete) {
			if (!this.completed) {
				this.s.focus.set('first', mark);
				this.s.review = { box: mark };
			}
			this.first ??= mark.at;
			this.completed++;
		} else if (!this.s.focus.has('completed')) {
			this.s.focus.set('completed', mark);
			this.s.focus.set('first', mark);
		}
	}
	close(frame: InfrastructureFrame) {
		const group = frame.groups[0];
		const host = frame.nodes.length === 1 ? frame.nodes[0] : undefined;
		// Show the scheduler's last observation beside the missed order.
		// Only report a slot total if all the Pods compete for one machine.
		const capacity = host ? host.id + ' · ' + host.used + '/' + host.size + ' slots · ' : '';
		const blocked = group.pending
			? capacity + group.ready + '/' + group.desired + ' Pods ready · ' + group.pending + ' pending'
			: '';
		for (const key of this.pending.keys()) {
			const work = this.active.get(key);
			const pad = work?.pad ?? 0;
			const reason = work ? 'Still processing' : 'Waiting in RabbitMQ';
			const mark = this.s.mark(this.s.duration, pad, 'drop', key, 'Package ' + key + ' · ' + reason);
			// A package still in RabbitMQ must keep pointing to the queue.
			mark.diagnosis = { pad, summary: work && blocked ? blocked : mark.text };
			this.finish(mark);
		}
	}
}

/** Name the supply only when every rack really lost that feed. A busy
 * service can miss its first deadline well before any outage occurs. */
function lookupMiss(run: InfrastructureRun, at: number, refusedBy?: string, powerPad?: number): Mark['diagnosis'] {
	const { groups, nodes } = run.controller;
	if (groups.length !== 1) return;
	const group = groups[0];
	const ready = group.ready;
	if (refusedBy === group.spec.id) {
		const wave = run.demand.requests?.find((r) => at >= r.at * 1000 && at < r.until * 1000);
		const load = ready + (ready === 1 ? ' Pod busy' : ' Pods busy');
		return { pad: 1, summary: load + (wave ? ' · cannot meet ' + wave.deadline + ' ms' : '') };
	}
	if (ready) return;
	const feed = nodes[0]?.spec;
	if (powerPad !== undefined && feed && nodes.length > 1 &&
		run.network.down('zone', feed.region + '/' + feed.zone, at) &&
		nodes.every((n) => n.phase === 'offline' && n.spec.region === feed.region && n.spec.zone === feed.zone))
		return { pad: powerPad, summary: 'Zone ' + feed.zone + ' off · ' + nodes.length + ' hosts · 0 ready Pods' };
	return { pad: 1, summary: '0/' + group.desired + ' Pods ready' + podStatus(run, group.pending.length) };
}

/** Keep one actual success and one miss per second. Every visit still counts. */
function traceRequests(s: Slip, run: InfrastructureRun, plan: Extract<Shipment, { kind: 'lookup' }>, powerPad?: number) {
	const wanted = plan.parts.map((part) => piece(part, plan.model, plan.revision));
	const samples = new Set<number>();
	let correct = 0;
	run.onResponse = (at, end, version, _home, _logged, _want, _id, _cached, _blocked, _entry, refusedBy) => {
		const ok = version === plan.revision;
		if (ok) correct++;
		const id = 2 * Math.floor(at / 1000) + Number(ok);
		if (samples.has(id)) return;
		samples.add(id);
		const elapsed = Number((end - at).toFixed(2));
		const text =
			version === undefined
				? end === at
					? 'No ready Pod for this read.'
					: 'Read failed after ' + elapsed + ' ms.'
				: plan.model + ' v' + version + ' returned in ' + elapsed + ' ms.';
		const m = s.mark(end, 0, version ? 'reply' : 'drop', id, text, version ? 1 : undefined);
		const actual = version ? plan.parts.map((part) => piece(part, plan.model, version)) : [];
		pack(m, requestSlip(at, 'Read', 'Blueprint', plan.model), wanted, actual, version ? 'Result' : 'Blocked');
		if (!ok) {
			m.diagnosis = version === undefined ? lookupMiss(run, at, refusedBy, powerPad) :
				{ pad: 1, summary: plan.model + ' v' + version + ' · expected v' + plan.revision };
			const prior = s.focus.get('service');
			if (!prior || (!prior.diagnosis && m.diagnosis)) s.focus.set('service', m);
		}
		if (ok && !s.review) s.review = { box: m };
	};
	return () => correct;
}

function traceJobs(
	s: Slip,
	run: InfrastructureRun,
	second: number,
	waiting: Map<number, Mark>,
	assigned: Map<number, number>,
	orders?: AssemblyOrders,
) {
	const subject = orders ? 'Package ' : 'File ';
	const start = second * 1000;
	const inWindow = (at: number) => at >= start && at < start + 1000;
	const units = run.plan.workloads[0].units;
	for (const stay of run.traffic.stays) {
		if (stay.kind !== 'job') continue;
		const key = orders?.numbers.numberFor(stay.id) ?? stay.id;
		if (stay.node.startsWith('queue-')) {
			if (inWindow(stay.arrive)) {
				const queue = s.mark(
					stay.arrive,
					0,
					'wait',
					key,
					subject + key + ' entered RabbitMQ.',
					undefined,
					s.duration,
				);
				waiting.set(stay.id, queue);
				orders?.enqueue(queue);
			}
			// Dequeue closes the broker stay before the fiber crossing. A
			// parcel with no assignment stays on the rack through closing.
			if (inWindow(stay.end)) {
				const queue = waiting.get(stay.id);
				if (queue) queue.until = stay.end;
			}
			continue;
		}
		const pad = 2 + run.plan.hosts.findIndex((h) => h.id === stay.node);
		if (inWindow(stay.start)) {
			const queued = waiting.get(stay.id);
			waiting.delete(stay.id);
			const work = s.mark(
				stay.start,
				pad,
				'work',
				key,
				subject + key + ' occupies ' + units + (units === 1 ? ' unit on ' : ' units on ') + stay.node + '.',
				0,
				Math.min(stay.end, s.duration),
			);
			work.departed = queued?.until;
			work.workerSlot = assigned.get(stay.id);
			orders?.start(work);
			if (stay.end > s.duration) work.serviceEnd = stay.end;
			assigned.delete(stay.id);
		}
		if (!stay.lost && inWindow(stay.end)) {
			const mark = s.mark(
				stay.end,
				1,
				'reply',
				key,
				subject + key + ' ready at ' + stay.end + ' ms.',
				pad,
			);
			// This is a local completion signal. Nothing leaves the Pod while it is still working.
			mark.departed = stay.end;
			orders?.finish(mark);
		}
	}
}

export function clusterRun(card: ClusterCard, pins: readonly number[], seed: number) {
	const plan = setup(card, pins);
	const shipment = card.shipment;
	const d =
		shipment?.kind === 'assembly'
			? {
					...card.demand,
					jobs: card.demand.jobs?.map((batch) => ({
						...batch,
						workMs: shipment.contents.length * shipment.msPerPart,
					})),
				}
			: card.demand;
	const run = new InfrastructureRun(plan, d, seed);
	const s = new Slip(d.duration * 1000);
	const waiting = new Map<number, Mark>();
	const orders = shipment?.kind === 'assembly' ? new AssemblyOrders(s, shipment) : undefined;
	const packages = shipment?.kind === 'row' ? new MountedPackages(run, shipment) : undefined;
	const replies = shipment?.kind === 'lookup'
		? traceRequests(s, run, shipment, card.sockets.find((s) => s.powerZones)?.pad)
		: undefined;
	const tier = (n: number) => (n >= 4 ? 4 : n >= 2 ? 2 : 1);
	const assigned = new Map<number, number>();
	const queueDepth = new Map<number, number>();
	const hosts = new HostedPods(run, card.pads.length, plan.hosts.map((_, i) => i + 2));
	hosts.template(plan.workloads[0].id, 1);
	if (d.jobs)
		run.onJob = (event, id, at, _service, _host, pod) => {
			if (event === 'assigned' && pod !== undefined) assigned.set(id, hosts.slot(pod));
			// Keep the final depth after simultaneous admissions and pickups.
			// The last pickup can fall between the final tick and closing.
			if (event !== 'done') queueDepth.set(at, run.waiting);
		};
	// Replicas occupy the racks. Changing their count leaves the service machine unchanged.
	for (let i = 2; i < hosts.fitted.length; i++) {
		const fitting = hosts.fitted[i];
		if (!fitting.host) fitting.offline = true;
		else {
			fitting.tier = tier(fitting.host.capacity);
			if (orders) fitting.host.assembly = true;
		}
	}
	for (const wave of d.requests ?? [])
		s.mark(
			wave.at * 1000,
			1,
			'read',
			wave.at,
			wave.rate +
				(shipment ? ' blueprint reads per second until ' : ' seat checks per second until ') +
				wave.until +
				' s.',
			0,
			wave.until * 1000,
		);

	let previous: InfrastructureFrame | undefined;
	const inactive: (Mark | undefined)[] = [];
	let served = 0;
	for (let second = 0; second < d.duration; second++) {
		run.advanceTo(second * 1000 + 1);
		const now = run.snapshot();
		// The controller places whole Pods on its second boundary. Record
		// those decisions before jobs start, even on a partly empty host.
		hosts.recordControllers(now, second * 1000);
		for (const node of now.nodes) hosts.record(node, second * 1000);
		placement(s, now, run, second * 1000, inactive, previous);
		run.advanceTo((second + 1) * 1000);
		const end = run.snapshot();
		if (end.total > now.total || end.served > served) {
			const count = end.served - served;
			served = end.served;
			s.mark(
				end.now,
				0,
				count ? 'reply' : 'drop',
				second,
				count + ' timely replies in this second. ' + end.served + '/' + end.total + ' returned so far.',
				1,
			);
		}
		if (d.records) traceRows(s, run, second, packages);
		if (d.jobs) traceJobs(s, run, second, waiting, assigned, orders);
		if (d.requests)
			for (const [i, n] of end.nodes.entries())
				if (n.ingress) {
					s.mark(end.now, i + 2, 'read', second,
						n.id + ' · ' + second + '–' + (second + 1) + ' s · ' + n.ingress + ' requests received', 1);
				}
		previous = now;
	}
	let priorDepth = 0;
	for (const [at, depth] of queueDepth) {
		if (depth === priorDepth) continue;
		const noun = orders ? 'package' : 'file';
		s.mark(at, 0, 'work', depth, depth + ' ' + noun + (depth === 1 ? '' : 's') + ' waiting in RabbitMQ.');
		priorDepth = depth;
	}
	const final = run.snapshot();
	orders?.close(final);
	const receipt = s.receipt(
		card.targets,
		{
			first: (orders ? orders.first : final.first) || s.duration,
			completed: orders?.completed ?? final.completed,
			reads: packages?.recovered ?? final.reads,
			service: replies && final.total ? (100 * replies()) / final.total : final.service,
			cost: final.cost,
		},
		hosts.finish(),
	);
	// Running charges include boot and all reserved slots, even during a lull.
	const cost = card.targets.findIndex(([metric]) => metric === 'cost');
	if (cost >= 0)
		receipt.checks[cost].bill = {
			text:
				final.rent +
				' cr running · ' +
				final.purchase +
				' cr upfront' +
				(final.storage ? ' · ' + final.storage + ' cr storage' : ''),
		};
	return receipt;
}
