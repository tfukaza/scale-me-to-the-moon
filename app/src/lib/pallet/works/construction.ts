import type { RoofSize } from '../../game/resources/node-program';
import type { GridProgram } from '../../game/resources/module-grid';
import type { Point } from '../../game/polyline';
import type { OrderCard, Pad, Receipt } from './types';
import { campaignWorld, foundationOf } from './campaign-world';
import { atOffset, halfTile, placedAt, WorkshopCamera, type Foundation } from '$lib/render/workshop-camera';
import type { geometry } from './floor';
import { modemClearance } from './modem';

/** Relative half-tile coordinates keep saves independent of camera size.
 * A null slot is an unbuilt machine. Fixed infrastructure uses its home. */
export type Site = (Point & { readonly switches?: readonly number[]; readonly fabric?: number }) | null;
export type Layout = readonly Site[];
/** `build:<type>` arms placement of a palette building type. */
export type Tool = number | 'switch' | 'fabric' | 'fiber' | 'remove' | `build:${string}` | undefined;
/** The palette type an armed tool places, if any. */
export function placing(tool: Tool) {
	return typeof tool === 'string' && tool.startsWith('build:') ? tool.slice(6) : undefined;
}
export interface CutHandle {
	readonly index: number;
	readonly point: Point;
	readonly label: string;
}
export type Floor = ReturnType<typeof geometry> & {
	readonly tiles?: readonly number[];
	readonly headroom?: readonly number[];
};
const home = { x: 0, y: 0 };

/** Move the entire foundation by pairs of half steps so equipment, jacks
 * and pointer targets share the same clearance and grid parity. */
export function withHeadroom(floor: Floor, headroom: readonly number[]): Floor {
	if (!headroom.some(Boolean)) return floor;
	const step = 2 * halfTile.y;
	const positions = floor.positions.map((p, pad) => {
		const gap = headroom[pad] - p.y;
		return gap > 0 ? { x: p.x, y: p.y + step * Math.ceil(gap / step) } : p;
	});
	return { ...floor, positions, headroom };
}

/** Snap homes before computing clearance, placement previews or cable routes. */
export function fitPads(floor: Floor, tiles: readonly number[]): Floor {
	const camera = new WorkshopCamera(floor.b, floor.unit);
	const positions = floor.positions.map((p, i) => {
		const minimum = i === floor.dockPad ? modemClearance.y : floor.headroom?.[i];
		const margin = (tiles[i] * 2 + 1) * halfTile.x;
		const x = Math.min(floor.b.w - margin, Math.max(i === floor.dockPad ? modemClearance.x + halfTile.x : margin, p.x));
		return camera.anchor(camera.foundation({ x, y: p.y }, tiles[i], tiles[i], minimum));
	});
	return { ...floor, tiles, positions };
}

/** Surround the registered floor with open space, in whole tiles, so a
 * player can build past the screen. World positions stay where they were. */
export function expandFloor(floor: Floor, cols: number, rows: number): Floor {
	const dx = cols * 2 * halfTile.x, dy = rows * 2 * halfTile.y;
	if (!dx && !dy) return floor;
	const { b } = floor;
	return {
		...floor,
		b: {
			...b, w: b.w + 2 * dx, h: b.h + 2 * dy,
			dock: b.dock + dx, gate: b.gate + dx, store: b.store + dx, link: b.link + dx,
			mid: b.mid + dy, rows: [b.rows[0] + dy, b.rows[1] + dy],
		},
		positions: floor.positions.map((p) => ({ x: p.x + dx, y: p.y + dy })),
		headroom: floor.headroom?.map((h) => h + dy),
	};
}

export function inventory(card: OrderCard) {
	const pads = new Set<number>();
	// Every placed building on a palette card can be removed, except the dock.
	if (card.palette) {
		for (let i = 1; i < card.pads.length; i++) pads.add(i);
		return pads;
	}
	for (const { pad, jack, construction } of card.sockets) {
		if (!construction) continue;
		if (jack === undefined) {
			pads.add(pad);
			continue;
		}
		if (construction !== 'target') pads.add(pad);
		if (construction !== 'source') pads.add(jack);
	}
	return pads;
}

