import type { Hazard } from './incidents';
export const machines = {
	counter: {
		name: 'Click workers',
		group: 'Compute',
		price: 0,
		capacity: 8,
		desc: 'Consumes accepted click events on allocated app slots and delivers them over a private reporting connection.',
	},
	report: {
		name: 'Reporting store',
		group: 'Storage',
		price: 0,
		capacity: 0,
		desc: 'Receives click reports from connected workers. A second reporting destination can take over during an outage.',
	},
	router: {
		name: 'Edge router',
		group: 'Network',
		price: 5,
		capacity: 420,
		desc: 'Forwards client traffic through connected ports. A second ingress path can keep service available during a port outage.',
	},
	client: {
		name: 'Clients',
		group: 'Traffic',
		price: 0,
		capacity: 500,
		desc: 'Readers and authors generate requests for the application.',
	},
	balance: {
		name: 'Load balancer',
		group: 'Network',
		price: 4,
		capacity: 360,
		desc: 'Distributes incoming requests across connected application servers.',
	},
	app: {
		name: 'App server',
		group: 'Compute',
		price: 8,
		capacity: 88,
		desc: 'Runs the prebuilt read and update operations. Connect storage to serve records.',
	},
	primary: {
		name: 'Primary database',
		group: 'Storage',
		price: 12,
		capacity: 60,
		desc: 'Commits edits and serves the latest version of each record.',
	},
	cache: {
		name: 'Cache',
		group: 'Storage',
		price: 5,
		capacity: 320,
		desc: 'Keeps the last 32 requested records in memory. Cached copies expire after 8 seconds.',
	},
	replica: {
		name: 'Read replica',
		group: 'Storage',
		price: 7,
		capacity: 60,
		desc: 'Serves a copy of the primary, two seconds behind committed writes.',
	},
} as const;
export type Kind = keyof typeof machines;
export interface Machine {
	id: string;
	kind: Kind;
	label: string;
	x: number;
	y: number;
	level: number;
	healthChecks?: boolean;
	role?: 'mirror';
	externalAuthority?: boolean;
	independentTransit?: boolean;
	splitRouting?: boolean;
}
// The first two fields preserve the endpoint-pair format of earlier blueprints.
export type Connection = [from: string, to: string, installation?: string];
export const machineArt = (kind: Kind) =>
	kind === 'counter' ? 'app' : kind === 'report' ? 'primary' : kind;
export interface Board {
	nodes: Machine[];
	links: Connection[];
	nextDevice?: Partial<Record<Kind, number>>;
	nextLink?: number;
	authorPrimary: boolean;
	replicaShare: number;
}
export interface Offer {
	id: string;
	name: string;
	client: string;
	number: string;
	description: string;
	peak: number;
	hot: number;
	keys: number;
	budget: number;
	reward: number;
	mix: string;
	hazard?: Hazard;
}
export const offers: Offer[] = [
	{
		id: 'blog',
		mix: 'Most readers open the same featured post.',
		name: 'The viral blog',
		client: 'Lunar Press',
		number: '01',
		description:
			'A front-page feature is about to send a wave of readers to a small publishing service.',
		peak: 104,
		hot: 0.84,
		keys: 250,
		budget: 48,
		reward: 240,
	},
	{
		id: 'catalog',
		mix: 'Shoppers browse 1,600 products with little overlap.',
		name: 'Catalog launch',
		client: 'Orbit Supply',
		number: '02',
		description:
			'A storewide launch sends shoppers across a wide catalog while merchants update prices.',
		peak: 109,
		hot: 0.04,
		keys: 1600,
		budget: 52,
		reward: 320,
	},
	{
		id: 'relay',
		number: '04',
		name: 'Orbital relay',
		client: 'Meridian Network',
		description:
			'A ground station goes dark during a live broadcast. Keep the remaining application pool serving the audience.',
		peak: 114,
		hot: 0.8,
		keys: 350,
		budget: 60,
		reward: 460,
		hazard: 'app-outage',
		mix: 'Most viewers request the live broadcast page. Each app server can process 88 requests/s per size unit.',
	},
	{
		id: 'archive',
		number: '05',
		name: 'Archive night',
		client: 'Umbra Library',
		description:
			'An archive release collides with storage compaction. Readers still expect the latest dispatch on time.',
		peak: 87,
		hot: 0.89,
		keys: 700,
		budget: 56,
		reward: 510,
		hazard: 'disk-pressure',
		mix: 'Nine in ten readers open the same dispatch. Rare requests spread across the archive.',
	},
];
export function starter(): Board {
	const board: Board = {
		nodes: [
			{ id: 'clients', kind: 'client', label: 'Clients', x: 105, y: 185, level: 1 },
			{ id: 'lb1', kind: 'balance', label: 'Load balancer', x: 325, y: 185, level: 1 },
			{ id: 'app1', kind: 'app', label: 'App server 01', x: 570, y: 96, level: 1 },
			{ id: 'app2', kind: 'app', label: 'App server 02', x: 570, y: 278, level: 1 },
			{ id: 'db1', kind: 'primary', label: 'Primary database', x: 862, y: 185, level: 1 },
		],
		links: [
			['clients', 'lb1'],
			['lb1', 'app1'],
			['lb1', 'app2'],
			['app1', 'db1'],
			['app2', 'db1'],
		],
		authorPrimary: true,
		replicaShare: 50,
	};
	identifyInstallations(board);
	return board;
}
export const copyBoard = (b: Board): Board => JSON.parse(JSON.stringify(b));
export const hourly = (b: Board) =>
	b.nodes.reduce((sum, n) => sum + machines[n.kind].price * n.level, 0);
