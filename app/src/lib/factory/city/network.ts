import { fiberMount, machines, type Board, type CableRims, type Kind } from '../topology';

export const equipment = {
	fiber: [machines.client.name, 'client'],
	uplink: ['Site uplink', 'router'],
	gateway: ['Envoy HTTP gateway', 'balance'],
	app: ['Kubernetes app pool', 'app'],
	cache: ['Redis cache', 'cache'],
	writer: ['PostgreSQL writer', 'primary'],
	reader: ['PostgreSQL read replicas', 'replica'],
	log: ['Apache Kafka event log', 'counter'],
	index: ['Elasticsearch index', 'cache'],
	chat: ['Connection gateway', 'balance'],
	object: ['Amazon S3 object store', 'primary'],
	worker: ['FFmpeg workers', 'app'],
	analytics: ['Analytics consumer', 'report'],
	backup: ['Backup vault', 'replica'],
	collector: ['OpenTelemetry collector', 'router'],
} as const satisfies Record<string, readonly [string, Kind]>;
export type Role = keyof typeof equipment;
export interface Position {
	x: number;
	y: number;
}
export interface Site extends Position {
	id: string;
	bayStart?: number;
	bayLayoutVersion?: number;
	bayCount?: number;
	name: string;
	width: number;
	height: number;
	online: boolean;
}
export interface Unit extends Position {
	id: string;
	site: string;
	role: Role;
	online: boolean;
	level?: number;
	cacheLifetime?: number;
	writerId?: string;
	replicaShare?: number;
	replicationPaused?: boolean;
}
export interface Cable {
	id: string;
	from: string;
	to: string;
	trunk: boolean;
	online: boolean;
	epoch?: number;
	blocksReply?: boolean;
	rims?: CableRims;
	bandwidth: number;
	latency: number;
}
export interface Transit {
	id: string;
	epoch: number;
}
export function inFlight(path: readonly Cable[]): Transit[] {
	return path.map((c) => ({ id: c.id, epoch: c.epoch ?? 0 }));
}
export interface Layout {
	sites: Site[];
	units: Unit[];
	cables: Cable[];
	serial: number;
}
const ports: Record<Role, readonly Role[]> = {
	fiber: ['gateway', 'app'],
	gateway: ['app', 'gateway', 'log'],
	app: ['writer', 'reader', 'cache', 'chat', 'index', 'object', 'log'],
	writer: ['reader', 'log', 'backup'],
	log: ['index', 'analytics', 'chat'],
	object: ['worker'],
	worker: ['object'],
	cache: [],
	reader: [],
	chat: [],
	index: [],
	analytics: [],
	backup: ['writer'],
	uplink: ['uplink'],
	collector: ['collector','log'],
};
export function mismatch(from: Unit, to: Unit) {
	if (from.id === to.id || (from.role === 'uplink' && from.site === to.site))
		return 'Choose a different endpoint.';
	if (!ports[from.role].includes(to.role))
		return (
			equipment[from.role][0] +
			' cannot send its operation to ' +
			equipment[to.role][0] +
			(from.role === 'gateway'
				? '. HTTP needs an application endpoint. Caches take key lookups and databases take queries.'
				: '.')
		);
	return '';
}
export function wire(layout: Layout, a: Unit, b: Unit) {
	const issue = mismatch(a, b);
	if (issue) return issue;
	const trunk = a.role === 'uplink';
	if (
		['reader', 'backup'].includes(b.role) &&
		a.role === 'writer' &&
		layout.cables.some(
			(c) =>
				c.to === b.id && c.from !== a.id && layout.units.find((n) => n.id === c.from)?.role === 'writer',
		)
	)
		return 'A replica or vault follows one authoritative writer. Disconnect its old source first.';
	if (
		a.role === 'log' &&
		layout.cables.some(
			(c) =>
				c.to === b.id && c.from !== a.id && layout.units.find((n) => n.id === c.from)?.role === 'log',
		)
	)
		return 'This consumer has one subscription. Use another consumer for a second log.';
	if (
		layout.cables.some(
			(c) => (c.from === a.id && c.to === b.id) || (trunk && c.from === b.id && c.to === a.id),
		)
	)
		return 'This cable is already installed.';
	layout.cables.push({
		id: 'line-' + ++layout.serial,
		from: a.id,
		to: b.id,
		trunk,
		online: true,
		bandwidth: trunk ? 100 : 240,
		latency: trunk ? 30 : 3,
	});
	return '';
}
export function siteAt(layout: Layout, p: Position) {
	return layout.sites.find(
		(s) => p.x >= s.x && p.x < s.x + s.width && p.y >= s.y && p.y < s.y + s.height,
	);
}
export function addSite(layout: Layout, p: Position, name?: string, width = 640, height = 384) {
	const x = Math.round(p.x / 32) * 32,
		y = Math.round(p.y / 32) * 32;
	if (
		layout.sites.some(
			(s) =>
				x < s.x + s.width + 64 &&
				x + width + 64 > s.x &&
				y < s.y + s.height + 64 &&
				y + height + 64 > s.y,
		)
	)
		return;
	const id = 'site-' + ++layout.serial;
	const site = {
		id,
		name: name ?? 'Platform ' + (layout.sites.length + 1),
		x,
		y,
		width,
		height,
		online: true,
	};
	layout.sites.push(site);
	layout.units.push({ id: id + '-port', site: id, role: 'uplink', x: 64, y: 64, online: true });
	return site;
}
export function install(layout: Layout, site: Site, role: Role, p: Position, id = '') {
	const x = Math.round(p.x / 32) * 32,
		y = Math.round(p.y / 32) * 32;
	if (
		x < 48 ||
		y < 48 ||
		x > site.width - 48 ||
		y > (site.bayStart ?? site.height) - 48 ||
		layout.units.some((n) => n.site === site.id && Math.abs(n.x - x) < 96 && Math.abs(n.y - y) < 96)
	)
		return;
	const unit = { id: id || role + '-' + ++layout.serial, site: site.id, role, x, y, online: true };
	layout.units.push(unit);
	return unit;
}
export function referenceCity(): Layout {
	const layout: Layout = { sites: [], units: [], cables: [], serial: 0 };
	const floor = addSite(layout, { x: 0, y: 0 }, 'Factory floor', 2048, 704)!;
	const rows: [Role, number, number][] = [
		['fiber', 64, 224],
		['gateway', 256, 192],
		['app', 512, 192],
		['cache', 768, 96],
		['writer', 1024, 192],
		['reader', 1280, 96],
		['backup', 1536, 192],
		['log', 1024, 448],
		['index', 1280, 448],
		['analytics', 1536, 448],
		['chat', 768, 448],
		['object', 512, 448],
		['worker', 256, 448],
	];
	for (const [role, x, y] of rows) install(layout, floor, role, { x, y }, role);
	const get = (id: string) => layout.units.find((n) => n.id === id)!;
	Object.assign(get('fiber'), fiberMount);
	for (const [a, b] of [
		['fiber', 'gateway'],
		['gateway', 'app'],
		['gateway', 'log'],
		['app', 'cache'],
		['app', 'writer'],
		['app', 'reader'],
		['app', 'index'],
		['app', 'chat'],
		['app', 'object'],
		['app', 'log'],
		['writer', 'reader'],
		['writer', 'backup'],
		['backup', 'writer'],
		['writer', 'log'],
		['log', 'index'],
		['log', 'analytics'],
		['log', 'chat'],
		['object', 'worker'],
		['worker', 'object'],
	])
		wire(layout, get(a), get(b));
	return layout;
}
/** Bring the original three demonstration sites onto one continuous factory deck.
 * Preserve equipment, cable IDs, machine settings and any platforms the player added. */