export function foundations(card: OrderCard, pins: readonly number[], saved?: Layout): Layout {
	const movable = inventory(card);
	// Keep paid equipment in legacy saves visible even if the player
	// disconnected its last fiber. Empty sockets need no foundation.
	const fitted = new Set<number>();
	// A buildable pad stands only while its build socket or cable is on.
	// Its other settings (a mounted file, a pool) don't raise the building.
	card.sockets.forEach(({ pad, jack, construction }, i) => {
		if (jack !== undefined && pins[i]) {
			fitted.add(pad);
			fitted.add(jack);
		} else if (jack === undefined && (construction === 'pad' || !movable.has(pad)) && pins[i] !== emptyPin(card, i)) {
			fitted.add(pad);
		}
	});
	return card.pads.map((_, i) => {
		if (!movable.has(i)) {
			const prior = saved?.[i];
			return prior ? { ...prior, ...home } : home;
		}
		const prior = saved?.[i];
		if (prior) return prior;
		return fitted.has(i) ? home : null;
	});
}

export function validLayout(data: unknown, size: number): data is Layout {
	const valid = (v: number) => Number.isInteger(v) && Math.abs(v) <= 32;
	return Array.isArray(data) && data.length === size &&
		data.every((p) => p === null || (p && valid(p.x) && valid(p.y) && (p.x + p.y) % 2 === 0 &&
			(p.fabric === undefined || (Number.isInteger(p.fabric) && p.fabric >= 0 && p.fabric < 4)) &&
			(p.switches === undefined || (Array.isArray(p.switches) && p.switches.length <= 4 &&
				new Set(p.switches).size === p.switches.length &&
				p.switches.every((b: number) => Number.isInteger(b) && b >= 0 && b < 4 && b !== p.fabric)))));
}

// Modules ship with the deck's original configuration (including
// its return gate). Local add-ons start at their unleased position,
// even on later goals that start with the equipment already rented.
function emptyPin(card: OrderCard, i: number) {
	return card.sockets[i].programCell ? (card.start[i] ?? 0) : 0;
}

/** Placing a building switches on the sockets that stand for it. */
export function erect(card: OrderCard, pins: readonly number[], pad: number) {
	return pins.map((v, i) => {
		const s = card.sockets[i];
		return s.pad === pad && s.construction === 'pad' && s.jack === undefined ? 1 : v;
	});
}

export function dismantle(card: OrderCard, pins: readonly number[], pad: number) {
	return pins.map((v, i) => {
		const s = card.sockets[i];
		if (s.jack !== undefined && (s.pad === pad || s.jack === pad)) return 0;
		return s.pad === pad ? emptyPin(card, i) : v;
	});
}

// A live copy of an application shares its downstream cabling. The
// independent power / ingress jack is always addressed on its own deck:
// a cable from a client never reaches the copy. A load balancer does.
function ownsJack(card: OrderCard, fitted: Receipt['fitted'], pad: number, jack: number, from?: number) {
	if (pad === jack) return true;
	if (from !== undefined && card.pads[from]?.kind === 'client') return false;
	return card.pads[pad]?.routesFrom === jack && !!fitted?.[pad] && !fitted[pad].offline;
}

// A palette card runs free-form fibers. Its wire indices are installed
// cables (`links` order); an uninstalled pair a < b encodes as
// links.length + a * pads + b, so the floor can preview it.
const links = (card: OrderCard) => card.links ?? [];
/** Whether a wire index names an installed cable. */
export function wired(card: OrderCard, pins: readonly number[], index: number) {
	return card.palette ? index >= 0 && index < links(card).length : !!pins[index];
}

/** A live copy may start a drag just as it may finish one. */
export function hasJack(card: OrderCard, fitted: Receipt['fitted'], pad: number, layout?: Layout) {
	if (card.palette) return pad >= 0 && pad < card.pads.length && (!layout || !!layout[pad]);
	return card.sockets.some((s) => s.jack !== undefined &&
		(s.pad === pad || ownsJack(card, fitted, pad, s.jack, s.pad)) &&
		(!layout || (layout[pad] && layout[s.pad] && layout[s.jack])));
}

export function wireSlot(card: OrderCard, a: number, b: number, fitted?: Receipt['fitted']) {
	if (card.palette) {
		const n = card.pads.length;
		if (a === b || a < 0 || b < 0 || a >= n || b >= n) return -1;
		const k = links(card).findIndex(([i, j]) => (i === a && j === b) || (i === b && j === a));
		return k >= 0 ? k : links(card).length + Math.min(a, b) * n + Math.max(a, b);
	}
	return card.sockets.findIndex((s) => s.jack !== undefined && (
		(s.pad === a && ownsJack(card, fitted, b, s.jack, s.pad)) ||
		(s.pad === b && ownsJack(card, fitted, a, s.jack, s.pad))
	));
}

