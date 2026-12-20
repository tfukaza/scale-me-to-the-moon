import { clusterById, type Targets } from '../../campaign/infrastructure';
import type { Demand, HostPlan, Infrastructure, WorkloadPlan } from '../../game/infrastructure/plan';
import { unitsOf } from '../../game/infrastructure/capacity';
import { InfrastructureRun, type InfrastructureFrame } from '../../game/infrastructure/runtime';
import { HostedPods } from './hosted-pods';
import { DiskRecorder, type DiskRow } from './mounted-disks';
import { ClusterJobs, type AssemblyShipment } from './assembly-orders';
import { observeReads, type Reader } from './cluster-reads';
import type { Application, Mark } from './types';
import { piece, requestSlip } from '../../game/resources/order';
import { pack } from './fleet-orders';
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
	/** Bind the controls by workload identity when a second service shares the hosts. */
	primary?: string;
	reader?: Reader;
	shipment?:
		| AssemblyShipment
		| { kind: 'lookup'; model: string; revision: number; parts: readonly number[] }
		| { kind: 'row'; wanted: readonly number[]; contents: readonly number[] };
}

const pin = mount<Placement>();
const sizes = [1, 2, 4, 5, 10] as const;
const size = pin(
	2,
	'units',
	'Slots per Pod',
	'All slots for one Pod must fit on one host. Four slots finish one file in half the time of one slot.',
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
	'Each Pod fits on one host. Pack fills a busy host first. Spread favors separate hosts. Zone favors separate power supplies.',
	[
		['Pack', 'pack'],
		['Spread', 'host'],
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
	4,
	'volume',
	'Row storage',
	'PostgreSQL runs in a Pod on the host. Local rows survive a process restart. A volume can attach to another Pod in the same zone.',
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
	hostPeers: readonly number[] = [],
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
			// Pads 0 and 1 precede the host racks. A later shift can add a
			// spare rack without showing a cable to its empty site today.
			links: starter.hosts.flatMap((_, i) => hostPeers.map(pad => [pad, i + 2] as const)),
			start,
			kind: 'cluster',
			plan: starter,
			demand,
			targets: thresholds(targets),
		};
	});
}
const hosts = deck(['client', 'Tickets'], ['app', 'Server platform', 'nodejs'], ['worker', 'H1', 'node-server'], ['worker', 'H2', 'node-server']);
// Both hosts have a public port and a separate scheduling lead, even while idle.
const readerPeers = [0, 1] as const;
export const clusterCards: ClusterCard[] = [
	...pair(
		'shared-machine',
		[{ kind: 'queue', name: 'RabbitMQ', type: 'rabbitmq' as const }, { kind: 'worker', name: 'FFmpeg', type: 'pod-template' as const }, { kind: 'app', name: 'H1', type: 'node-server' as const }],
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
		// The broker delivers to the worker. The controller places it on H1.
		[0, 1],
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
		readerPeers,
	),
	...pair(
		'recover-data',
		[...deck(['client', 'Seat desk'], ['worker', 'Scheduler'], ['worker', 'H1', 'node-server'], ['worker', 'H2', 'node-server']),
			{ kind: 'worker', name: 'Volume', type: 'volume-bay' as const }],
		[volume, power],
		[
			[
				'Seat 17 is saved at 2 s. The process crashes at 4 s and the Pod is replaced at 7 s. Find the booking after both events. Only H1 is installed.',
				'The first restart keeps the Pod. Replacing that Pod loses its temporary disk. A persistent volume carries the row across both events.',
				[0, 1],
			],
			[
				'H1 in zone A loses power from 5 to 11 s. A replacement writer must find the original booking on H2 at 8 s.',
				'The new writer needs both a surviving volume and permission to mount it. The volume stays in the zone of the first writer.',
				[1, 1],
			],
		],
		readerPeers,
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
		readerPeers,
	),
];

function setup(card: Application<ClusterCard>, pins: readonly number[]) {
	const plan = structuredClone(card.plan);
	const w = card.primary === undefined ? plan.workloads[0] : plan.workloads.find(t => t.id === card.primary);
	if (!w) throw new Error('Missing workload for the adjustable Pod template');
	const h = plan.hosts[1];
	const settings = fit<Placement>(
		{ ...w, zone: h?.zone ?? 'A', start: h?.start ?? 'always', from: h?.from ?? 0, until: h?.until ?? 60 },
		card.sockets,
		pins,
	);
	const { units, replicas, spread, volume, autoscale, max, zone, start, from, until } = settings;
	Object.assign(w, { units, replicas, spread, volume, autoscale, max });
	if (h) Object.assign(h, { zone, start, from, until });
	return { plan, primary: w };
}

