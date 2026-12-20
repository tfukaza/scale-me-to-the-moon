// The fiber between two buildings on the live floor, and the loose lead while a cable is pulled. Both use the
// workshop's jacket sheet and jack plugs. A cable plugs into a seat on each building's edge: the one the player
// dropped it on, or else the one facing the other end. It runs along the deck's tile axes. Packets are light in the same fiber; a cable on the launch dock runs on up the crane's lead.
import { Platform, type Building, type Cable } from '../../game/placeables/entities';
import type { CableRecord, CableSeat, PlaneRecord } from '../../game/placeables/defs';
import type { LightSample } from '../../factory/cable-pulse';
import { intakeOf, moduleSeat, portOf, seatCell } from '../../game/placeables/ports';
import type { Point } from '../../game/polyline';
import { fiber } from '../fiber';
import { ethernetArt } from '../../factory/ethernet-jack';
import { fiberColors } from '../works/fiber-bundles';
import { liveCamera, type SpriteSheets } from './live-paint';

type Box = { readonly u: number; readonly v: number; readonly hu: number; readonly hv: number };
const step = 0.5, stub = 0.5;

function box(b: Building): Box {
	const { tiles, depth } = b.footprint();
	return { u: b.at.u, v: b.at.v, hu: tiles / 2, hv: depth / 2 };
}
const snap = (x: number) => Math.round(x / step) * step;
const point = (p: { u: number; v: number }): Box => ({ u: p.u, v: p.v, hu: 0, hv: 0 });

/**
 * Every building's walls are divided into seats a cable can plug into: one per tile along the wall, or one per module
 * cell on a server platform. The same seats serve a cable the player plugged in by hand and one placed for them.
 */
export function edgeCells(b: Building) {
	if (b instanceof Platform) return b.grid;
	const { tiles, depth } = b.footprint();
	return { cols: Math.max(1, Math.round(tiles)), rows: Math.max(1, Math.round(depth)) };
}

/** The seat of `b` nearest a deck point: the wall the point is closest to (or furthest past), and the cell along
 * that wall under it. Aimed at another building's center, it is the seat facing that building. */
export function edgeSeat(b: Building, at: PlaneRecord): CableSeat {
	const { u, v, hu, hv } = box(b), { cols, rows } = edgeCells(b);
	const walls: [CableSeat['side'], number][] = [['u-', at.u - (u - hu)], ['u+', u + hu - at.u], ['v-', at.v - (v - hv)], ['v+', v + hv - at.v]];
	const side = walls.reduce((best, w) => (w[1] < best[1] ? w : best))[0];
	const alongU = side[0] === 'u';
	const count = alongU ? rows : cols;
	const offset = alongU ? (at.v - (v - hv)) / (2 * hv) : (at.u - (u - hu)) / (2 * hu);
	return { side, cell: Math.max(0, Math.min(count - 1, Math.floor(offset * count))) };
}

/** The jack at a seat: the wall point at the middle of its cell and the stub out from it. */
function seatJack(b: Building, seat: CableSeat) {
	const a = box(b), { cols, rows } = edgeCells(b);
	const alongU = seat.side[0] === 'u', sign = seat.side[1] === '+' ? 1 : -1;
	const count = alongU ? rows : cols, half = alongU ? a.hv : a.hu;
	const t = (alongU ? a.v : a.u) - half + (Math.min(seat.cell, count - 1) + 0.5) * 2 * half / count;
	const wall = alongU ? { u: a.u + sign * a.hu, v: t } : { u: t, v: a.v + sign * a.hv };
	const lead = alongU ? { u: wall.u + sign * stub, v: t } : { u: t, v: wall.v + sign * stub };
	return { wall, lead, alongU };
}

/** The seat of a platform's In module: a cable that brings requests into the platform plugs in there, so moving the
 * In moves the plug with it. */
export function intakeSeat(platform: Platform): CableSeat | undefined {
	const intake = intakeOf(platform);
	return intake && moduleSeat(intake);
}
export { seatCell };

/** Deck points from one building to another building or to a free deck point. An end without a seat of its own
 * takes the seat facing the other end (that end's seat when it has one). A cable's `to` end feeds requests into it,
 * so on a platform with an In module it plugs into the In. */