export function joinDemoPlatforms(layout: Layout) {
	const names = ['Public edge', 'Primary site', 'Recovery site'];
	const original = layout.sites.slice(0, 3);
	if (
		original.length !== 3 ||
		!original.every((site, i) => site.id === 'site-' + (i + 1) && site.name === names[i])
	)
		return;
	const primary = original[1],
		width = original.reduce((w, site) => w + site.width + 128, 0);
	const extra = layout.sites.slice(3);
	const overlaps = extra.some(
		(site) => site.x < width && site.x + site.width > 0 && site.y < 704 && site.y + site.height > 0,
	);
	const x = overlaps ? Math.max(...extra.map((site) => site.x + site.width)) + 192 : 0;
	let offset = 0;
	for (const site of original) {
		for (const n of layout.units)
			if (n.site === site.id) {
				n.x += offset;
				n.site = 'main-deck';
				if (!site.online) n.online = false;
			}
		offset += site.width + 128;
	}
	layout.sites = [
		{ ...primary, id: 'main-deck', name: 'Factory floor', x, y: 0, width, height: 704, online: true },
		...extra,
	];
	const local = new Set(layout.units.filter((n) => n.site === 'main-deck').map((n) => n.id));
	for (const c of layout.cables) if (c.trunk && local.has(c.from) && local.has(c.to)) c.trunk = false;
}
/** Import a classic single-deck blueprint as one physical site. Keep stable installation IDs. */
export function singleSite(board: Board): Layout {
	const role: Record<Kind, Role> = {
		client: 'fiber',
		router: 'gateway',
		balance: 'gateway',
		pooler: 'gateway',
		app: 'app',
		primary: 'writer',
		replica: 'reader',
		cache: 'cache',
		counter: 'log',
		report: 'analytics',
		object: 'object',
		broker: 'log',
		edge: 'cache',
		stream: 'log',
		olap: 'analytics',
		encoder: 'worker',
	};
	const layout: Layout = { sites: [], units: [], cables: [], serial: 0 };
	const top = Math.min(0, ...board.nodes.map((n) => n.y)) - 96;
	const site = addSite(
		layout,
		{ x: 0, y: 0 },
		'Primary site',
		Math.max(640, ...board.nodes.map((n) => n.x + 224)),
		Math.max(384, ...board.nodes.map((n) => n.y - top + 96)),
	)!;
	for (const n of board.nodes)
		layout.units.push({
			id: n.id,
			site: site.id,
			role: role[n.kind],
			online: true,
			level: n.level,
			cacheLifetime: n.cachePolicy?.ttl,
			writerId: n.kind === 'app' ? n.writerId : undefined,
			replicaShare: n.kind === 'app' ? board.replicaShare : undefined,
			replicationPaused: n.kind === 'replica' ? n.replicationPaused : undefined,
			x: n.x + 160,
			y: n.y - top,
		});
	for (const [from, to, id, reply] of board.links)
		layout.cables.push({
			id: id ?? 'imported-' + ++layout.serial,
			blocksReply: reply === 'block',
			from,
			to,
			trunk: false,
			online: true,
			latency: 3,
			bandwidth: 240,
		});
	return layout;
}

