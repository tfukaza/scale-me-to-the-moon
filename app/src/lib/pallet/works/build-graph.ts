// A palette card is built on the fly: the player places any number of each
// allowed building type and runs fibers between any two buildings. These pure
// functions edit that construction and derive, from wiring alone, the pads,
// links and request-path roles the shared packet line measures. No scenario,
// goal or display name decides a role: the catalog's job for a type does.
import { buildingDef, isBuildingType, portsMatch, type BuildingType } from '../../game/placeables/catalog';
import { tileOwners, wall, type Block, type Grid, type GridProgram } from '../../game/resources/module-grid';
import { defaultRoof, resizeProgram, roofMin, type RoofSize } from '../../game/resources/node-program';
import { stockRoute, type PathLoad, type Route } from '../../game/resources/packet-line';
import type { Site, Layout } from './construction';
import { padDef } from './pad-type';
import type { Build, OrderCard, Pad, PlacedBuilding } from './types';

/** What the request path does with a building type. */
export type PathRole = 'dock' | 'host' | 'balancer' | 'store';
export interface BuildingStatus {
	readonly id: number;
	readonly pad: number;
	readonly role?: PathRole;
	readonly inPath: boolean;
	readonly reason?: string;
}
export interface CableStatus {
	readonly a: number;
	readonly b: number;
	readonly carries: boolean;
	readonly reason?: string;
}
export interface Topology {
	/** Pad of every application host, in placement order (dispatch order). */
	readonly hosts: readonly number[];
	readonly balancer?: number;
	readonly primary?: number;
	/** Workload roles for the packet line. */
	readonly load: Partial<PathLoad>;
	/** Wiring settings for the packet line. */
	readonly route: Partial<Route>;
	readonly buildings: readonly BuildingStatus[];
	readonly cables: readonly CableStatus[];
}

const dockId = 0;
const home = { x: 0, y: 0 };

/** The dock alone, on its home lot. */
export function emptyBuild(): Build {
	return { buildings: [{ id: dockId, type: 'dock', site: home }], cables: [] };
}

/** The largest platform side, in cells (one cell per floor tile). */
export const platformMax = 8;
/** True when a type carries modules on a surface the player sizes. */
export const sizable = (type: string) => isBuildingType(type) && !!buildingDef(type).roof;
export function validSize(size: RoofSize) {
	const side = (n: number) => Number.isInteger(n) && n >= roofMin && n <= platformMax;
	return side(size.width) && side(size.height);
}

/** Add a building of an allowed type. Its id is one past the largest id.
 * A platform starts with an empty surface of the given size. */
export function placeBuilding(build: Build, type: BuildingType, site: Site, size: RoofSize = defaultRoof): Build {
	const id = build.buildings.reduce((n, b) => Math.max(n, b.id), 0) + 1;
	const surface = sizable(type) ? { size, roof: Array<Block | null>(size.width * size.height).fill(null) } : {};
	return { ...build, buildings: [...build.buildings, { id, type, site, ...surface }] };
}

/** One platform's modules as a program, or undefined for other buildings. */
export function platformGrid(b: PlacedBuilding): { grid: Grid; width: number } | undefined {
	if (!b.size || !b.roof) return;
	return { grid: b.roof, width: b.size.width };
}

/** Every platform's surface, keyed by pad. */
export function platformRoofs(build: Build) {
	const roofs = new Map<number, { grid: Grid; width: number }>();
	build.buildings.forEach((b, pad) => {
		const roof = platformGrid(b);
		if (roof) roofs.set(pad, roof);
	});
	return roofs;
}

/** Why a module can't go on this cell, or '' when it fits. A Call stands on
 * the rim facing out; an In stands anywhere on the rim. */
export function moduleIssue(grid: Grid, width: number, cell: number, block: Block) {
	if (cell < 0 || cell >= grid.length) return 'Outside the platform.';
	if (grid[cell]) return 'That cell already holds a module.';
	const next = grid.with(cell, block);
	if (tileOwners(next, width)) return '';
	if (block.kind === 'in') return 'In goes on the edge of the platform.';
	if (block.kind === 'read') return wall(cell, width, grid.length) === undefined
		? 'Call goes on the edge of the platform.' : 'Call needs two free cells beside it along the edge.';
	return 'A Call already uses this cell for its returns.';
}