function route(from: Building, to: Building | PlaneRecord, seats?: CableRecord['seats']) {
	const end = 'footprint' in to ? box(to) : point(to);
	const toSeat = (to instanceof Platform && intakeSeat(to)) || seats?.to;
	const far = 'footprint' in to && toSeat ? seatJack(to, toSeat) : undefined;
	// A cable out of a platform with no seat of its own plugs into the Call that carries it.
	const call = !seats?.from && 'footprint' in to ? portOf({ from, to, seats }, from) : undefined;
	const out = seatJack(from, seats?.from ?? (call && moduleSeat(call)) ?? edgeSeat(from, far ? far.lead : end));
	const pts = [out.wall, out.lead];
	if ('footprint' in to) {
		const back = far ?? seatJack(to, edgeSeat(to, out.lead));
		const p = out.lead, q = back.lead;
		if (out.alongU === back.alongU) {
			// Parallel walls: cross over halfway.
			const mid = out.alongU ? snap((p.u + q.u) / 2) : snap((p.v + q.v) / 2);
			pts.push(out.alongU ? { u: mid, v: p.v } : { u: p.u, v: mid }, out.alongU ? { u: mid, v: q.v } : { u: q.u, v: mid });
		} else pts.push(out.alongU ? { u: q.u, v: p.v } : { u: p.u, v: q.v });
		pts.push(q, back.wall);
	} else {
		const p = out.lead;
		pts.push(out.alongU ? { u: end.u, v: p.v } : { u: p.u, v: end.v }, { u: end.u, v: end.v });
	}
	return pts;
}

/** Screen points of the cable, without repeated or collinear points. */
export function cablePath(from: Building, to: Building | PlaneRecord, seats?: CableRecord['seats']): Point[] {
	const path: Point[] = [];
	for (const d of route(from, to, seats)) {
		const p = liveCamera.project({ u: d.u, v: d.v, z: 0 });
		const a = path.at(-2), b = path.at(-1);
		if (b && Math.abs(b.x - p.x) < 0.5 && Math.abs(b.y - p.y) < 0.5) continue;
		if (a && b && Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) < 0.5) path.pop();
		path.push(p);
	}
	return path;
}

/** Distance from a screen point to a path. */
export function distanceTo(path: readonly Point[], p: Point) {
	let best = Infinity;
	for (let i = 1; i < path.length; i++) {
		const a = path[i - 1], b = path[i];
		const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy || 1;
		const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
		best = Math.min(best, Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y));
	}
	return best;
}

const [, blue] = fiberColors;
/** The jacket a cable wears: blue when it carries requests, grey when it carries nothing, green while pulled. */
export const jackets = { carried: blue, idle: '#9aa3ad', pulled: '#8fffc5', snapped: '#8fffc5' } as const;

// A fiber samples its path once, so each cable's fiber is kept while its path, jacket and crane stay the same.
const fibers = new Map<string, ReturnType<typeof fiber>>();

/** The launch dock's crane as a fiber needs it: the strand from a cable's plug up its jib and down the hanging lead. */
export interface CraneLead {
	readonly key: string;
	readonly strand: (plug: Point, pose: number, incoming: boolean) => LightSample[];
}

/** The fiber along `path`. With `crane`, light runs on from the path's first end (`first`) or its last up the crane. */
export function fiberFor(c: CanvasRenderingContext2D, sheets: SpriteSheets, path: Point[], jacket: string,
	crane?: { lead: CraneLead; first: boolean }) {
	if (path.length < 2) return;
	const key = jacket + (crane ? '|' + crane.lead.key + (crane.first ? '<' : '>') : '') + path.map(p => p.x + ',' + p.y).join(';');
	const have = fibers.get(key);
	if (have) return have;
	const images: Record<string, HTMLImageElement> = {};
	for (const url of ethernetArt) {
		const image = sheets.get(url);
		if (!image) return;
		images[url] = image;
	}
	if (fibers.size > 400) fibers.clear();
	const made = fiber(c, images, jacket, path, false, undefined, crane && { first: crane.first, strand: crane.lead.strand });
	fibers.set(key, made);
	return made;
}

/** Draws a fiber sprite along a screen path. Returns false until the sheets have loaded. */
export function paintCable(c: CanvasRenderingContext2D, sheets: SpriteSheets, path: Point[], jacket: string, alpha = 1) {
	const made = fiberFor(c, sheets, path, jacket);
	if (!made) return false;
	c.save();
	c.globalAlpha = alpha;
	made.install(c, jacket);
	c.restore();
	return true;
}

/** The cable a traffic leg crosses, and whether its light runs from the cable's `to` end back to its `from` end.
 * A leg names its machines in the request's direction; a reply crosses the cable backwards. */
export function legCable(cables: ReadonlyMap<string, Cable>, leg: { from: string; to: string; reply: boolean }) {
	const cable = cables.get(leg.from + '>' + leg.to) ?? cables.get(leg.to + '>' + leg.from);
	if (!cable) return;
	const leaves = leg.reply ? leg.to : leg.from;
	return { cable, backward: leaves !== cable.from.id };
}

/** The seat a hand-pulled cable takes at `b` when it is dropped or started at deck point `at`. A server platform is
 * seated where the player points, so the cable can enter beside the module that takes it; every other building
 * leaves it out and takes the seat facing the cable's other end. */
export function handSeat(b: Building, at: PlaneRecord): CableSeat | undefined {
	return b instanceof Platform ? edgeSeat(b, at) : undefined;
}