/** Hosts can share a zone even when just one of them lost power. */
function outage(run: InfrastructureRun, h: HostPlan, at: number) {
	if (run.network.down('region', h.region, at)) return 'Region ' + h.region + ' lost power. ' + h.id + ' offline.';
	if (run.network.down('zone', h.region + '/' + h.zone, at)) return 'Zone ' + h.zone + ' lost power. ' + h.id + ' offline.';
	if (run.network.down('host', h.id, at)) return h.id + ' lost power in zone ' + h.zone + '.';
	return h.id + ' offline.';
}

function podStatus(starting: number, pending: number) {
	return (starting ? ' · ' + starting + ' starting' : '') + (pending ? ' · ' + pending + ' pending' : '');
}

/** Read placement just after each controller tick. Only transitions create marks. */
function placement(
	s: Slip,
	frame: InfrastructureFrame,
	run: InfrastructureRun,
	hosts: HostedPods,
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
			);
	}
	// A reader scaling up does not change the worker's desired count.
	// Use the per-template record that the floor can also seek.
	for (const group of frame.groups) {
		const pad = hosts.templatePad(group.id);
		if (pad === undefined) continue;
		const state = hosts.fitted[pad].controller?.at(-1);
		if (state?.at !== at) continue;
		const { pending, ready, starting, desired, reason } = state;
		s.mark(at, pad, pending ? 'wait' : 'work', ready,
			ready + ' of ' + desired + ' requested Pods ready' + podStatus(starting, pending) +
			(pending ? '. ' + reason : '.'));
	}
	// The container restarts on its rack. A scheduling change can follow,
	// but neither event is a customer visit to the controller.
	if (frame.crashes !== (prior?.crashes ?? 0)) {
		for (const [i, node] of frame.nodes.entries()) for (const pod of node.pods) {
			if (!pod.restarts || pod.restartedAt !== at) continue;
			s.mark(at, i + 2, 'wait', pod.id,
				'Container restarting in Pod ' + pod.id + ' on ' + node.id + '.').notice = 'summary';
		}
	}
	if (prior && frame.replacements !== prior.replacements) {
		for (const [i, node] of prior.nodes.entries()) for (const pod of node.pods) {
			if (run.controller.pods.has(pod.id)) continue;
			const local = pod.image === 'postgresql' && !plan.workloads.find(w => w.id === pod.group)?.volume;
			s.mark(at, i + 2, 'wait', pod.id, 'Pod ' + pod.id + ' removed from ' + node.id + '.' +
				(local ? ' Its local disk left with it.' : '')).notice = 'summary';
		}
	}
}

/** Data belongs to the write that put it on disk. A new Pod only gets that
 * write ID after the volume is mounted and its row has been read back. */