/** Physical transit and logical service connections consume the same per-cable budgets in both directions. */
export function transitDelay(path: readonly Cable[]) {
	return path.reduce((sum, c) => sum + c.latency, 0);
}
export class Network {
	readonly units = new Map<string, Unit>();
	readonly cables = new Map<string, Cable>();
	private readonly sites = new Map<string, Site>();
	private readonly outgoing = new Map<string, Cable[]>();
	private readonly transit = new Map<string, { site: string; cable: Cable }[]>();
	readonly traffic = new Map<string, number>();
	readonly replies = new Map<string, number>();
	constructor(readonly layout: Layout) {
		this.rebuild();
	}
	rebuild() {
		this.units.clear();
		this.sites.clear();
		this.cables.clear();
		this.outgoing.clear();
		this.transit.clear();
		for (const s of this.layout.sites) this.sites.set(s.id, s);
		for (const n of this.layout.units) this.units.set(n.id, n);
		for (const c of this.layout.cables) {
			this.cables.set(c.id, c);
			const a = this.units.get(c.from),
				b = this.units.get(c.to);
			if (!a || !b) continue;
			if (c.trunk) {
				for (const [from, to] of [
					[a.site, b.site],
					[b.site, a.site],
				]) {
					const routes = this.transit.get(from) ?? [];
					routes.push({ site: to, cable: c });
					this.transit.set(from, routes);
				}
			} else {
				const ports = this.outgoing.get(a.id) ?? [];
				ports.push(c);
				this.outgoing.set(a.id, ports);
			}
		}
	}
	up(id: string) {
		const n = this.units.get(id);
		return !!n?.online && !!this.sites.get(n.site)?.online;
	}
	open(c: Cable) {
		return c.online && this.up(c.from) && this.up(c.to);
	}
	private available(c: Cable, size: number) {
		return (
			this.open(c) && (this.traffic.get(c.id) ?? 0) + (this.replies.get(c.id) ?? 0) + size <= c.bandwidth
		);
	}
	path(from: string, to: string, size = 1): Cable[] | undefined {
		const a = this.units.get(from),
			b = this.units.get(to);
		const service = this.outgoing.get(from)?.find((c) => c.to === to && this.available(c, size));
		if (!a || !b || !service) return;
		if (a.site === b.site) return [service];
		const queue = [{ site: a.site, path: [] as Cable[] }],
			seen = new Set([a.site]);
		for (let i = 0; i < queue.length; i++) {
			const next = queue[i];
			for (const hop of this.transit.get(next.site) ?? []) {
				if (seen.has(hop.site) || !this.available(hop.cable, size)) continue;
				const path = [...next.path, hop.cable];
				if (hop.site === b.site) return [...path, service];
				seen.add(hop.site);
				queue.push({ site: hop.site, path });
			}
		}
	}
	targets(from: string, role: Role) {
		return (this.outgoing.get(from) ?? [])
			.map((c) => this.units.get(c.to)!)
			.filter((n) => n.role === role);
	}
	clearTraffic() {
		this.traffic.clear();
		this.replies.clear();
	}
	send(path: Cable[], reply = false, size = 1) {
		if (!path.every((c) => this.available(c, size) && (!reply || !c.blocksReply))) return false;
		const meter = reply ? this.replies : this.traffic;
		for (const c of path) meter.set(c.id, (meter.get(c.id) ?? 0) + size);
		return true;
	}
}
