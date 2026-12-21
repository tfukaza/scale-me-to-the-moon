// The fiber between two buildings on the live floor, and the loose lead while a cable is pulled. Both use the
// workshop's jacket sheet and jack plugs. On a server platform a cable plugs into the wall of the Ethernet module or
// Query it names; at any other building, into the seat on the wall facing its other end. It runs along the deck's tile axes. Packets are light in the same fiber; a cable on the launch dock runs on up the crane's lead.
import { Platform, type Building, type Cable } from '../../game/placeables/entities';
import type { PlaneRecord } from '../../game/placeables/defs';
import type { Trace } from '../../game/resources/module-grid';
import type { LightSample } from './cable-pulse';
import { moduleSeat, portOf, type CableSeat } from '../../game/placeables/ports';
import type { Point } from '../../game/polyline';
import { fiber, fiberColors } from './fiber';
import { ethernetArt } from './ethernet-jack';
import { liveCamera, type SpriteSheets } from '../paint';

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

/** The jack at a seat: the wall point at the middle of its cell (or the tip of the connector housing reaching past
 * it) and the stub out from it. */
function seatJack(b: Building, seat: CableSeat) {
	const a = box(b), { cols, rows } = edgeCells(b);
	const alongU = seat.side[0] === 'u', sign = seat.side[1] === '+' ? 1 : -1, reach = seat.reach ?? 0;
	const count = alongU ? rows : cols, half = alongU ? a.hv : a.hu;
	const t = (alongU ? a.v : a.u) - half + (Math.min(seat.cell, count - 1) + 0.5) * 2 * half / count;
	const wall = alongU ? { u: a.u + sign * (a.hu + reach), v: t } : { u: t, v: a.v + sign * (a.hv + reach) };
	const lead = alongU ? { u: wall.u + sign * stub, v: t } : { u: t, v: wall.v + sign * stub };
	return { wall, lead, alongU };
}

/** Where a fiber plugs in at each end, for drawing: the seat of the module it plugs into on a server platform. */
export interface CableSeats { readonly from?: CableSeat; readonly to?: CableSeat }

/** The seats of a laid cable: at a platform end, the wall of the Ethernet module or Query it plugs into. */
export function cableSeats(cable: Pick<Cable, 'from' | 'to' | 'ports'>): CableSeats {
	const from = portOf(cable, cable.from), to = portOf(cable, cable.to);
	return { from: from && moduleSeat(from), to: to && moduleSeat(to) };
}

type Deck = { u: number; v: number };
/** True when the straight run from `a` to `b` (along one tile axis) passes over the inside of box `x`. */
function crosses(a: Deck, b: Deck, x: Box) {
	const inset = 0.01;
	const lo = (p: number, q: number) => Math.min(p, q), hi = (p: number, q: number) => Math.max(p, q);
	return hi(a.u, b.u) > x.u - x.hu + inset && lo(a.u, b.u) < x.u + x.hu - inset
		&& hi(a.v, b.v) > x.v - x.hv + inset && lo(a.v, b.v) < x.v + x.hv - inset;
}
const clear = (run: readonly Deck[], boxes: readonly Box[]) => run.every((p, i) => !i || boxes.every(x => !crosses(run[i - 1], p, x)));
const length = (run: readonly Deck[]) => run.reduce((sum, p, i) => sum + (i ? Math.abs(p.u - run[i - 1].u) + Math.abs(p.v - run[i - 1].v) : 0), 0);

/**
 * The run between two stubs `p` and `q`: the plain bend (one corner, or two when the walls are parallel) when it
 * keeps off both buildings, or else the shortest run with two corners that goes around them, along a lane a stub
 * out from a building's wall. A cable plugged into the far wall of a building goes around it, never under it.
 */