class MountedPackages {
	recovered = 0;
	constructor(private readonly plan: Extract<Shipment, { kind: 'row' }>) {}
	trace(s: Slip, result: Mark, at: number, key: string, write: boolean, stored?: DiskRow) {
		const payload = write ? this.plan.contents.map((part) => piece(part, key)) : [];
		const request = requestSlip(at, write ? 'Create' : 'Read', 'Package', key, payload);
		const wanted = this.plan.wanted.map((part) => piece(part, key));
		const actual = result.op === 'reply' && stored ? stored.parts : [];
		pack(result, request, wanted, actual, result.op !== 'reply' ? 'Blocked' : write ? 'Save receipt' : 'Result');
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

function traceRows(s: Slip, run: InfrastructureRun, hosts: HostedPods, disks: DiskRecorder, packages?: MountedPackages) {
	let pending = 0;
	for (const issued of disks.issued) {
		const { row, deadline, id, pod, group, work } = issued;
		// A fractional dispatch can still be in flight at an interval
		// boundary. Wait for the clock to cover its observation window.
		if (deadline > run.now && run.now < s.duration) {
			disks.issued[pending++] = issued;
			continue;
		}
		const at = row.at * 1000;
		const leg = id === undefined ? undefined : run.traffic.legs.find((l) => l.id === id && !l.reply);
		const reply = leg && run.traffic.legs.find((l) => l.id === leg.id && l.reply && !l.lost && l.t1 < run.now);
		const stay = leg && run.traffic.stays.find(v => v.id === leg.id && v.node === leg.to);
		const cause = work?.cause ?? (id === undefined ? 'unrouted' : undefined);
		const refused = stay?.rejected && (cause === 'pool' || cause === 'deadline');
		const limit = cause === 'pool' ? 'connection wait over ' + work?.poolWaitMs + ' ms' : 'would miss deadline';
		const prior = cause === 'empty' ? disks.log.visits.findLast(v =>
			v.group === group && v.key === row.key && v.action === 'write') : undefined;
		const priorRefusal = prior?.cause === 'pool' && prior.causeAt !== undefined && prior.causeAt <= at &&
			disks.log.at(prior.at, group)?.disk === disks.log.at(at, group)?.disk ? prior : undefined;
		const key = Number.isSafeInteger(Number(row.key)) ? Number(row.key) : row.at;
		const request = s.mark(at, 0, row.action, key, 'Client requests ' + row.action + ' of row ' + row.key + '.');
		request.deliveryId = id;
		const pad = leg && hosts.pads.get(leg.to);
		if (leg && leg.t1 < run.now) {
			if (pad === undefined) throw new Error('Missing host for row delivery to ' + leg.to);
			const arrived = s.mark(leg.t1, pad, row.action, key, 'Row ' + row.key + ' reached ' + leg.to + '.', 0);
			arrived.departed = leg.t0;
			arrived.deliveryId = id;
			if (refused) {
				arrived.loss = { kind: 'refused', from: pad, at: leg.t1 };
				arrived.text = leg.to + ' refused row ' + row.key + ' · ' + limit;
			}
			// The Pod reads its own mounted disk. Only the two actual
			// client legs cross a cable, even after the volume changes hosts.
			if (reply)
				s.mark(
					reply.t0,
					pad,
					row.action,
					key,
					'PostgreSQL on ' + leg.to + (row.action === 'write' ? ' stored' : ' found') + ' row ' + row.key + '.',
				).deliveryId = id;
		}
		const result = !reply && deadline > s.duration
			? s.mark(s.duration, 0, 'wait', key, 'Still awaiting row ' + row.key + ' at close.')
			: reply
			? s.mark(
					reply.t1,
					0,
					'reply',
					key,
					(packages ? 'Package ' : 'Row ') +
						row.key +
						(row.action === 'write' ? ' saved.' : ' recovered.') +
						(packages ? ' Via ' + reply.to + '.' : ''),
					pad,
				)
			: s.mark(
					deadline,
					0,
					'drop',
					key,
					(packages ? 'Package ' : 'Row ') +
						row.key +
						' unavailable. ' +
						(refused ? 'Refused · ' + limit : leg ? 'No matching value returned.' : 'No ready writer.'),
				);
		if (reply) {
			result.departed = reply.t0;
			if (row.action === 'write') result.stage = 'Save receipt';
		}
		result.deliveryId = id;
		if (!leg) result.diagnosis = blockedMount(run, row.service);
		if (refused && pad !== undefined)
			result.diagnosis = { pad, summary: '#' + row.key + ' refused · ' + limit };
		if (priorRefusal && priorRefusal.pad !== undefined)
			result.diagnosis = { pad: priorRefusal.pad, summary: '#' + row.key + ' missing · save refused at ' + priorRefusal.causeAt + ' ms' };
		const stored = id === undefined ? undefined : disks.committed.get(id);
		packages?.trace(s, result, at, row.key, row.action === 'write', stored);
		request.request = result.request;
		disks.log.visits.push({
			at, deadline, key: row.key, action: row.action, id, pad, host: leg?.to, pod, group,
			...work, cause, causeAt: cause === 'unrouted' ? at : work?.causeAt, priorRefusal,
			slot: pod === undefined ? undefined : hosts.slot(pod), arrive: stay?.arrive,
			start: stay?.rejected ? undefined : stay?.start, end: stay?.rejected ? undefined : stay?.end,
			write: stored?.write, version: stored?.version, request, outcome: result,
		});
	}
	disks.issued.length = pending;
}

type Shipment = NonNullable<ClusterCard['shipment']>;

export function clusterRun(card: Application<ClusterCard>, pins: readonly number[], seed: number) {
	const { plan, primary } = setup(card, pins);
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
	const packages = shipment?.kind === 'row' ? new MountedPackages(shipment) : undefined;
	const reader = card.reader ?? (shipment?.kind === 'lookup'
		? { workload: primary.id, pad: 1, client: 0, blueprint: shipment }
		: undefined);
	const tier = (n: number) => (n >= 4 ? 4 : n >= 2 ? 2 : 1);
	const hosts = new HostedPods(run, card.pads.length, plan.hosts.map((_, i) => i + 2));
	for (const socket of card.sockets) {
		if (socket.powerZones && !hosts.fitted[socket.pad].host) hosts.fitted[socket.pad].vacant = true;
	}
	const disks = d.records || plan.workloads.some(w => w.image === 'postgresql')
		? new DiskRecorder(run, hosts, s, card.pads.findIndex(p => p.type === 'volume-bay'),
			shipment?.kind === 'row' ? shipment.contents : undefined) : undefined;
	hosts.observeLeases();
	hosts.template(primary.id, 1);
	if (reader && reader.workload !== primary.id) {
		const spec = plan.workloads.find(w => w.id === reader.workload);
		if (!spec) throw new Error('Missing blueprint reader workload');
		hosts.template(spec.id, reader.pad);
		hosts.fitted[reader.pad].fixedPods = {
			units: unitsOf(spec), base: spec.replicas, maximum: spec.autoscale ? spec.max : spec.replicas,
		};
	}
	const replies = reader && observeReads(s, run, hosts, reader, card.sockets.find((s) => s.powerZones)?.pad);
	const assembly = shipment?.kind === 'assembly' ? shipment : undefined;
	const jobs = d.jobs && new ClusterJobs(s, run, hosts, assembly);
	// Replicas occupy the racks. Changing their count leaves the service machine unchanged.
	for (let i = 2; i < 2 + plan.hosts.length; i++) {
		const fitting = hosts.fitted[i];
		if (!fitting.host) fitting.offline = true;
		else {
			fitting.tier = tier(fitting.host.capacity);
			if (assembly) fitting.host.assembly = true;
		}
	}
	for (const wave of d.requests ?? [])
		s.mark(
			wave.at * 1000,
			reader?.client ?? 0,
			'read',
			wave.at,
			wave.rate +
				(shipment ? ' blueprint reads per second until ' : ' seat checks per second until ') +
				wave.until +
				' s.',
			undefined,
			wave.until * 1000,
		);

	let previous: InfrastructureFrame | undefined;
	const inactive: (Mark | undefined)[] = [];
	let served = 0, offered = 0;
	for (let second = 0; second < d.duration; second++) {
		run.advanceTo(second * 1000 + 1);
		const now = run.snapshot();
		// The controller places whole Pods on its second boundary. Record
		// those decisions before jobs start, even on a partly empty host.
		hosts.recordControllers(now, second * 1000);
		for (const node of now.nodes) hosts.record(node, second * 1000);
		disks?.record(second * 1000);
		placement(s, now, run, hosts, second * 1000, inactive, previous);
		run.advanceTo((second + 1) * 1000);
		const end = run.snapshot();
		if (end.total > offered || end.served > served) {
			const count = end.served - served;
			served = end.served;
			offered = end.total;
			s.mark(
				end.now,
				reader?.client ?? 0,
				count ? 'reply' : 'drop',
				second,
				count + ' timely replies in this second. ' + end.served + '/' + end.total + ' returned so far.',
			);
		}
		if (disks) traceRows(s, run, hosts, disks, packages);
		if (d.requests)
			for (const [i, n] of end.nodes.entries())
				if (n.ingress) {
					s.mark(end.now, i + 2, 'read', second,
						n.id + ' · ' + second + '–' + (second + 1) + ' s · ' + n.ingress + ' requests routed');
				}
		previous = now;
	}
	const final = run.snapshot();
	const orders = jobs?.finish(final, primary.id);
	const lookups = replies?.();
	const receipt = s.receipt(
		card.targets,
		{
			first: orders ? (orders.first ?? Infinity) : (final.first || s.duration),
			completed: orders?.completed ?? final.completed,
			reads: packages?.recovered ?? final.reads,
			service: lookups && final.total ? (100 * lookups.correct) / final.total : final.service,
			cost: final.cost,
		},
		hosts.finish(),
	);
	if (lookups) receipt.reads = lookups.reads;
	if (disks) receipt.disks = disks.log;
	if (orders) {
		receipt.assembly = orders.replay;
		if (orders.clients.length) receipt.clients = orders.clients;
		if (orders.first === undefined) {
			const first = card.targets.findIndex(([metric]) => metric === 'first');
			if (first >= 0) receipt.checks[first].unmeasured = assembly?.customers?.some(c => c.leader)
				? 'Lead kit missing' : 'No complete kit';
		}
	}
	// When a broker and a client share the journal, the first physical kit
	// can be visible before the crew has even sent its first lookup.
	if (orders && reader) {
		const stops: number[] = [];
		for (const [i, m] of receipt.marks.entries())
			if (m.slip || (m.stage === 'Queued' && m.order)) stops.push(i);
		receipt.stops = stops;
	}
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