// Use exactly the same endpoints for installed strands and the preview.
export function wirePairs(card: OrderCard, index: number, fitted: Receipt['fitted']) {
	const pairs: [number, number][] = [];
	if (card.palette) {
		const all = links(card), n = card.pads.length;
		if (index < 0) return pairs;
		const [a, b] = index < all.length ? all[index]
			: [Math.floor((index - all.length) / n), (index - all.length) % n];
		pairs.push([Math.min(a, b), Math.max(a, b)]);
		return pairs;
	}
	const socket = card.sockets[index];
	if (socket?.jack === undefined) return pairs;
	for (let i = 0; i < card.pads.length; i++) {
		if (ownsJack(card, fitted, i, socket.jack, socket.pad)) pairs.push([Math.min(i, socket.pad), Math.max(i, socket.pad)]);
	}
	return pairs;
}

/** Each handle describes the entire operation, even when the cable
 * order reverses on the second host or the two cables cross. */
export function sharedFiber(card: OrderCard, index: number, fitted: Receipt['fitted']) {
	if (card.palette) return;
	const socket = card.sockets[index];
	const pairs = wirePairs(card, index, fitted);
	if (pairs.length < 2) return;
	const hosts = pairs.map(([i, j]) => i === socket.pad ? j : i);
	return {
		members: new Set([...hosts, socket.pad]),
		label: hosts.map((i) => card.pads[i].name).join(' + ') + ' → ' + card.pads[socket.pad].name,
	};
}

// Buildings can stand anywhere on the visible floor. Foundations are drawn
// around whatever is built, so only the floor's edges and other buildings
// (checked by lots) limit a site.
function fits(floor: Floor, pad: number, p: Point) {
	const start = floor.positions[pad];
	if (pad === floor.dockPad && (p.x < modemClearance.x || p.y < modemClearance.y)) return false;
	if (p.x === start.x && p.y === start.y) return true;
	const { w, h } = floor.b;
	const margin = 24 * (floor.tiles?.[pad] ?? 4) + 8;
	return p.x >= Math.min(margin, start.x) && p.x <= Math.max(w - margin, start.x) &&
		p.y >= Math.max(floor.headroom?.[pad] ?? 0, Math.min(145, start.y)) &&
		p.y <= Math.max(h - 58 - 36 / floor.unit, start.y);
}

function roofFoundation(base: Foundation, size: RoofSize): Foundation {
	return { ...base, ...atOffset(base, (size.width - base.tiles) / 2,
		(size.height - (base.depth ?? base.tiles)) / 2, 0), tiles: size.width, depth: size.height };
}

function foundationsOverlap(a: Foundation, b: Foundation, gap = 0) {
	return Math.abs(a.u - b.u) < (a.tiles + b.tiles) / 2 + gap &&
		Math.abs(a.v - b.v) < ((a.depth ?? a.tiles) + (b.depth ?? b.tiles)) / 2 + gap;
}

/** Resizing keeps the corner and the surviving fittings in world space. */
export function roofClearance(floor: ReturnType<typeof sitePlan>, hosts: readonly number[], size: RoofSize) {
	const bases = floor.bases.map(base => hosts.includes(base.pad) ? roofFoundation(base, size) : base);
	for (const i of hosts) {
		const a = bases[i], w = a.tiles / 2, d = (a.depth ?? a.tiles) / 2;
		const corners = [[-w, -d], [w, -d], [w, d], [-w, d]];
		for (const [u, v] of corners) {
			const { x, y } = floor.camera.project(atOffset(a, u, v, 0));
			if (x < 8 || x > floor.b.w - 8 || y < 8 || y > floor.b.h - 8)
				return 'The platform would cross the edge of the deck.';
		}
		if (bases.some(b => b.pad !== i && foundationsOverlap(a, b)))
			return 'The platform would overlap another building.';
	}
	return '';
}

/** Seat every pad's building on its registered lot and register the
 * resulting entities with the camera. `world` holds the buildings, standing
 * ones on its floor, and the cables between them. */