/** A Call always faces out through the wall it stands on. */
export function seatBlock(block: Block, cell: number, width: number, size: number): Block {
	if (block.kind !== 'read') return block;
	const out = wall(cell, width, size);
	return out === undefined ? block : { ...block, direction: out };
}

function editRoof(build: Build, id: number, edit: (b: PlacedBuilding & { size: RoofSize; roof: Grid }) => Grid | string) {
	let issue = '';
	const buildings = build.buildings.map((b) => {
		if (b.id !== id || !b.size || !b.roof) return b;
		const roof = edit({ ...b, size: b.size, roof: b.roof });
		if (typeof roof === 'string') {
			issue = roof;
			return b;
		}
		return { ...b, roof };
	});
	return { build: issue ? build : { ...build, buildings }, issue };
}

/** Fit a module on one platform cell. A refused fit returns the same build and why. */
export function fitModule(build: Build, id: number, cell: number, block: Block) {
	return editRoof(build, id, ({ roof, size }) => {
		const seated = seatBlock(block, cell, size.width, roof.length);
		return moduleIssue(roof, size.width, cell, seated) || roof.with(cell, seated);
	});
}

/** Replace a platform's whole surface, such as an edit in the platform view. */
export function setRoof(build: Build, id: number, grid: Grid) {
	return editRoof(build, id, ({ roof, size }) =>
		grid.length !== roof.length || !tileOwners(grid, size.width) ? 'Those modules don’t fit the platform.' : grid);
}

export function clearModule(build: Build, id: number, cell: number) {
	return editRoof(build, id, ({ roof }) => roof.with(cell, null)).build;
}

/** Fit or lift the local SQLite file on a platform's corner. */
export function setSqlite(build: Build, id: number, fitted: boolean): Build {
	return { ...build, buildings: build.buildings.map((b) => (b.id === id && b.roof ? { ...b, sqlite: fitted || undefined } : b)) };
}

/** Resize a platform, keeping its back and left edges and every module. */
export function resizePlatform(build: Build, id: number, size: RoofSize) {
	if (!validSize(size)) return { build, issue: 'Use ' + roofMin + ' to ' + platformMax + ' cells per side.' };
	let issue = '';
	const buildings = build.buildings.map((b) => {
		if (b.id !== id || !b.size || !b.roof) return b;
		const roof = resizeProgram(b.roof, b.size, size);
		if (typeof roof === 'number') {
			issue = 'A module at cell ' + (roof + 1) + ' would be cut off or leave the edge.';
			return b;
		}
		return { ...b, size, roof };
	});
	return { build: issue ? build : { ...build, buildings }, issue };
}

export function moveBuilding(build: Build, id: number, site: Site): Build {
	return { ...build, buildings: build.buildings.map((b) => (b.id === id ? { ...b, site } : b)) };
}

/** Remove a building and every fiber on it. The dock cannot be removed. */
export function removeBuilding(build: Build, id: number): Build {
	if (id === dockId) return build;
	return {
		buildings: build.buildings.filter((b) => b.id !== id),
		cables: build.cables.filter((c) => c.a !== id && c.b !== id),
	};
}

const joins = (c: Build['cables'][number], a: number, b: number) => (c.a === a && c.b === b) || (c.a === b && c.b === a);

/** Run a fiber between two standing buildings. A repeated pair is ignored. */
export function connect(build: Build, a: number, b: number): Build {
	const ids = new Set(build.buildings.map((x) => x.id));
	if (a === b || !ids.has(a) || !ids.has(b) || build.cables.some((c) => joins(c, a, b))) return build;
	return { ...build, cables: [...build.cables, { a, b }] };
}

export function disconnect(build: Build, a: number, b: number): Build {
	return { ...build, cables: build.cables.filter((c) => !joins(c, a, b)) };
}

