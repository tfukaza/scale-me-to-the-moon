import type { Point } from '../../game/polyline';
import type { OrderCard, Receipt } from './types';
import { halfTile, placedAt, WorkshopCamera } from './workshop-camera';
import type { geometry } from './floor';

/** Relative half-tile coordinates keep saves independent of camera size.
 * A null slot is an unbuilt machine. Fixed infrastructure uses its home. */
export type Site = (Point & { readonly switches?: readonly number[] }) | null;
export type Layout = readonly Site[];
export type Tool = number | 'switch' | 'fiber' | 'remove' | undefined;
export interface CutHandle {
	readonly index: number;
	readonly point: Point;
	readonly label: string;
}
export type Floor = ReturnType<typeof geometry> & { readonly tiles?: readonly number[] };
const home = { x: 0, y: 0 };

export function inventory(card: OrderCard) {
	const pads = new Set<number>();
	for (const { pad, jack, construction } of card.sockets) {
		if (!construction || jack === undefined) continue;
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
	card.sockets.forEach(({ pad, jack }, i) => {
		if (jack !== undefined && pins[i]) {
			fitted.add(pad);
			fitted.add(jack);
		} else if (jack === undefined && pins[i] !== emptyPin(card, i)) {
			fitted.add(pad);
		}
	});
	return card.pads.map((_, i) => {
		if (!movable.has(i)) {
			const switches = saved?.[i]?.switches;
			return switches ? { ...home, switches } : home;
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
			(p.switches === undefined || (Array.isArray(p.switches) && p.switches.length <= 4 &&
				new Set(p.switches).size === p.switches.length &&
				p.switches.every((b: number) => Number.isInteger(b) && b >= 0 && b < 4)))));
}

// Modules ship with the deck's original configuration (including
// its return gate). Local add-ons start at their unleased position,
// even on later goals that start with the equipment already rented.
function emptyPin(card: OrderCard, i: number) {
	return card.sockets[i].module ? card.start[i] : 0;
}

export function dismantle(card: OrderCard, pins: readonly number[], pad: number) {
	return pins.map((v, i) => {
		const s = card.sockets[i];
		if (s.jack !== undefined && (s.pad === pad || s.jack === pad)) return 0;
		return s.pad === pad ? emptyPin(card, i) : v;
	});
}

// A live copy of an application shares its downstream cabling. The
// independent power / ingress jack is always addressed on its own deck.
function ownsJack(card: OrderCard, fitted: Receipt['fitted'], pad: number, jack: number) {
	return pad === jack || (card.pads[pad]?.routesFrom === jack && !!fitted?.[pad] && !fitted[pad].offline);
}

/** A live copy may start a drag just as it may finish one. */
export function hasJack(card: OrderCard, fitted: Receipt['fitted'], pad: number, layout?: Layout) {
	return card.sockets.some((s) => s.jack !== undefined &&
		(s.pad === pad || ownsJack(card, fitted, pad, s.jack)) &&
		(!layout || (layout[pad] && layout[s.pad] && layout[s.jack])));
}

export function wireSlot(card: OrderCard, a: number, b: number, fitted?: Receipt['fitted']) {
	return card.sockets.findIndex((s) => s.jack !== undefined && (
		(s.pad === a && ownsJack(card, fitted, b, s.jack)) ||
		(s.pad === b && ownsJack(card, fitted, a, s.jack))
	));
}

// Use exactly the same endpoints for installed strands and the preview.
export function wirePairs(card: OrderCard, index: number, fitted: Receipt['fitted']) {
	const pairs: [number, number][] = [];
	const socket = card.sockets[index];
	if (socket?.jack === undefined) return pairs;
	for (let i = 0; i < card.pads.length; i++) {
		if (ownsJack(card, fitted, i, socket.jack)) pairs.push([Math.min(i, socket.pad), Math.max(i, socket.pad)]);
	}
	return pairs;
}

/** Each handle describes the entire operation, even when the cable
 * order reverses on the second host or the two cables cross. */
export function sharedFiber(card: OrderCard, index: number, fitted: Receipt['fitted']) {
	const socket = card.sockets[index];
	const pairs = wirePairs(card, index, fitted);
	if (pairs.length < 2) return;
	const hosts = pairs.map(([i, j]) => i === socket.pad ? j : i);
	return {
		members: new Set([...hosts, socket.pad]),
		label: hosts.map((i) => card.pads[i].name).join(' + ') + ' → ' + card.pads[socket.pad].name,
	};
}

// Keep the other machines' home plates available even before they are
// fitted. A legal first move can never leave the last building stranded.
function fits(floor: Floor, positions: Point[], pad: number, p: Point) {
	const start = floor.positions[pad];
	if (p.x === start.x && p.y === start.y) return true;
	const { w, h } = floor.b;
	const width = (i: number) => 24 * (floor.tiles?.[i] ?? 4);
	const margin = width(pad) + 32;
	// A registered home can already sit inside the usual camera margin.
	// Allow steps along that edge and back toward the middle.
	if (
		p.x < Math.min(margin, start.x) || p.x > Math.max(w - margin, start.x) ||
		p.y < Math.min(145, start.y) || p.y > Math.max(h - 58 - 36 / floor.unit, start.y)
	) return false;
	for (let i = 0; i < positions.length; i++) {
		if (i === pad) continue;
		const anchor = floor.positions[i];
		for (const other of [positions[i], anchor]) {
			const dx = Math.abs(p.x - other.x), dy = Math.abs(p.y - other.y);
			// One tile extends 24px to each side. Keep a 44px service
			// aisle, and room for the two control strips on tiny tasks.
			const clearance = Math.max(180, width(pad) + width(i) + 44);
			if (dx >= clearance || dy >= 190) continue;
			// Only an already tight pair may share a shorter aisle. Keep
			// their horizontal clearance. Where the two 164px cases and
			// a 16px gutter don't fit side by side, protect both axes.
			const across = Math.abs(start.x - anchor.x), down = Math.abs(start.y - anchor.y);
			if (down >= 190 || dx < across || (across < 180 && dy < down)) return false;
		}
	}
	return true;
}

export function sitePlan(floor: Floor, layout: Layout) {
	const camera = new WorkshopCamera(floor.b, floor.unit);
	const positions = floor.positions.slice();
	const bases = floor.positions.map((anchor, pad) => {
		const home = camera.feet(anchor);
		const offset = layout[pad];
		const moved = offset ? placedAt(home, offset) : home;
		const p = camera.anchor(moved);
		const valid = fits(floor, positions, pad, p);
		if (valid) positions[pad] = p;
		return { ...(valid ? moved : home), pad, tiles: floor.tiles?.[pad] ?? 3 };
	});
	return { ...floor, ...camera.register(bases) };
}

export function lots(floor: Floor, placed: Floor, pad: number, edge: boolean) {
	const origin = floor.positions[pad];
	const camera = new WorkshopCamera(floor.b, floor.unit);
	const feet = camera.feet(origin);
	const sites = [{ point: origin, by: home }];
	if (floor.b.compact) return sites;
	// The dock must keep its suspended fiber over open space. Other
	// buildings can use either axis inside their construction zone.
	const reach = edge ? 2 : Math.min(16, Math.floor(floor.b.w / 70));
	for (let x = -reach; x <= reach; x++) {
		for (let y = -12; y <= 12; y++) {
			if ((!x && !y) || (x + y) % 2) continue;
			const by = { x, y };
			const point = camera.anchor(placedAt(feet, by));
			if (fits(floor, placed.positions, pad, point)) sites.push({ point, by });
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
