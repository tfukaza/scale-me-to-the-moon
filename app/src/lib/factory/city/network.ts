import { defaultRoof, type RoofSize } from '../../game/resources/node-program';
import type { Operation } from './operations';
import type { Packet, Traffic } from '../../game/traffic';
import { fiberMount, footprintRadius, machineRadius, machines, squareSpan, tileCenter, tileSize, type Board, type CableRims, type Kind } from '../topology';

export const equipment = {
	fiber: [machines.client.name, 'client'],
	uplink: ['Site uplink', 'router'],
	gateway: ['Envoy HTTP gateway', 'balance'],
	app: ['Node.js', 'app'],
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
	/** Fixed installed capacity or metered burst capacity for application pools. */
	hosting?: 'owned' | 'cloud';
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
	/** Identifies the public connections which survive a backend restart. */
	gatewayEpoch?: number;
	programs?: import('./application-roof').Programs;
	/** Original conflicting circuits retained for explicit import, never execution. */
	handlerImports?: readonly import('./endpoint-upgrade').HandlerImport[];
	/** Saved handlers whose old fittings could not all be separated in place. */
	roofRepairs?: readonly Operation[];
	roofSize?: RoofSize;
	/** The installed API accepts all endpoints unless an explicit set is fitted. */
	operations?: readonly Operation[];
	cacheReads?: boolean;
	cacheMedia?: boolean;
	reuseUploadReceipts?: boolean;
	renderPolicy?: import('../video').Policy;
	renderOnly?: import('../video').Job['type'];
	/** Let this worker take the other rendition when its assigned queue is empty. */
	renderLend?: true;
	feedSource?: 'inbox' | 'posts';
	/** Maximum audience admitted by this inbox's log consumer. Zero pauses new fan-out. */
	inboxAudienceMax?: number;
	id: string;
	site: string;
	role: Role;
	online: boolean;
	level?: number;
	cacheLifetime?: number;
	writerId?: string;
	replicaShare?: number;
	replicationPaused?: boolean;
	/** Keep the follower syncing while closing it to newly routed reads. */
	holdReads?: boolean;
	streamCommits?: boolean;
	tableIndex?: boolean;
}
export function equipmentName(unit: Pick<Unit, 'role' | 'inboxAudienceMax'>) {
	return unit.role === 'chat' && unit.inboxAudienceMax !== undefined ? 'Subscriber inbox' : equipment[unit.role][0];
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
/** A routed hop keeps the installed cable's endpoints. Only the traversal can run backwards. */
export interface Crossing extends Cable {
	readonly back?: boolean;
	readonly dropped?: boolean;
}
export interface Transit {
	id: string;
	epoch: number;
	wan?: true;
	dropped?: boolean;
}
export interface WanBlock {
	link: string;
	kind: 'offline' | 'at-capacity';
}
export function inFlight(path: readonly Crossing[]): Transit[] {
	return path.map(c => ({ id: c.id, epoch: c.epoch ?? 0, ...(c.trunk && { wan: true }), ...(c.dropped && { dropped: true }) }));
}
export interface Layout {
	readonly linkLoss?: readonly import('../../game/engine/link-loss').LinkLoss[];
	/** New application buildings start with this installation's module kit. */
	appTemplate?: import('./application-roof').Programs;
	appTemplateImports?: readonly import('./endpoint-upgrade').HandlerImport[];
	linkedSchema?: import('./linked-tables').LinkedSchema;
	tableRange?: import('./table-range').TableRange;
	feedAudience?: import('./publications').FeedAudience;
	sites: Site[];
	units: Unit[];
	cables: Cable[];
	serial: number;
}
const ports: Record<Role, readonly Role[]> = {
	fiber: ['gateway', 'app'],
	gateway: ['app', 'gateway', 'log'],
	app: ['writer', 'reader', 'cache', 'chat', 'index', 'object', 'log'],
	writer: ['reader', 'log', 'backup', 'writer'],
	log: ['index', 'analytics', 'chat', 'app'],
	object: ['worker', 'app', 'log'],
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
export function roofSpan({ width, height }: RoofSize) {
	return { width: width * tileSize, height: height * tileSize };
}

function unitSpan(role: Role, roof?: RoofSize) {
	return roof ? roofSpan(roof) : squareSpan(role === 'fiber' ? footprintRadius('client') : machineRadius);
}

export function freeSiteSlot(layout: Layout, site: Site, role: Role, p: Position, moving?: Unit, roof?: RoofSize) {
	const programSize = roof ?? moving?.roofSize ??
		(role === 'app' && (moving?.programs ?? layout.appTemplate) ? defaultRoof : undefined);
	const span = unitSpan(role, programSize);
	const x = tileCenter(p.x, 0, span.width / 2), y = tileCenter(p.y, 0, span.height / 2);
	if (x < span.width / 2 || y < span.height / 2 || x > site.width - span.width / 2 ||
		y > (site.bayStart ?? site.height) - span.height / 2) return;
	for (const unit of layout.units) {
		if (unit === moving || unit.site !== site.id) continue;
		const other = unitSpan(unit.role, unit.programs ? unit.roofSize ?? defaultRoof : undefined);
		if (Math.abs(tileCenter(unit.x, 0, other.width / 2) - x) * 2 < span.width + other.width &&
			Math.abs(tileCenter(unit.y, 0, other.height / 2) - y) * 2 < span.height + other.height) return;
	}
	return { x, y };
}
export function install(layout: Layout, site: Site, role: Role, p: Position, id = '') {
	const slot = freeSiteSlot(layout, site, role, p);
	if (!slot) return;
	const { x, y } = slot;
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
export function transitDelay(path: readonly Crossing[], reply = false) {
	let delay = 0;
	for (let i = 0; i < path.length; i++) {
		const cable = path[reply ? path.length - 1 - i : i];
		delay += cable.latency;
		if (cable.dropped) break;
	}
	return delay;
}

export function recordTransit(traffic: Traffic, packet: Packet, path: readonly Crossing[], at: number, reply = false) {
	for (let i = 0; i < path.length; i++) {
		const cable = path[reply ? path.length - 1 - i : i];
		traffic.leg(packet, cable.from, cable.to, at, at + cable.latency, reply !== !!cable.back);
		at += cable.latency;
		if (cable.dropped) break;
	}
	return at;
}
export class Network {
	readonly units = new Map<string, Unit>();
	readonly cables = new Map<string, Cable>();
	private readonly sites = new Map<string, Site>();
	private readonly outgoing = new Map<string, Cable[]>();
	private readonly transit = new Map<string, { site: string; cable: Cable }[]>();
	readonly traffic = new Map<string, number>();
	readonly replies = new Map<string, number>();
	constructor(readonly layout: Layout, private readonly loss?: import('../../game/engine/link-loss').LinkLosses) {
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
	hosting(id: string) {
		const n = this.units.get(id);
		return n && this.sites.get(n.site)?.hosting;
	}
	up(id: string) {
		const n = this.units.get(id);
		return !!n?.online && !!this.sites.get(n.site)?.online;
	}
	open(c: Cable) {
		return c.online && this.up(c.from) && this.up(c.to);
	}
	resolve(wire: readonly Transit[], reply = false) {
		const path: Crossing[] = [];
		for (const hop of wire) {
			const cable = this.cables.get(hop.id);
			if (hop.dropped || !cable || !this.open(cable) || (cable.epoch ?? 0) !== hop.epoch || reply && cable.blocksReply) return;
			path.push(cable);
		}
		return path;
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
		const path = this.sitePath(a.site, b.site, size);
		path?.push(service);
		return path;
	}
	/** Construction check. Power, holds and current link load are checked only when a Call runs. */
	hasInstalledRoute(from: string, to: string) {
		const a = this.units.get(from), b = this.units.get(to);
		return !!a && !!b && !!this.outgoing.get(from)?.some(cable => cable.to === to) &&
			(a.site === b.site || this.sitePath(a.site, b.site) !== undefined);
	}
	private sitePath(from: string, to: string, size?: number) {
		const queue = [{ site: from, path: [] as Cable[] }], seen = new Set([from]);
		for (let i = 0; i < queue.length; i++) {
			const next = queue[i];
			for (const hop of this.transit.get(next.site) ?? []) {
				if (seen.has(hop.site) || (size !== undefined && !this.available(hop.cable, size))) continue;
				const path = [...next.path, hop.cable];
				if (hop.site === to) return path;
				seen.add(hop.site);
				queue.push({ site: hop.site, path });
			}
		}
	}
	/** Inspect a failed booking without reserving traffic or adding a hop. */
	wanBlock(from: string, to: string): WanBlock | undefined {
		const a = this.units.get(from), b = this.units.get(to);
		if (!a || !b || a.site === b.site ||
			!this.outgoing.get(from)?.some(c => c.to === to && this.available(c, 1))) return;
		const open = this.sitePath(a.site, b.site, 0);
		if (open) return this.wanFull(open);
		const offline = this.sitePath(a.site, b.site)?.find(c => !this.open(c));
		if (offline) return { link: offline.id, kind: 'offline' };
	}
	wanFull(path: readonly Cable[]): WanBlock | undefined {
		const full = path.find(c => c.trunk && this.open(c) && !this.available(c, 1));
		if (full) return { link: full.id, kind: 'at-capacity' };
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
	/** Reserve the whole trip, then mark reverse hops on this path only. */
	send(path: Crossing[], reply = false, size = 1) {
		for (const hop of path) {
			const c = hop.back ? this.cables.get(hop.id) : hop;
			if (!c || !this.available(c, size) || (reply && c.blocksReply)) return false;
		}
		// Each service cable follows its WAN hops. Walk back from its destination
		// to orient those hops, including paths restored from cable IDs on a reply.
		let destination: string | undefined;
		for (let i = path.length - 1; i >= 0; i--) {
			const c = path[i];
			const back = c.trunk && this.units.get(c.from)!.site === destination;
			if (back && !c.back) path[i] = { ...c, back };
			if (i && path[i - 1].trunk) {
				const port = c.trunk && !back ? c.from : c.to;
				destination = this.units.get(port)!.site;
			}
		}
		for (let i = 0; i < path.length; i++) {
			const index = reply ? path.length - 1 - i : i;
			const c = path[index];
			const reverse = reply !== !!c.back;
			const meter = reverse ? this.replies : this.traffic;
			meter.set(c.id, (meter.get(c.id) ?? 0) + size);
			if (this.loss?.drops(reverse ? c.to : c.from, reverse ? c.from : c.to)) {
				path[index] = { ...c, dropped: true };
				break;
			}
		}
		return true;
	}
}