/** Pad index of a building id (its position in placement order), or -1. */
export function padOf(build: Build, id: number) {
	return build.buildings.findIndex((b) => b.id === id);
}

/** Saved sites, in pad order, for the floor's layout. */
export function layoutOf(build: Build): Layout {
	return build.buildings.map((b) => b.site);
}

/** The same construction with the floor's current sites, in pad order. */
export function withSites(build: Build, layout: Layout): Build {
	return { ...build, buildings: build.buildings.map((b, i) => (layout[i] === undefined ? b : { ...b, site: layout[i] })) };
}

const validSite = (p: unknown) => {
	if (p === null) return true;
	if (!p || typeof p !== 'object' || !('x' in p) || !('y' in p)) return false;
	const { x, y } = p;
	return typeof x === 'number' && typeof y === 'number' && Number.isInteger(x) && Number.isInteger(y) &&
		Math.abs(x) <= 32 && Math.abs(y) <= 32 && (x + y) % 2 === 0;
};

const directions = new Set([0, 1, 2, 3]);
/** A saved platform: a valid size and a surface of known module shapes that
 * passes the same rim rules as the editor. The engine checks the rest. */
function validSurface(b: { size?: unknown; roof?: unknown; sqlite?: unknown }) {
	const { size, roof } = b;
	if (!size || typeof size !== 'object' || !('width' in size) || !('height' in size)) return false;
	const { width, height } = size;
	if (typeof width !== 'number' || typeof height !== 'number' || !validSize({ width, height })) return false;
	if (!Array.isArray(roof) || roof.length !== width * height) return false;
	const shaped = roof.every((cell) => cell === null || (typeof cell === 'object' && typeof cell.kind === 'string' && directions.has(cell.direction)));
	const sqlite = !('sqlite' in b) || b.sqlite === undefined || typeof b.sqlite === 'boolean';
	return shaped && sqlite && !!tileOwners(roof, width);
}

/** A saved construction fits this card: the dock first, allowed types,
 * unique ids and fibers between distinct standing buildings. */
export function validBuild(card: Pick<OrderCard, 'palette'>, data: unknown): data is Build {
	if (!card.palette || !data || typeof data !== 'object' || !('buildings' in data) || !('cables' in data)) return false;
	const { buildings, cables } = data;
	if (!Array.isArray(buildings) || !Array.isArray(cables) || !buildings.length) return false;
	const allowed = new Set<string>(card.palette.map((p) => p.type));
	const ids = new Set<number>();
	for (const [i, b] of buildings.entries()) {
		if (!b || typeof b !== 'object' || !Number.isInteger(b.id) || ids.has(b.id) || !validSite(b.site)) return false;
		if (i === 0 ? b.id !== dockId || b.type !== 'dock' : !allowed.has(b.type)) return false;
		if (i > 0 && sizable(b.type) && !validSurface(b)) return false;
		ids.add(b.id);
	}
	const pairs = new Set<string>();
	for (const c of cables) {
		if (!c || typeof c !== 'object' || !ids.has(c.a) || !ids.has(c.b) || c.a === c.b) return false;
		const key = Math.min(c.a, c.b) + '/' + Math.max(c.a, c.b);
		if (pairs.has(key)) return false;
		pairs.add(key);
	}
	return true;
}

/** The pad list for the floor and playback: the card's dock, then one pad
 * per building in placement order, numbered per type ("Node.js 2"). */
export function derivePads(card: Pick<OrderCard, 'pads' | 'palette'>, build: Build): Pad[] {
	const counts = new Map<string, number>();
	return build.buildings.map((b, i): Pad => {
		if (i === 0) return card.pads[0];
		const entry = card.palette?.find((p) => p.type === b.type);
		const n = (counts.get(b.type) ?? 0) + 1;
		counts.set(b.type, n);
		const name = (entry?.name ?? buildingDef(b.type).name) + (n > 1 ? ' ' + n : '');
		return { kind: entry?.kind ?? 'app', name, type: isBuildingType(b.type) ? b.type : undefined };
	});
}

