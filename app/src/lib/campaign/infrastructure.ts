import { scenarioTitle } from './series';
import {
	host,
	workload,
	type Demand,
	type HostPlan,
	type Infrastructure,
	type Region,
	type WorkloadPlan,
} from '../game/infrastructure/plan';
import type { InfrastructureFrame } from '../game/infrastructure/runtime';
import type { Chapter, ScenarioType } from './chapters';

export interface Targets {
	service?: number;
	completed?: number;
	first?: number;
	reads?: number;
	logged?: number;
	updated?: number;
	original?: number;
	canary?: number;
	cost: number;
	crossings?: number;
}
export interface Challenge {
	id: string;
	title: string;
	story: string;
	lesson: string;
	experiment: string;
	starter: Infrastructure;
	demand: Demand;
	targets: Targets;
}
/** An optional version for crews building on a shared installation.
 * The original incident stays available as an independent board. */
type ClusterGoal = Challenge & {
	construction?: Pick<Challenge, 'starter'> & Partial<Pick<Challenge, 'story' | 'demand' | 'targets'>>;
};
export interface ClusterChapter extends Chapter {
	type: ScenarioType;
	goals: ClusterGoal[];
	recap: string;
}
const region = (id: string): Region => ({ id, weight: 100, control: { x: 3, y: 3 }, managed: 0 });
const machine = (n: number, width: number, height: number, props: Partial<HostPlan> = {}): HostPlan => ({
	...host('H' + n, 'West', { x: 7, y: 1 + (n - 1) * 4, width, height }),
	...props,
});
const app = (image: WorkloadPlan['image'], props: Partial<WorkloadPlan> = {}): WorkloadPlan => ({
	...workload(image, 'West', image),
	...props,
});
export const wan = (a: string, b: string) => ({ a, b, latencyMs: 40, perSecond: 200, price: 0.002 });
export const newRegion = region;
const floor = (hosts: HostPlan[], workloads: WorkloadPlan[], east = false): Infrastructure => ({
	regions: east ? [region('West'), region('East')] : [region('West')],
	hosts,
	workloads,
	links: [],
	routing: 'weighted',
	ttl: 1,
});
function chapter(
	tier: Chapter['tier'],
	id: string,
	title: string,
	brief: string,
	recap: string,
	...goals: ClusterGoal[]
): ClusterChapter {
	return {
		tier,
		id,
		...scenarioTitle(id, title),
		brief,
		recap,
		goals,
		type: tier === 'Junior' ? 'Tutorial' : 'Campaign',
		workloads: goals.map((g) => g.id),
		separateBoards: true,
	};
}
const web = (rate: number, until = 15, at = 2) => ({ rate, at, until, deadline: 200, service: 'web' });
const batch = (count: number, workMs = 10000, at = 1) => ({ at, count, workMs, service: 'video' });
const small = () => machine(1, 2, 1);
const pair = () => [small(), machine(2, 2, 1)];
const one = () => floor([machine(1, 5, 2)], [app('ffmpeg')]);
const both = () =>
	floor(
		[small(), machine(2, 2, 1, { region: 'East' })],
		[app('nodejs'), app('nodejs', { id: 'mirror', region: 'East' })],
		true,
	);
const rollout = () => floor([small()], [app('nodejs', { replicas: 2, rollAt: 5, nextVersion: 3 })]);
const rush = () =>
	floor([machine(1, 1, 1), machine(2, 3, 1, { purchase: 'on-demand', start: 'automatic' })], [app('nodejs')]);