export function sitePlan(floor: Floor, layout: Layout, pads: readonly Pad[], { roofSize, hosts = [], wires, program, roofs }: {
	roofSize?: RoofSize;
	hosts?: readonly number[];
	wires?: readonly (readonly [number, number])[];
	/** The roof program the hosts run, mounted on them as modules. */
	program?: Pick<GridProgram, 'grid' | 'width'>;
	/** Each platform's own surface by pad. Overrides `roofSize`, `hosts` and `program`. */
	roofs?: ReadonlyMap<number, Pick<GridProgram, 'grid' | 'width'>>;
} = {}) {
	const surfaces = roofs ?? new Map(program ? hosts.map((pad) => [pad, program] as const) : []);
	const sizeOf = (pad: number): RoofSize | undefined => {
		const own = surfaces.get(pad);
		if (own) return { width: own.width, height: own.grid.length / own.width };
		return !roofs && roofSize && hosts.includes(pad) ? roofSize : undefined;
	};
	const camera = new WorkshopCamera(floor.b, floor.unit);
	const positions = floor.positions.slice();
	const bases = floor.positions.map((anchor, pad): Foundation => {
		const home = camera.feet(anchor);
		const offset = layout[pad];
		// Re-seat older half-step saves on the nearest whole lot.
		const size = floor.tiles?.[pad] ?? 3;
		const moved = offset ? camera.foundation(camera.anchor(placedAt(home, offset)), size) : home;
		const p = camera.anchor(moved);
		const valid = fits(floor, pad, p);
		if (valid) positions[pad] = p;
		const foundation = { ...(valid ? moved : home), pad, tiles: size };
		const surface = sizeOf(pad);
		// A platform the player sized stands on a margin of deck.
		return surface ? { ...roofFoundation(foundation, surface), ...(roofs?.has(pad) && { margin: true }) } : foundation;
	});
	const world = campaignWorld(pads, bases, { standing: pad => layout[pad] !== null, wires, roofs: surfaces });
	const seated = bases.map((base, i) => world.buildings[i]
		? { ...foundationOf(world.buildings[i], base.pad), ...(base.margin && { margin: true }) } : base);
	return { ...floor, ...camera.register(seated), world };
}

/** Every whole-tile site on the floor where the building fits without
 * touching another standing building. Unbuilt pads reserve nothing. */
export function lots(floor: Floor, placed: ReturnType<typeof sitePlan>, pad: number, edge: boolean, layout?: Layout, aisle = 1) {
	const camera = placed.camera;
	const feet = camera.feet(floor.positions[pad]);
	const base = placed.bases[pad];
	// Ask the other buildings, keeping a one-tile aisle around each.
	const standing = placed.world.buildings.filter((_, i) => i !== pad && (!layout || layout[i]));
	const clear = (candidate: Foundation) => !standing.some(b => b.overlaps(candidate, candidate, aisle));
	const sites = clear(base) ? [{ point: camera.anchor(base), by: home }] : [];
	if (floor.b.compact) return sites.length ? sites : [{ point: camera.anchor(base), by: home }];
	// The dock must keep its suspended fiber over open space.
	const reachX = edge ? 2 : Math.ceil(floor.b.w / halfTile.x);
	const reachY = edge ? 12 : Math.ceil(floor.b.h / halfTile.y);
	for (let x = -reachX; x <= reachX; x++) {
		for (let y = -reachY; y <= reachY; y++) {
			if ((!x && !y) || (x + y) % 4 || (x - y) % 4) continue;
			const by = { x, y };
			const at = placedAt(feet, by);
			if (!fits(floor, pad, camera.anchor(at))) continue;
			const candidate = base.depth === undefined ? { ...base, ...at }
				: roofFoundation({ ...base, ...at, tiles: floor.tiles?.[pad] ?? 4, depth: undefined },
					{ width: base.tiles, height: base.depth });
			if (!clear(candidate)) continue;
			sites.push({ point: camera.anchor(candidate), by });
		}
	}
	return sites;
}

export function nearest(sites: ReturnType<typeof lots>, x: number, y: number) {
	let best = sites[0];
	let distance = Infinity;
	for (const site of sites) {
		const score = ((site.point.x - x) / halfTile.x) ** 2 + ((site.point.y - y) / halfTile.y) ** 2;
		if (score < distance) {
			distance = score;
			best = site;
		}
	}
	return best;
}