/** The catalog's shop job for a type decides its part in the request path. */
export function pathRole(type: PlacedBuilding['type']): PathRole | undefined {
	if (type === 'dock') return 'dock';
	switch (buildingDef(type).shop?.kind) {
		case 'app': return 'host';
		case 'balance': return 'balancer';
		case 'primary': return 'store';
	}
}

const rank: Record<PathRole, number> = { dock: 0, balancer: 1, host: 2, store: 3 };

/** Derive the request path from wiring alone. The dock sends every request
 * to a load balancer it is wired to; otherwise to the first application host
 * it is wired to. The balancer takes turns between the hosts wired to it.
 * Hosts reach the one modeled database by their own fibers. Every placed
 * building is installed (and leased) whether or not traffic reaches it. */
export function topology(card: Pick<OrderCard, 'pads' | 'palette'> & { fixed?: Partial<Route> }, build: Build): Topology {
	const pads = derivePads(card, build);
	const roles = build.buildings.map((b) => pathRole(b.type));
	const byId = new Map(build.buildings.map((b, i) => [b.id, i]));
	const linked = (i: number, j: number) => build.cables.some((c) =>
		(byId.get(c.a) === i && byId.get(c.b) === j) || (byId.get(c.a) === j && byId.get(c.b) === i));
	const all = (role: PathRole) => roles.flatMap((r, i) => (r === role ? [i] : []));
	const hosts = all('host'), balancers = all('balancer'), stores = all('store');
	const gate = balancers.find((i) => linked(0, i));
	// The dock's first fiber to a host, in the order the player ran it.
	const firstDirect = build.cables
		.map((c) => (byId.get(c.a) === 0 ? byId.get(c.b) : byId.get(c.b) === 0 ? byId.get(c.a) : undefined))
		.find((i) => i !== undefined && roles[i] === 'host');
	const direct = gate === undefined && firstDirect !== undefined ? [firstDirect] : [];
	const behind = gate === undefined ? [] : hosts.filter((i) => linked(gate, i));
	const serving = new Set([...direct, ...behind]);
	const primary = stores.find((s) => hosts.some((h) => linked(h, s))) ?? stores[0];
	const dbHosts = primary === undefined ? [] : hosts.filter((h) => linked(h, primary));
	const balancer = gate ?? balancers[0];
	const api = card.fixed?.api ?? stockRoute.api;
	const index = (pad: number) => hosts.indexOf(pad);
	const route: Partial<Route> = {
		inlet: direct.length > 0,
		balanced: gate !== undefined,
		direct: direct.map(index),
		behind: behind.map(index),
		dbHosts: dbHosts.map(index),
		apps: hosts.length,
		hostSlots: hosts.map(() => api),
		db: stores.length > 0,
		embedded: dbHosts.length === 0,
		spareStores: Math.max(0, stores.length - 1),
	};
	const load: Partial<PathLoad> = { hostPads: hosts, balancer, primary, double: undefined };
	const name = (i: number) => (i === 0 ? 'the dock' : pads[i].name);
	const buildings = build.buildings.map((b, i): BuildingStatus => {
		const role = roles[i];
		const status = (inPath: boolean, reason?: string) => ({ id: b.id, pad: i, role, inPath, reason });
		if (role === 'dock') return status(true);
		if (role === 'host') {
			if (serving.has(i)) return status(true);
			if (gate !== undefined && linked(0, i)) return status(false, 'Not in the request path: the dock sends every request to ' + name(gate) + '.');
			if (gate === undefined && firstDirect !== undefined && linked(0, i))
				return status(false, 'Not in the request path: the dock already sends its requests to ' + name(firstDirect) + '.');
			return status(false, 'Not in the request path: no fiber from the dock or a load balancer reaches it.');
		}
		if (role === 'balancer') {
			if (i === gate) return behind.length ? status(true) : status(false, 'No server platform is wired to it, so it has nowhere to send requests.');
			if (gate !== undefined) return status(false, 'Not in the request path: only one load balancer is modeled.');
			return status(false, 'Not in the request path: no fiber from the dock reaches it.');
		}
		if (role === 'store') {
			if (i !== primary) return status(false, 'Not in the request path: only one database is modeled.');
			if (dbHosts.some((h) => serving.has(h))) return status(true);
			return status(false, dbHosts.length ? 'Not in the request path: no requests reach the server platform wired to it.'
				: 'Not in the request path: no server platform is wired to it.');
		}
		return status(false, 'Not in the request path: ' + pads[i].name + ' is not modeled on this floor.');
	});
	const cables = build.cables.map(({ a, b }): CableStatus => {
		const i = byId.get(a)!, j = byId.get(b)!;
		const order = (k: number) => { const r = roles[k]; return r ? rank[r] : 4; };
		const [up, down] = order(i) <= order(j) ? [i, j] : [j, i];
		const status = (carries: boolean, reason?: string) => ({ a, b, carries, reason });
		const from = padDef(pads[up]), to = padDef(pads[down]);
		if (!portsMatch(from, to) && !portsMatch(to, from))
			return status(false, pads[down].name + ' doesn’t accept requests from ' + name(up) + '.');
		const ru = roles[up], rd = roles[down];
		if (ru === 'dock' && rd === 'balancer')
			return up === 0 && down === gate ? status(true) : status(false, 'Not in the request path: only one load balancer is modeled.');
		if (ru === 'dock' && rd === 'host') {
			if (direct.includes(down)) return status(true);
			return status(false, gate !== undefined
				? 'Not in the request path: the dock sends every request to ' + name(gate) + '.'
				: 'Not in the request path: the dock already sends its requests to ' + name(firstDirect!) + '.');
		}
		if (ru === 'balancer' && rd === 'host') {
			if (up === gate) return status(true);
			return status(false, buildings[up].reason);
		}
		if (ru === 'host' && rd === 'store') {
			if (down !== primary) return status(false, 'Not in the request path: only one database is modeled.');
			return serving.has(up) ? status(true) : status(false, 'Not in the request path: no requests reach ' + name(up) + '.');
		}
		if (ru === 'host' && rd === 'host') return status(false, 'Not in the request path: server platforms don’t call each other here.');
		return status(false, 'Not in the request path: nothing sends requests over this fiber.');
	});
	return { hosts, balancer, primary, load, route, buildings, cables };
}