const masters = [{ ...batch(6, 4500), gpu: true }];
const reels = [1, 6, 11, 16].map((at) => batch(1, 2000, at));
const reclaim: NonNullable<Demand['faults']> = [{ kind: 'spot', target: 'West', at: 5, until: 8 }];
const cut: NonNullable<Demand['faults']> = [{ at: 5, until: 12, kind: 'fiber', target: 'West' }];
const outage: NonNullable<Demand['faults']> = [
	{ at: 5, until: 8, kind: 'fiber', target: 'West' },
	{ at: 10, until: 15, kind: 'region', target: 'West' },
];
const brokenLink: NonNullable<Demand['faults']> = [{ at: 8, until: 9, kind: 'link', target: 'West>East' }];
export const clusterChapters: ClusterChapter[] = [
	chapter(
		'Junior',
		'shared-machine',
		'The shared machine',
		'Paper Kite Studio has ten units of compute. Deliver one urgent trailer, then a whole batch of previews.',
		'A larger encoder finishes one file sooner. Independent copies can work on several files at once. Both draw on the same finite machine.',
		{
			id: 'first-cut',
			title: 'The trailer',
			story:
				'Uma needs the trailer by 6.1 s. RabbitMQ gives it to the first available FFmpeg encoder. On one unit the encode alone takes ten seconds.',
			lesson:
				'An image packages an application. Running it creates a container. Kubernetes places a group of containers called a Pod on one host. Each square reserves one unit of compute. Four units halve the time for one encode here.',
			experiment:
				'Measure once. Select FFmpeg and raise Units per Pod to 4. Compare the completion time after the one-second startup. Can the editor save more time?',
			starter: one(),
			demand: { duration: 12, jobs: [batch(1)] },
			targets: { first: 6100, cost: 6.3 },
		},
		{
			id: 'ten-previews',
			title: 'The contact sheet',
			story:
				'Now ten artists submit a preview each at 1 s. All ten have to arrive by 12 s. You still have the same ten squares.',
			lesson:
				'A Deployment keeps the requested number of copies running. Each FFmpeg Pod takes one video at a time. Four units make one video twice as fast, but four one-unit Pods can process four videos together.',
			experiment:
				'Measure one ten-unit Pod. Then choose one unit per Pod and ten replicas. Watch the queue empty and compare the bill.',
			starter: floor([machine(1, 5, 2)], [app('ffmpeg', { units: 10 })]),
			demand: { duration: 12, jobs: [batch(10)] },
			targets: { completed: 10, cost: 6.3 },
		},
	),
	chapter(
		'Junior',
		'keep-three',
		'Keep three running',
		'Nova’s seat map survived an app restart. Can it survive losing the machine underneath it?',
		'A Service follows ready Pods as they change. Spread replicas and leave room for replacements. Spare space on the wrong host cannot keep a service online.',
		{
			id: 'host-loss',
			title: 'A machine goes dark',
			story:
				'Ticket buyers send 170 requests per second through the web Service. Host H1 loses power from 6 to 12 s. One Node.js unit handles 88 requests per second.',
			lesson:
				'The control plane asks for replicas. A Service forwards requests to ready copies, which take one second to start. If a host fails, the controller creates new Pods elsewhere. Each needs enough space on one host.',
			experiment:
				'Measure first. Set Replicas to 3. Inspect H2 during the outage and compare replies within 200 ms.',
			starter: floor(pair(), [app('nodejs')]),
			demand: { duration: 16, requests: [web(170)], faults: [{ at: 6, until: 12, kind: 'host', target: 'H1' }] },
			targets: { service: 95, cost: 3 },
		},
		{
			id: 'zone-loss',
			title: 'Shared power',
			story:
				'Both machines use the same power supply in zone A. Maintenance takes all of zone A offline from 6 to 12 s.',
			lesson:
				'A zone is a group of machines that can fail together. Moving a machine to another zone makes it independent of this power outage. Spread by zone keeps copies apart when possible.',
			experiment:
				'Select H2 and change its power supply to zone B. Select Node.js and choose Spread by zone in More settings. Check how many seats still load.',
			starter: floor(pair(), [app('nodejs', { replicas: 3 })]),
			demand: {
				duration: 16,
				requests: [web(160)],
				faults: [{ at: 6, until: 12, kind: 'zone', target: 'West/A' }],
			},
			targets: { service: 95, cost: 3 },
		},
	),
	chapter(
		'Junior',
		'recover-data',
		'Where did the data go?',
		'Keep a customer booking through a database restart and a host replacement.',
		'A stable database identity helps locate its disk. The disk holds the rows. A zonal volume can survive a host failure and still be inaccessible from a different zone.',
		{
			id: 'saved-seat',
			title: 'Find seat 17',
			story:
				'Nia reserves seat 17 at 2 s. At 4 s her database container crashes. At 7 s maintenance replaces the entire Pod. She checks at 6 and 10 s.',
			lesson:
				'A StatefulSet gives the writer a stable identity. Temporary Pod storage survives a container restart here. A persistent volume keeps the record when a new Pod takes over.',
			experiment:
				'Measure both lookups. Select PostgreSQL and attach a persistent volume. Measure the same two lookups again.',
			starter: floor([small()], [app('postgresql')]),
			demand: {
				duration: 12,
				records: [
					{ at: 2, action: 'write', service: 'db', key: '17' },
					{ at: 6, action: 'read', service: 'db', key: '17' },
					{ at: 10, action: 'read', service: 'db', key: '17' },
				],
				faults: [
					{ at: 4, until: 5, kind: 'crash', target: 'db' },
					{ at: 7, until: 8, kind: 'delete', target: 'db' },
				],
			},
			targets: { reads: 2, cost: 2 },
		},
		{
			id: 'move-disk',
			title: 'Repair the writer',
			story:
				'The replacement machine is across town. When H1 goes down at 5 s, Nia checks her booking from the ticket desk.',
			lesson:
				'This volume binds to the first writer’s zone. Another host can mount it in that zone after the writer stops. A separate database replica would be needed to survive a zone outage.',
			experiment:
				'Inspect Pending during the outage. Put the spare host in the volume’s zone, then check seat 17 again.',
			starter: floor([small(), machine(2, 2, 1, { zone: 'B' })], [app('postgresql', { volume: true })]),
			demand: {
				duration: 12,
				records: [
					{ at: 2, action: 'write', service: 'db', key: '17' },
					{ at: 8, action: 'read', service: 'db', key: '17' },
				],
				faults: [{ at: 5, until: 11, kind: 'host', target: 'H1' }],
			},
			targets: { reads: 1, cost: 3 },
		},
	),
	chapter(
		'Junior',
		'opening-night',
		'Opening night',
		'Time cloud capacity for Nova’s ticket sales and handle an unexpected encore.',
		'A Pod autoscaler asks for copies. A node autoscaler supplies somewhere for them to run. Both take time, and ready machines cost money even when idle.',
		{
			id: 'scheduled-nodes',
			title: 'Doors at eight',
			story:
				'Sales jump from 40 to 320 seat checks per second at 8 s. A rental needs three seconds to boot. The show ends at 16 s.',
			lesson:
				'Each blue loading bay is one cloud machine. Always starts warm, scheduled boots at a chosen second, and automatic waits for a Pod that cannot fit. On-demand billing includes startup and idle time.',
			experiment:
				'Try four replicas on automatic hosts. Then schedule H2 from 4 to 16 s. Compare service and idle spend.',
			starter: rush(),
			demand: { duration: 20, requests: [web(40, 8), web(320, 16, 8), web(40, 19, 16)] },
			targets: { service: 99, cost: 3.7 },
		},
		{
			id: 'autoscale-web',
			title: 'The encore',
			story:
				'An unexpected second show draws 320 checks per second from 5 to 21 s. Cloud capacity is available when a Pod needs it.',
			lesson:
				'Horizontal Pod autoscaling (HPA) reacts to last second’s demand. Each unit targets 66 requests per second, leaving headroom. A Pending Pod can trigger an automatic host. A managed pool leases only the units requested.',
			experiment:
				'Enable autoscaling with a minimum of one and a maximum of four. Compare automatic provisioning with an always-ready host and inspect the peak Pending count.',
			starter: rush(),
			demand: { duration: 26, requests: [web(30, 5), web(320, 21, 5), web(30, 25, 21)] },
			targets: { service: 76, cost: 6 },
		},
	),
	chapter(
		'Senior',
		'overnight-farm',
		'The overnight render farm',
		'Paper Kite shares a compute budget between GPU renders, recurring exports and monitoring.',
		'A taint excludes workloads without permission. A selector can require that pool. A Job stops on completion, a CronJob schedules more work and a DaemonSet follows individual hosts.',
		{
			id: 'gpu-batch',
			title: 'Six final cuts',
			story:
				'Six masters require GPU encoding. The studio reserves the render pool for its artists and reclaims spare cloud machines at 5 s.',
			lesson:
				'A Job stops after its completion target. Replicas set its parallelism. A GPU request needs a GPU host. A toleration permits use of a tainted host. A selector restricts eligible pools.',
			experiment:
				'Try to place one CPU-only encoder and inspect why the master stays queued. Compare the parallelism needed on interruptible and owned hardware.',
			starter: floor(
				[small(), machine(2, 3, 1, { purchase: 'spot', gpu: true, pool: 'render', taint: 'NoSchedule' })],
				[app('ffmpeg', { controller: 'Job', completions: 6, selector: 'render', gpu: true })],
			),
			demand: { duration: 18, jobs: masters, faults: reclaim },
			targets: { completed: 6, cost: 8 },
			construction: {
				starter: floor([], []),
				story: 'Six masters arrive at 1 s. Each requires a GPU for 4.5 s. Spot hosts disappear from 5 to 8 s. Finish every master before the screening.',
			},
		},
		{
			id: 'scheduled-export',
			title: 'Review reels',
			story:
				'One review reel enters the queue every five seconds. Artists also need a log of each request to the screening room.',
			lesson:
				'A CronJob starts finite work at regular intervals. A logging sidecar follows each Pod. A DaemonSet puts one agent on each eligible host. Both consume space.',
			experiment:
				'Compare the cost of one agent per host with a logger attached to each web replica. Watch a completed export free its square.',
			starter: floor(
				[machine(1, 3, 2)],
				[app('nodejs', { replicas: 3 }), app('ffmpeg', { controller: 'CronJob', every: 10 })],
			),
			demand: { duration: 20, requests: [web(200, 19)], jobs: reels },
			targets: { completed: 4, logged: 3350, service: 99, cost: 4.3 },
			construction: {
				starter: floor([], []),
				story: 'Keep all six GPU masters running. Four additional reels arrive on the exports queue at 1, 6, 11 and 16 s. Log screening traffic while spot hosts disappear again.',
				demand: {
					duration: 20,
					requests: [web(200, 19)],
					jobs: [...masters, ...reels.map((job) => ({ ...job, service: 'exports' }))],
					faults: reclaim,
				},
				targets: { completed: 10, logged: 3350, service: 99, cost: 10 },
			},
		},
	),
	chapter(
		'Senior',
		'release-day',
		'Release day',
		'Roll out a new version of the Nova website without losing customers.',
		'An update needs room for the next Pod. A readiness failure stalls the rollout while the last working copy continues serving. Traffic weights control exposure to a canary.',
		{
			id: 'safe-rollout',
			title: 'Change the seating chart',
			story:
				'Nova ships a new seating chart at 5 s. Version 3 fails its readiness check. Version 2 has passed the test.',
			lesson:
				'A rolling update starts one replacement before draining an old copy. The gateway keeps the old version in service until the new one is ready.',
			experiment:
				'Make room for one surge Pod. Observe the faulty revision, then try another image while keeping the gateway busy.',
			starter: rollout(),
			demand: {
				duration: 18,
				requests: [
					{ ...web(140, 5), version: 1 },
					{ ...web(140, 17, 5), version: 2 },
				],
			},
			targets: { service: 99, original: 410, updated: 1100, cost: 3 },
			construction: { starter: floor([], []) },
		},
		{
			id: 'canary-web',
			title: 'A small audience',
			story: 'The next change needs a trial with 10% of 2,000 visitors. Keep everyone else on version 1.',
			lesson:
				'A canary is a second Deployment behind the same Service. The gateway divides traffic by relative weight and chooses a ready Pod within each Deployment.',
			experiment: 'Compare equal weights with a smaller share for version 2. Watch successful replies by version.',
			starter: floor(
				[machine(1, 4, 1)],
				[app('nodejs', { replicas: 2 }), app('nodejs', { id: 'trial', version: 2 })],
			),
			demand: { duration: 13, requests: [web(200, 12)] },
			targets: { service: 99, canary: 200, cost: 3 },
			construction: {
				starter: floor([], []),
				story: 'Start with v1 and v2 serving the same web endpoint. Only 10% of the first 2,000 visits may see v2. Then finish the rollout under load. From 16 s onward at least 1,100 visitors need v2.',
				demand: { duration: 23, requests: [web(200, 12), { ...web(200, 22, 16), version: 2 }] },
				targets: { service: 99, canary: 200, updated: 1100, cost: 4 },
			},
		},
	),
	chapter(
		'Senior',
		'second-region',
		'The second region',
		'Give Moonrise News an independent entrance and connect its private services across regions.',
		'Public fibers carry visitors. Private links carry internal requests. A regional outage can take both paths down at once, so each region needs its own serving capacity.',
		{
			id: 'two-fibers',
			title: 'Independent entrances',
			story:
				'One web app runs directly on each of two owned machines. West loses its public fiber from 5 to 12 s. East has no public traffic yet.',
			lesson:
				'Each platform is a separate region with its own public fiber. DNS decides which address to give readers. A cached address can outlast a fiber cut. Neither app needs Kubernetes.',
			experiment:
				'Give both regions a share of the requests. Compare the same outage with a shorter address lifetime.',
			starter: {
				...both(),
				regions: [
					{ id: 'West', weight: 100, managed: 0 },
					{ id: 'East', weight: 0, managed: 0 },
				],
				ttl: 6,
				hosts: [machine(1, 1, 1, { joined: false }), machine(2, 1, 1, { joined: false, region: 'East' })],
				workloads: [
					app('nodejs', { standalone: 'H1' }),
					app('nodejs', { id: 'backup', region: 'East', standalone: 'H2' }),
				],
			},
			demand: { duration: 18, requests: [web(70, 17)], faults: cut },
			targets: { service: 98, cost: 1.5 },
			construction: {
				starter: floor([], [], true),
				story: 'Serve readers in both regions. West loses its public fiber at 5–12 s. East loses its fiber at 13–16 s. Neither entrance alone can cover the event.',
				demand: {
					duration: 18,
					requests: [web(70, 17)],
					faults: [...cut, { kind: 'fiber', target: 'East', at: 13, until: 16 }],
				},
				targets: { service: 98, cost: 2 },
			},
		},
		{
			id: 'regional-failover',
			title: 'Keep the front page online',
			story:
				'Moonrise now runs a cluster in each region. Both receive traffic. West loses its fiber at 5 s, then the whole region at 10 s. East must serve the whole crowd during both outages.',
			lesson:
				'Weighted routing shares traffic. Failover tries regions in order. Cached addresses remain in use until their lifetime (TTL) expires.',
			experiment:
				'Compare routing policies and size the surviving region. Inspect the number of replies delivered by each fiber.',
			starter: both(),
			demand: { duration: 18, requests: [web(150, 17)], faults: outage },
			targets: { service: 94, cost: 4 },
			construction: {
				starter: floor([], [], true),
				story: 'Handle 150 requests/s. West loses its fiber at 5–8 s, then the region at 10–15 s. East loses its fiber at 2–4 s.',
				demand: {
					duration: 20,
					requests: [web(150, 19)],
					faults: [...outage, { kind: 'fiber', target: 'East', at: 2, until: 4 }],
				},
			},
		},
		{
			id: 'private-api',
			title: 'Look up the edition',
			story:
				'The public app in West needs the edition service in East. Both fibers are healthy. A private circuit fails briefly at 8 s.',
			lesson:
				'A downstream call names a local Service or region/service. Private calls need an explicit WAN link. Its throughput, delay and transfer bill apply in both directions.',
			experiment:
				'Compare a 40 ms circuit with a slower one. Check the request deadline, the transfer count and the bill.',
			starter: {
				...both(),
				regions: [region('West'), { ...region('East'), weight: 0 }],
				workloads: [
					app('nodejs', { calls: 'East/edition' }),
					app('nodejs', { id: 'editor', region: 'East', service: 'edition' }),
				],
			},
			demand: {
				duration: 16,
				requests: [{ ...web(40), via: 'East/edition' }],
				faults: brokenLink,
			},
			targets: { service: 90, cost: 6, crossings: 800 },
			construction: {
				starter: floor([], [], true),
				story: 'Both web entrances now need a downstream call to East/edition. West loses public access at 5–8 s and the whole region at 10–15 s. A private circuit breaks at 8–9 s. Keep the edition current, with at least 800 WAN crossings.',
				demand: {
					duration: 30,
					requests: [{ ...web(150, 29), via: 'East/edition' }],
					faults: [...outage, ...brokenLink],
				},
				targets: { service: 90, cost: 13, crossings: 800 },
			},
		},
	),
	chapter(
		'Staff',
		'hybrid-migration',
		'The hybrid migration',
		'Keep the archive online and clear Paper Kite’s export rush under a single infrastructure budget.',
		'Commitments reward steady demand. A reservation provides access to capacity. Spot instances may disappear, and managed compute trades a higher unit price for less idle time.',
		{
			id: 'hybrid-burst',
			title: 'A temporary contract',
			story:
				'The archive has one owned machine. Eight videos arrive at 8 s. The provider runs short of capacity from 6 to 15 s and reclaims spot hosts from 10 to 14 s.',
			lesson:
				'An always-on rental starts warm. Committed capacity has a lower fixed bill but no supply guarantee. A reservation guarantees supply in this exercise. A managed pool charges by requested unit and stops at its credit ceiling.',
			experiment:
				'Compare a scheduled fleet with managed overflow. Check the number of completed encodes against idle spend before choosing a contract.',
			starter: floor([small()], [app('nodejs', { replicas: 2 }), app('ffmpeg', { replicas: 4 })]),
			demand: {
				duration: 24,
				requests: [web(140, 23)],
				jobs: [batch(8, 5500, 8)],
				faults: [
					{ kind: 'shortage', target: 'West', at: 6, until: 15 },
					{ kind: 'spot', target: 'West', at: 10, until: 14 },
				],
			},
			targets: { service: 99, completed: 8, cost: 7 },
		},
	),
];
export const clusterById = new Map(clusterChapters.map((c) => [c.id, c]));
export const clusterRecaps = Object.fromEntries(clusterChapters.map((c) => [c.id, [c.recap]]));
export function score(frame: InfrastructureFrame, t: Targets) {
	const result: { label: string; value: string; goal: string; pass: boolean }[] = [];
	const min = (label: string, value: number, goal: number | undefined) => {
		if (goal !== undefined) result.push({ label, value: String(value), goal: '≥ ' + goal, pass: value >= goal });
	};
	if (t.service !== undefined)
		result.push({
			label: 'On time',
			value: frame.total ? frame.service.toFixed(1) + '%' : '—',
			goal: '≥ ' + t.service + '%',
			pass: frame.service >= t.service,
		});
	min('Videos', frame.completed, t.completed);
	min('Records recovered', frame.reads, t.reads);
	min('Logged replies', frame.logged, t.logged);
	min('v1 before release', frame.original, t.original);
	min('New version', frame.updated, t.updated);
	min('WAN crossings', frame.crossings, t.crossings);
	if (t.first)
		result.push({
			label: 'First video',
			value: frame.first ? frame.first / 1000 + ' s' : '—',
			goal: '≤ ' + t.first / 1000 + ' s',
			pass: !!frame.first && frame.first <= t.first,
		});
	if (t.canary)
		result.push({
			label: "Trial v2 replies",
			value: String((frame.versions[2] ?? 0) - frame.updated),
			goal: `${t.canary - 10}–${t.canary + 10}`,
			pass: Math.abs(((frame.versions[2] ?? 0) - frame.updated) - t.canary) <= 10,
		});
	result.push({
		label: 'Cost',
		value: frame.cost.toFixed(2),
		goal: '≤ ' + t.cost + ' cr',
		pass: frame.cost <= t.cost,
	});
	return result;
}

/** The small incident boards remain isolated examples. Campaigns share the player's fleet. */
export function constructionGoal(c: ClusterChapter, index: number): Challenge {
	const goal = c.goals[index];
	if (!goal.construction) return goal;
	const { construction, ...incident } = goal;
	return { ...incident, ...construction, starter: structuredClone(construction.starter) };
}