export function compatible(a: Kind, b: Kind) {
	return (
		(a === 'client' && (b === 'router' || b === 'balance' || b === 'app')) ||
		(a === 'router' && (b === 'balance' || b === 'app')) ||
		(a === 'counter' && b === 'report') ||
		(a === 'app' && b === 'counter') ||
		(a === 'balance' && b === 'app') ||
		(a === 'app' && ['primary', 'replica', 'cache'].includes(b)) ||
		(a === 'cache' && (b === 'primary' || b === 'replica'))
	);
}
export function link(b: Board, a: Machine, c: Machine) {
	if (!compatible(a.kind, c.kind) || b.links.some(([x, y]) => x === a.id && y === c.id))
		return false;
	b.links.push([a.id, c.id, nextLinkId(b)]);
	return true;
}
export function place(b: Board, kind: Kind, x: number, y: number) {
	if (kind === 'primary' && b.nodes.some((n) => n.kind === kind)) return null;
	b.nextDevice ??= {};
	let i = b.nextDevice[kind] ?? 1;
	while (b.nodes.some((n) => n.id === kind + i)) i++;
	b.nextDevice[kind] = i + 1;
	const n: Machine = {
		id: kind + i,
		kind,
		label: machines[kind].name + ' ' + String(i).padStart(2, '0'),
		x,
		y,
		level: 1,
	};
	for (const other of b.nodes) {
		if (
			((kind === 'app' && (other.kind === 'client' || other.kind === 'router')) ||
				(kind === 'router' && other.kind === 'app')) &&
			b.nodes.some((m) => m.kind === 'balance')
		)
			continue;
		if (
			(kind === 'app' || kind === 'balance') &&
			other.kind === 'client' &&
			b.nodes.some((m) => m.kind === 'router')
		)
			continue;
		link(b, other, n);
		link(b, n, other);
	}
	b.nodes.push(n);
	return n;
}

function nextLinkId(board: Board) {
	board.nextLink = (board.nextLink ?? 0) + 1;
	return 'wire-' + board.nextLink;
}
export function identifyInstallations(board: Board) {
	board.nextDevice ??= {};
	for (const node of board.nodes) {
		const serial = Number(node.id.match(/\d+$/)?.[0] ?? 0);
		board.nextDevice[node.kind] = Math.max(board.nextDevice[node.kind] ?? 1, serial + 1);
	}
	for (const wire of board.links) wire[2] ??= nextLinkId(board);
}
export function uninstall(board: Board, id: string) {
	board.nodes = board.nodes.filter((n) => n.id !== id);
	board.links = board.links.filter(([a, b]) => a !== id && b !== id);
}
