import { clusterById, constructionGoal, wan, type Targets } from '../../campaign/infrastructure';
import {
	host,
	workload,
	type Demand,
	type HostPlan,
	type Infrastructure,
	type WorkloadPlan,
} from '../../game/infrastructure/plan';
import { deck, positions } from './fitting';
import type { Fixture } from './fleet-model';
import type { Mark, Pad, Socket } from './types';

type Reading = 'service' | 'completed' | 'logged' | 'original' | 'updated' | 'trial' | 'crossings' | 'cost';
interface Adjustment {
	hosts?: Partial<HostPlan>[];
	reserve?: { host: number; slots: number };
	workloads?: Partial<WorkloadPlan>[];
	ttl?: number;
	routing?: Infrastructure['routing'];
	links?: Infrastructure['links'];
}
interface Slot extends Socket {
	parts: Adjustment[];
}
export interface Batch {
	product?: Mark['product'];
	wanted: readonly number[];
	contents: readonly number[];
	ms: number;
}
interface Installation {
	/** Workload id to physical controller. Its job never visits this pad. */
	templatePads?: Readonly<Record<string, number>>;
	links?: readonly (readonly [number, number])[];
	previousPadCount?: number;
	pads: readonly Pad[];
	sockets: readonly Slot[];
	hosts: HostPlan[];
	workloads: WorkloadPlan[];
	hostPads: number[];
	services: Record<string, number>;
	/** Workloads served at their own application pad, apart from the regional entrance. */
	servicePads?: Readonly<Record<string, number>>;
	queue?: number;
	logPad?: number;
	fiber?: { dns: number; wan: number; destination: number };
	trialPad?: number;
	workerPads?: Record<string, number>;
	batches?: Record<string, Batch>;
}
export interface Cluster extends Installation, Omit<Fixture<Adjustment, Reading>, 'sockets' | 'pads'> {
	kind: 'infrastructure';
	base: Infrastructure;
	demand: Demand;
}
function choice<T>(
	pad: number,
	title: string,
	help: string,
	options: readonly (readonly [string, T])[],
	edit: (value: T) => Adjustment,
	podControl?: Slot['podControl'],
): Slot {
	return { pad, title, help, podControl, options: options.map(([name]) => name), parts: options.map(([, v]) => edit(v)) };
}
function rack(name: string, width: number, index: number, region = 'West') {
	return host(name, region, { x: 7, y: 1 + index * 3, width, height: 1 });
}
const batch = (contents: number[], ms: number): Batch => ({ wanted: [...contents], contents, ms });
const farm: Installation = {
	pads: [
		{ kind: 'client', name: 'Crews' },
		{ kind: 'queue', name: 'RabbitMQ', equipment: 'rabbitmq' as const },
		{ kind: 'worker', name: 'Render host', equipment: 'node-server' as const },
		{ kind: 'app', name: 'Node.js', equipment: 'nodejs' as const },
		{ kind: 'cron', name: 'Exports', controlHost: 3 },
		{ kind: 'store', name: 'OTel', equipment: 'otel' as const, controlHost: 3 },
		{ kind: 'app', name: 'Kubernetes Job', equipment: 'kube-service' as const },
	],
	previousPadCount: 6,
	templatePads: { master: 6, reel: 4, agent: 5 },
	// The queue link and return fiber remain installed when no Pod can start.
	links: [[0, 1], [1, 2], [2, 0], [6, 2]],
	hosts: [{ ...rack('GPU', 3, 0), pool: 'render', taint: 'NoSchedule' }, rack('Apps', 5, 1)],
	hostPads: [2, 3],
	workloads: [
		{
			...workload('master', 'West', 'ffmpeg'),
			controller: 'Job',
			completions: 6,
			gpu: true,
			selector: 'render',
		},
		{ ...workload('app', 'West', 'nodejs'), replicas: 3 },
		{ ...workload('reel', 'West', 'ffmpeg'), service: 'exports', controller: 'CronJob' },
		workload('agent', 'West', 'otel'),
	],
	queue: 1,
	logPad: 5,
	workerPads: { exports: 4 },
	services: { West: 3 },
	batches: {
		video: { ...batch([0, 3, 2], 1500), product: 'rendered' },
		exports: batch([1, 4], 1000),
	},
	sockets: [
		choice(
			2,
			'Hardware',
			'All three slots share this host and its power. Each FFmpeg Pod requires a GPU. The host has a NoSchedule taint.',
			[
				['CPU', false],
				['GPU', true],
			],
			(gpu) => ({ hosts: [{ gpu }] }),
			'hardware',
		),
		choice<HostPlan['purchase']>(
			2,
			'Purchase',
			'Spot is reclaimable. Interruption returns the whole package to RabbitMQ.',
			[
				['Spot', 'spot'],
				['Owned', 'owned'],
			],
			(purchase) => ({ hosts: [{ purchase }] }),
			'purchase',
		),
		choice(
			6,
			'Tolerate taint',
			'The Job requests FFmpeg Pods. A toleration lets the scheduler place them on the reserved render host. It cannot supply a missing GPU.',
			[
				['No', false],
				['Yes', true],
			],
			(tolerate) => ({ workloads: [{ tolerate }] }),
			'toleration',
		),
		choice(
			6,
			'Parallel Pods',
			'Each Pod holds one package until it finishes. The Job stops after six finishes.',
			positions([1, 2, 3]),
			(replicas) => ({ workloads: [{ replicas }] }),
			'parallel',
		),
		choice(
			3,
			'App slots',
			'The three Node.js Pods, export worker and logging agents share this machine. Each needs one slot.',
			positions([4, 5, 7]),
			(width) => ({ hosts: [{}, { width }] }),
		),
		choice(
			4,
			'Start worker',
			'A CronJob starts one finite worker at 0 s and each interval. A Deployment keeps a worker resident. The queue receives its own orders.',
			[
				['10 s', 10],
				['5 s', 5],
				['Always', 0],
			],
			(every) => ({
				workloads: [{}, {}, { controller: every ? 'CronJob' : 'Deployment', every: every || 5 }],
			}),
		),
		choice(
			5,
			'Log replies',
			'A sidecar needs a slot per app Pod. A DaemonSet uses a slot on each eligible host.',
			[
				['Off', 0],
				['Sidecar', 1],
				['DaemonSet', 2],
			],
			(mode) => ({ workloads: [{}, { sidecar: mode === 1 }, {}, { replicas: mode === 2 ? 1 : 0 }] }),
		),
	],
};
const release: Installation = {
	templatePads: { main: 1, canary: 3 },
	// The host accepts reads. The two Deployments only schedule Pods.
	links: [[0, 2], [1, 2], [3, 2]],
	pads: deck(['client', 'Crews'], ['app', 'Node.js', 'nodejs'], ['worker', 'Host'], ['app', 'Trial']),
	hosts: [rack('Host', 2, 0)],
	hostPads: [2],
	services: { West: 1 },
	trialPad: 3,
	workloads: [workload('main', 'West', 'nodejs'), { ...workload('canary', 'West', 'nodejs'), version: 2 }],
	sockets: [
		choice(
			2,
			'Host slots',
			'A rolling release needs a free slot for the new Pod before an old Pod drains.',
			positions([2, 3, 4, 5, 6]),
			(width) => ({ hosts: [{ width }] }),
		),
		choice(
			1,
			'Main Pods',
			'Each Pod can handle about 88 reads per second. Trial Pods use the same host.',
			positions([1, 2, 3, 4]),
			(replicas) => ({ workloads: [{ replicas }] }),
		),
		choice(
			1,
			'Roll at',
			'The main Deployment starts at v1. Replace one Pod at a time from this instant.',
			[
				['Hold', 0],
				['5 s', 5],
				['12 s', 12],
				['16 s', 16],
			],
			(rollAt) => ({ workloads: [{ rollAt }] }),
		),
		choice(
			1,
			'Next release',
			'v2 is ready for production. A v3 Pod fails the readiness probe and holds its slot.',
			positions([2, 3]),
			(nextVersion) => ({ workloads: [{ nextVersion }] }),
		),
		choice(
			3,
			'Trial Pods',
			'Each trial Pod runs v2 immediately after startup, independently of the main rollout.',
			positions([0, 1, 2]),
			(replicas) => ({ workloads: [{}, { replicas }] }),
		),
		choice(
			3,
			'Trial traffic',
			'The gateway shares traffic between ready Deployments, then rotates through their ready Pods.',
			positions([0, 5, 10, 25, 50], '%'),
			(weight) => ({ workloads: [{ weight: 100 - weight }, { weight }] }),
		),
	],
};
const regions: Installation = {
	pads: deck(
		['client', 'Crews'],
		['app', 'West'],
		['app', 'East'],
		['cache', 'DNS'],
		['worker', 'WAN', 'wan'],
		['app', 'Editions'],
	),
	hosts: [rack('H1', 1, 0), rack('H2', 1, 1, 'East')],
	hostPads: [1, 2],
	// Crews ask for an address separately from using either public entrance.
	links: [[0, 3], [0, 1], [0, 2]],
	services: { West: 1, East: 2 },
	servicePads: { lookup: 5 },
	fiber: { dns: 3, wan: 4, destination: 5 },
	workloads: [
		workload('front', 'West', 'nodejs'),
		workload('mirror', 'East', 'nodejs'),
		{ ...workload('lookup', 'East', 'nodejs'), service: 'edition' },
	],
	sockets: [
		choice(
			3,
			'Address TTL',
			'Crews reuse their assigned entrance until its address expires, even if a fiber fails.',
			positions([0, 1, 3, 6], ' s'),
			(ttl) => ({ ttl }),
		),
		choice<Infrastructure['routing']>(
			3,
			'DNS routing',
			'Weighted shares new lookups equally. Failover prefers West while that entrance is working.',
			[
				['Weighted', 'weighted'],
				['Failover', 'failover'],
			],
			(routing) => ({ routing }),
		),
		choice(
			1,
			'West Pods',
			'Add one host slot per Node.js Pod. Each Pod can serve about 88 reads per second.',
			positions([1, 2, 3]),
			(replicas) => ({ hosts: [{ width: replicas }], workloads: [{ replicas }] }),
		),
		choice(
			2,
			'East Pods',
			'Reserve one host slot per Node.js Pod at the other entrance. The edition service has separate slots.',
			positions([1, 2, 3]),
			(replicas) => ({ hosts: [{}, { width: replicas }], workloads: [{}, { replicas }] }),
		),
		choice(
			5,
			'Edition Pods',
			'Each Pod serves one copy of the private edition API in East and adds one slot to the host.',
			positions([0, 1, 2, 3]),
			(replicas) => ({ workloads: [{}, {}, { replicas }], reserve: { host: 1, slots: replicas } }),
		),
		choice(
			5,
			'Downstream call',
			'Both entrances can fetch the edition stamp before replying. West needs a private round trip.',
			[
				['Direct', ''],
				['East/edition', 'East/edition'],
			],
			(calls) => ({ workloads: [{ calls }, { calls }] }),
		),
		choice(
			4,
			'One-way delay',
			'A private circuit carries 200 parcels per second each way. Each crossing adds its own latency and charge.',
			[
				['Unplug', 0],
				['40 ms', 40],
				['120 ms', 120],
			],
			(latencyMs) => ({ links: latencyMs ? [{ ...wan('West', 'East'), latencyMs }] : [] }),
		),
	],
};
const hybridBase = constructionGoal(clusterById.get('hybrid-migration')!, 0).starter;
const hybrid: Installation = {
	pads: deck(
		['client', 'Crews'],
		['app', 'Node.js', 'nodejs'],
		['queue', 'RabbitMQ', 'rabbitmq'],
		['worker', 'H1', 'node-server'],
		['worker', 'H2', 'node-server'],
		['worker', 'FFmpeg', 'ffmpeg'],
	),
	hosts: [...hybridBase.hosts, rack('H2', 4, 1)],
	workloads: hybridBase.workloads,
	hostPads: [3, 4],
	services: { West: 1 },
	queue: 2,
	workerPads: { video: 5 },
	batches: { video: batch([0, 1, 2, 3, 4], 1100) },
	sockets: [
		choice<HostPlan['purchase']>(
			4,
			'Terms',
			'A commitment discounts rent. A reservation also guarantees supply. Spot hosts can be reclaimed. Owned hardware has an upfront fee.',
			[
				['Committed', 'committed'],
				['Reserved', 'reserved'],
				['On demand', 'on-demand'],
				['Spot', 'spot'],
				['Owned', 'owned'],
			],
			(purchase) => ({ hosts: [{}, { purchase }] }),
		),
		choice(
			4,
			'Lease start',
			'Warm hosts are ready immediately. Scheduled rentals need 3 s to boot, owned hosts need 8 s. Requests during a shortage may wait.',
			[
				['Warm', 0],
				['2 s', 2],
				['6 s', 6],
			],
			(from) => ({ hosts: [{}, { start: from ? 'scheduled' : 'always', from, until: 24 }] }),
		),
		choice(
			4,
			'H2 slots',
			'H1 has two slots. H2 pays for its footprint. Pending Pods cannot process a package.',
			positions([2, 4, 5, 6]),
			(width) => ({ hosts: [{}, { width }] }),
		),
		choice(
			1,
			'App placement',
			'Spread app Pods across available hosts or require a particular host.',
			[
				['Spread', ''],
				['H1', 'H1'],
				['H2', 'H2'],
			],
			(requiredHost) => ({ workloads: [{ requiredHost: requiredHost || undefined }] }),
		),
		choice(
			1,
			'App Pods',
			'Each serves about 88 blueprint requests per second. Worker Pods need their own slots.',
			positions([1, 2, 3, 4]),
			(replicas) => ({ workloads: [{ replicas }] }),
		),
		choice(
			5,
			'Worker Pods',
			'One FFmpeg Pod can process one five-part package at a time.',
			positions([2, 3, 4, 5]),
			(replicas) => ({ workloads: [{}, { replicas }] }),
		),
	],
};