function between(p: Deck, q: Deck, pAlongU: boolean, qAlongU: boolean, boxes: readonly Box[]): Deck[] {
	let plain: Deck[];
	if (pAlongU === qAlongU) {
		const mid = pAlongU ? snap((p.u + q.u) / 2) : snap((p.v + q.v) / 2);
		plain = [p, pAlongU ? { u: mid, v: p.v } : { u: p.u, v: mid }, pAlongU ? { u: mid, v: q.v } : { u: q.u, v: mid }, q];
	} else plain = [p, pAlongU ? { u: q.u, v: p.v } : { u: p.u, v: q.v }, q];
	if (clear(plain, boxes)) return plain;
	const us = [p.u, q.u], vs = [p.v, q.v];
	for (const x of boxes) us.push(x.u - x.hu - stub, x.u + x.hu + stub), vs.push(x.v - x.hv - stub, x.v + x.hv + stub);
	let best: Deck[] | undefined;
	const consider = (run: Deck[]) => { if (clear(run, boxes) && (!best || length(run) < length(best))) best = run; };
	for (const u of us) consider([p, { u, v: p.v }, { u, v: q.v }, q]);
	for (const v of vs) consider([p, { u: p.u, v }, { u: q.u, v }, q]);
	return best ?? plain;
}

/** Deck points from one building to another building or to a free deck point. An end without a seat of its own
 * takes the seat facing the other end (that end's seat when it has one). */
function route(from: Building, to: Building | PlaneRecord, seats: CableSeats = {}) {
	const end = 'footprint' in to ? box(to) : point(to);
	const far = 'footprint' in to && seats.to ? seatJack(to, seats.to) : undefined;
	const out = seatJack(from, seats.from ?? edgeSeat(from, far ? far.lead : end));
	const pts: Deck[] = [out.wall];
	if ('footprint' in to) {
		const back = far ?? seatJack(to, edgeSeat(to, out.lead));
		pts.push(...between(out.lead, back.lead, out.alongU, back.alongU, [box(from), end]), back.wall);
	} else {
		const p = out.lead;
		pts.push(p, out.alongU ? { u: end.u, v: p.v } : { u: p.u, v: end.v }, { u: end.u, v: end.v });
	}
	return pts;
}

/** Screen points of the cable, without repeated or collinear points. */
export function cablePath(from: Building, to: Building | PlaneRecord, seats?: CableSeats): Point[] {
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

/**
 * The cable a traffic leg crosses, and whether its light runs from the cable's `to` end back to its `from` end.
 * A leg names its machines in the request's direction; a reply crosses the cable backwards. Two buildings can be
 * joined by several cables, one for each Query of a platform that reaches the other: `caller` names the module the
 * leg's request left by, and the leg lights that module's cable.
 */
export function legCable<L extends { from: string; to: string; reply: boolean }>(cables: ReadonlyMap<string, readonly Cable[]>, leg: L, caller?: (leg: L) => string | undefined) {
	const between = cables.get(leg.from + '>' + leg.to) ?? cables.get(leg.to + '>' + leg.from);
	if (!between?.length) return;
	const port = between.length > 1 ? caller?.(leg) : undefined;
	const cable = port === undefined ? between[0] : between.find(c => c.ports?.from === port) ?? between[0];
	const leaves = leg.reply ? leg.to : leg.from;
	return { cable, backward: leaves !== cable.from.id };
}

/**
 * The Query of `platform` a leg's request left by, read from the platform's recorded walks: the last Query that
 * request's tray had reached when the leg set off. Its reply comes back to the same Query.
 */
export function callerOf(platform: Platform, traces: readonly Trace[], leg: { id: number; t0: number }) {
	const cols = platform.grid.cols;
	let caller: string | undefined, latest = -Infinity;
	for (const trace of traces) {
		if ((trace.packet ?? trace.id) !== leg.id) continue;
		for (const step of trace.steps) {
			if (step.arrive > leg.t0 || step.arrive <= latest) continue;
			const query = platform.modules.find(m => m.type === 'query' && !m.cell.storey && m.cell.row * cols + m.cell.col === step.index);
			if (query) { latest = step.arrive; caller = query.id; }
		}
	}
	return caller;
}
