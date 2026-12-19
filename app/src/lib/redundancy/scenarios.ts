import type { Tier } from '../campaign/runtime';
import { starter, uninstall, type Kind, type Board } from '../factory/topology';

export type FailureClass = 'app' | 'ingress' | 'writer' | 'replica' | 'site';
interface WriteTraffic {
	readonly seconds: 'all' | readonly number[];
	readonly offsetMs: number;
}
const publication: WriteTraffic = { seconds: [3], offsetMs: 850 };
const updates: WriteTraffic = { seconds: 'all', offsetMs: 850 };
export interface Drill {
	readonly linkLoss?: readonly import('../game/engine/link-loss').LinkLoss[];
	id: string;
	title: string;
	tier: Tier;
	objective: string;
	lesson: string;
	faults: FailureClass[];
	build: Kind[];
	demand: number;
	writeTraffic?: WriteTraffic;
	replicationLinks?: boolean;
	/** Require timely, durable updates during the outage. */
	writes?: boolean;
	probes?: boolean;
	sites?: boolean;
	storageLinks?: boolean;
	budget?: number;
}
export const drills: Drill[] = [
	{
		id: 'lose-an-app',
		title: 'Lose an app server',
		tier: 'Junior',
		faults: ['app'],
		build: ['app'],
		demand: 32,
		objective: 'Keep reads under 200 ms when either app loses power.',
		lesson:
			'Trip App server 01. Place a second app, wire the balancer to it, then wire it to the database. Replay the outage and follow a successful reply.',
	},
	{
		id: 'survivor-capacity',
		title: 'Capacity after a failure',
		tier: 'Junior',
		faults: ['app'],
		build: ['app'],
		demand: 120,
		budget: 84,
		objective: 'Keep reads under 200 ms with 120 readers per second and one app offline. Spend at most $84/hr.',
		lesson:
			'Trip either app and inspect the surviving app’s queue. Increase its size or wire more serving capacity, then test every app.',
	},
	{
		id: 'ingress-failover',
		title: 'Lose an ingress path',
		tier: 'Senior',
		faults: ['ingress'],
		build: ['client', 'router', 'balance'],
		demand: 48,
		objective: 'Keep readers connected through each single fiber, router, and load balancer outage.',
		lesson:
			'Trip the first fiber. Lease another and wire an independent entry path to the app. Watch readers with a cached address during failover.',
	},
	{
		id: 'reader-failover',
		writeTraffic: publication,
		title: 'Serve reads with the writer offline',
		tier: 'Senior',
		faults: ['writer'],
		build: ['replica'],
		demand: 32,
		objective: 'Return the published version while the primary is offline.',
		lesson:
			'Connect the primary to a replica so it receives the publication. Connect the app to the replica so readers can reach that copy.',
	},
	{
		id: 'probe-timing',
		title: 'Health-check timing',
		tier: 'Senior',
		faults: ['app'],
		build: ['app'],
		demand: 32,
		probes: true,
		objective: 'Detect a failed app fast enough to meet the read deadline through the outage.',
		lesson:
			'Trip an app and compare physical power loss with its removal from rotation. Adjust probe timing and observe when the recovered app rejoins.',
	},
	{
		id: 'writer-recovery',
		writeTraffic: updates,
		replicationLinks: true,
		title: 'Restore writes after primary loss',
		tier: 'Senior',
		faults: ['writer'],
		build: ['replica'],
		demand: 32,
		writes: true,
		objective: 'Resume writes within two seconds and retain every acknowledged edit if the primary or a replication cable fails.',
		lesson:
			'Wire replicas to the writer and app. Enable promotion and compare local and replicated acknowledgements during writer loss and a replication cable cut.',
	},
	{
		id: 'site-loss',
		writeTraffic: publication,
		title: 'Lose a serving site',
		tier: 'Staff',
		faults: ['site'],
		build: ['client', 'router', 'balance', 'app', 'replica'],
		demand: 48,
		sites: true,
		objective: 'Serve the published version after either site loses its machines and links.',
		lesson:
			'Build a complete read path at Site B, including ingress and a replicated copy. Trip each site and trace a read.',
	},
	{
		id: 'service-ha',
		writeTraffic: updates,
		replicationLinks: true,
		title: 'Keep the service online',
		tier: 'Staff',
		faults: ['ingress', 'app', 'writer', 'replica', 'site'],
		storageLinks: true,
		build: ['client', 'router', 'balance', 'app', 'replica'],
		demand: 48,
		writes: true,
		sites: true,
		probes: true,
		objective:
			'Keep reads timely and resume durable writes through single ingress, app, database, cable, and site outages.',
		lesson:
			'Build independent serving paths and configure probes, replication and promotion. Replay the lowest-scoring fault to locate the shared dependency.',
	},
];
export const drillById = new Map(drills.map((d) => [d.id, d]));
export interface Design {
	board: Board;
	sites: Record<string, string>;
	probe: number;
	misses: number;
	successes: number;
	promote: boolean;
	synchronous: boolean;
}
export function startingDesign(d: Drill): Design {
	const board = starter('connected');
	if (!['survivor-capacity', 'probe-timing'].includes(d.id)) {
		uninstall(board, 'app2');
		board.nextDevice = { ...board.nextDevice, app: 2 };
	}
	board.nodes.find((n) => n.kind === 'primary')!.level = 4;
	if (d.id === 'ingress-failover') {
		board.nodes.push({ id: 'router1', kind: 'router', x: 160, y: 110, label: 'Edge router 01', level: 1 });
		board.links[0] = ['clients', 'router1', 'ingress'];
		board.links.push(['router1', 'lb1', 'uplink']);
	}
	if (d.sites) {
		board.platforms = [
			{ x: 0, y: 0, width: 1024, height: 384 },
			{ x: 0, y: 512, width: 1024, height: 384 },
		];
		for (const n of board.nodes) n.label += ' · Site A';
	}
	return {
		board,
		sites: {},
		probe: d.probes ? 4 : 0,
		misses: d.probes ? 2 : 1,
		successes: 1,
		promote: false,
		synchronous: false,
	};
}

export function workshopPrompt(
	drill: Drill,
	design: Design,
	measured: boolean,
	editing: boolean,
	qualified: boolean,
) {
	if (qualified) return 'Qualification passed. Replay a case to inspect which path returned the reply.';
	if (!measured) return 'Run the starting design and inspect one customer request during the outage.';
	if (!editing) return 'Inspect a request in the outage drill. Choose Edit design to change the board.';
	if (drill.id !== 'lose-an-app') return drill.lesson;
	const apps = design.board.nodes.filter((n) => n.kind === 'app');
	const second = apps.find((n) => n.id !== 'app1');
	if (!second) return 'Place a second app server on an empty tile.';
	const wired = (a: string, b: string) => design.board.links.some(([from, to]) => from === a && to === b);
	if (!wired('lb1', second.id))
		return 'Wire Load balancer to ' + second.label + '. Use a socket on the floor or open Wire endpoints.';
	if (!wired(second.id, 'db1'))
		return 'Wire ' + second.label + ' to Primary database so it can answer a read.';
	return 'Trip App server 01 again and trace the reply. Qualify design tests both app servers.';
}