function checks(t: Targets) {
	const targets: Cluster['targets'][number][] = [];
	if (t.service !== undefined) targets.push(['service', 'On time', t.service, false, '%']);
	if (t.completed !== undefined) targets.push(['completed', 'Packages ready', t.completed]);
	if (t.logged !== undefined) targets.push(['logged', 'Replies logged', t.logged]);
	if (t.original !== undefined) targets.push(['original', 'Early v1 replies', t.original]);
	if (t.updated !== undefined) targets.push(['updated', 'Later v2 replies', t.updated]);
	if (t.canary !== undefined)
		targets.push(
			['trial', 'Trial v2 replies', t.canary - 10],
			['trial', 'Trial v2 replies', t.canary + 10, true],
		);
	if (t.crossings !== undefined) targets.push(['crossings', 'WAN crossings', t.crossings]);
	targets.push(['cost', 'Lease', t.cost, true, 'cr']);
	return targets;
}
function cluster(
	id: string,
	goal: number,
	installation: Installation,
	start: number[],
	title: string,
	brief: string,
	lesson: string,
): Cluster {
	const { starter: base, demand, targets } = constructionGoal(clusterById.get(id)!, goal - 1);
	return {
		...installation,
		id,
		goal,
		kind: 'infrastructure',
		cargo: 'order',
		base,
		demand,
		start,
		title,
		brief,
		lesson,
		targets: checks(targets),
	};
}