type Shape = Pick<OrderCard, 'pads' | 'palette' | 'sockets' | 'links'>;
function hasPath<T extends Shape>(card: T): card is T & { load: PathLoad; fixed: Partial<Route> } {
	return 'load' in card && 'fixed' in card && !!card.load && !!card.fixed;
}

/** The fixed-shape card a palette build stands for: derived pads, every
 * fiber as a link, type-level settings seated on the first building of their
 * type, and (for a request path) the wiring roles merged into the workload. */
export function deriveCard<T extends Shape>(card: T, build: Build): T {
	if (!card.palette) return card;
	const pads = derivePads(card, build);
	const types = build.buildings.map((b) => b.type);
	const sockets = card.sockets.map((s) => (s.building ? { ...s, pad: types.indexOf(s.building) } : s));
	const links = build.cables.map(({ a, b }) => [padOf(build, a), padOf(build, b)] as const);
	const derived = { ...card, pads, sockets, links };
	if (!hasPath(derived)) return derived;
	const t = topology(derived, build);
	// Each host runs the modules on its own platform.
	const speed = 'roof' in card && card.roof && typeof card.roof === 'object' && 'speed' in card.roof &&
		typeof card.roof.speed === 'number' ? card.roof.speed : 1;
	const programs: GridProgram[] = t.hosts.map((pad) => {
		const roof = platformGrid(build.buildings[pad]);
		return roof ? { ...roof, speed } : { grid: Array(defaultRoof.width * defaultRoof.height).fill(null), width: defaultRoof.width, speed };
	});
	// A platform keeps a local file only when the player fitted SQLite on it.
	const localStores = t.hosts.map((pad) => !!build.buildings[pad].sqlite);
	return { ...derived, load: { ...derived.load, ...t.load }, fixed: { ...derived.fixed, ...t.route, programs, localStores } };
}
