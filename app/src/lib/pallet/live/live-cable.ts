// The fiber between two buildings on the live floor, and the loose lead while a cable is pulled. Both use the
// workshop's jacket sheet and jack plugs. A cable leaves each building from the wall that faces the other end, at the
// point closest to it, and runs along the deck's tile axes. Packets and pointer tests follow the same path.
import type { Building } from '../../game/placeables/entities';
import type { PlaneRecord } from '../../game/placeables/defs';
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

/** The wall of `a` facing `b`, and where along it the jack sits. */
function jack(a: Box, b: Box) {
	const gapU = Math.abs(b.u - a.u) - a.hu - b.hu, gapV = Math.abs(b.v - a.v) - a.hv - b.hv;
	const alongU = gapU >= gapV;
	// Aim at the middle of the stretch both walls share, or the corner nearest the other end.
	const [ca, cb, ra, rb] = alongU ? [a.v, b.v, a.hv, b.hv] : [a.u, b.u, a.hu, b.hu];
	const lo = Math.max(ca - ra, cb - rb), hi = Math.min(ca + ra, cb + rb);
	const inset = Math.max(0, ra - step);
	const t = ca + Math.max(-inset, Math.min(inset, snap((lo <= hi ? (lo + hi) / 2 : cb > ca ? ca + ra : ca - ra) - ca)));
	const sign = Math.sign(alongU ? b.u - a.u : b.v - a.v) || 1;
	const wall = alongU ? { u: a.u + sign * a.hu, v: t } : { u: t, v: a.v + sign * a.hv };
	const lead = alongU ? { u: wall.u + sign * stub, v: t } : { u: t, v: wall.v + sign * stub };
	return { wall, lead, alongU };
}

/** Deck points from one building to another building or to a free deck point. */
function route(from: Building, to: Building | PlaneRecord) {
	const a = box(from);
	const end = 'footprint' in to ? box(to) : { u: to.u, v: to.v, hu: 0, hv: 0 };
	const out = jack(a, end);
	const pts = [out.wall, out.lead];
	if ('footprint' in to) {
		const back = jack(end, a);
		const p = out.lead, q = back.lead;
		if (out.alongU === back.alongU) {
			// Facing walls: cross over halfway.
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
export function cablePath(from: Building, to: Building | PlaneRecord): Point[] {
	const path: Point[] = [];
	for (const d of route(from, to)) {
		const p = liveCamera.project({ u: d.u, v: d.v, z: 0 });
		const a = path.at(-2), b = path.at(-1);
		if (b && Math.abs(b.x - p.x) < 0.5 && Math.abs(b.y - p.y) < 0.5) continue;
		if (a && b && Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) < 0.5) path.pop();
		path.push(p);
	}
	return path;
}

/** The point `t` of the way along a path, by length. */
export function along(path: readonly Point[], t: number): Point {
	let total = 0;
	for (let i = 1; i < path.length; i++) total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
	let left = Math.max(0, Math.min(1, t)) * total;
	for (let i = 1; i < path.length; i++) {
		const a = path[i - 1], b = path[i], d = Math.hypot(b.x - a.x, b.y - a.y);
		if (left <= d && d > 0) return { x: a.x + (b.x - a.x) * left / d, y: a.y + (b.y - a.y) * left / d };
		left -= d;
	}
	return path[path.length - 1];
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

/** Draws a fiber sprite along a screen path. Returns false until the sheets have loaded. */
export function paintCable(c: CanvasRenderingContext2D, sheets: SpriteSheets, path: Point[], jacket: string, alpha = 1) {
	if (path.length < 2) return false;
	const images: Record<string, HTMLImageElement> = {};
	for (const url of ethernetArt) {
		const image = sheets.get(url);
		if (!image) return false;
		images[url] = image;
	}
	c.save();
	c.globalAlpha = alpha;
	fiber(c, images, jacket, path).install(c, jacket);
	c.restore();
	return true;
}