export const seniorClusters = [
	cluster(
		'overnight-farm',
		1,
		farm,
		[0, 0, 0, 0, 0, 0, 0],
		'Six launch masters',
		'Six masters reach RabbitMQ at 1 s. Stamp the Job to request FFmpeg Pods. Each needs a GPU for 4.5 s. Spot hosts disappear from 5 to 8 s. Deliver all six by 18 s.',
		'Compare Pods waiting for a GPU, Pods barred from its pool and work interrupted in flight. A Job stops after its completion count.',
	),
	cluster(
		'overnight-farm',
		2,
		farm,
		[1, 1, 1, 2, 0, 0, 0],
		'The export queue',
		'Repeat the six masters. Export a two-part kit at 1, 6, 11 and 16 s. Log 3,350 of 3,400 blueprint replies. A kit needs two seconds.',
		'The queue supplies parcels. A CronJob supplies workers. Logging consumes space on the same host. Compare one agent per host with per-Pod sidecars.',
	),
	cluster(
		'release-day',
		1,
		release,
		[0, 1, 1, 1, 0, 0],
		'A safe release',
		'Keep v1 serving 140 blueprint reads/s before 5 s. Then crews need v2. Each reply has 200 ms. v3 fails its readiness check.',
		'A fast old reply can still carry the wrong edition. While the replacement starts, two busy Pods and one spare slot can all matter.',
	),
	cluster(
		'release-day',
		2,
		release,
		[1, 1, 1, 0, 0, 0],
		'A trial run',
		'Give 190–210 of the first 2,000 visitors v2. Then deliver at least 1,100 v2 replies after 16 s. Each wave brings 200 reads/s.',
		'The trial split and a completed rollout are separate promises. A narrow trial pool can saturate before the other Pods do.',
	),
	cluster(
		'second-region',
		1,
		regions,
		[3, 0, 0, 0, 0, 0, 0],
		'Two entrances',
		'Serve 70 blueprint reads/s within 200 ms. West loses its fiber at 5–12 s. East loses its fiber at 13–16 s.',
		'A cached address can keep sending crews to a dead entrance. Look at the difference between a public fiber cut and a host going offline.',
	),
	cluster(
		'second-region',
		2,
		regions,
		[0, 0, 0, 0, 0, 0, 0],
		'An entire region',
		'Serve 150 reads/s. East loses its fiber at 2–4 s. West loses its fiber at 5–8 s and its whole region at 10–15 s.',
		'When only one entrance works, that entrance must carry all the traffic. A second address creates no extra capacity on its own.',
	),
	cluster(
		'second-region',
		3,
		regions,
		[0, 0, 1, 1, 0, 0, 0],
		'Fetch the edition',
		'Each entrance must call East/edition for every blueprint. West loses fiber at 5–8 s and power at 10–15 s. The WAN breaks at 8–9 s. Allow 200 ms total.',
		'Both legs of a remote call spend time and credits. Count delivered replies separately from crossings, including those that led to a timeout.',
	),
];
export const hybridBurst = cluster(
	'hybrid-migration',
	1,
	hybrid,
	[0, 2, 1, 0, 1, 1],
	'An export rush',
	'Eight five-part packages arrive at 8 s beside 140 reads/s. Supply runs dry at 6–15 s. Spot capacity disappears at 10–14 s. Each package takes 5.5 s.',
	'A discount can lower the bill without guaranteeing that hosts boot during a shortage. Compare warm and scheduled capacity at equal cost.',
);
export const interruptedBurst: Cluster = {
	...hybridBurst,
	title: 'The archive loses H1',
	brief:
		'Same eight packages and 140 reads/s. Keep the supply and spot incidents. H1 also fails at 10–14 s. Check where each web Pod starts.',
	lesson:
		'A host failure can interrupt exports and reads together. Compare where you put the Pods before increasing their number.',
	demand: {
		...hybridBurst.demand,
		faults: [...hybridBurst.demand.faults!, { kind: 'host', target: 'H1', at: 10, until: 14 }],
	},
	start: [4, 0, 3, 0, 1, 2],
};
