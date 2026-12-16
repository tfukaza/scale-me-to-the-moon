import type { Point } from '$lib/game/polyline';
import fitting from './ethernet-loom.json';

export const cableSheet = fitting.sheet;
export const ethernetArt = [...Object.values(fitting.urls).flat(), cableSheet];
export const jackOrigin = fitting.origin;
export type JackFacing = keyof typeof fitting.urls;
export const jackFacing = { right: 'right', bottom: 'bottom', left: 'left', top: 'top' } as const;

export function jackSprite(facing: JackFacing, selected: boolean): string {
	return fitting.urls[facing][Number(selected)];
}

export function cableJackFacing(points: readonly Point[], end: boolean): JackFacing {
	const anchor = points[end ? points.length - 1 : 0];
	for (let i = 1; i < points.length; i++) {
		const next = points[end ? points.length - 1 - i : i];
		const dx = next.x - anchor.x;
		const dy = next.y - anchor.y;
		if (!dx && !dy) continue;
		if (!dx) return dy > 0 ? jackFacing.bottom : jackFacing.top;
		if (!dy) return dx > 0 ? jackFacing.right : jackFacing.left;
		if (dy < 0) return dx > 0 ? jackFacing.top : jackFacing.left;
		return dx < 0 ? jackFacing.bottom : jackFacing.right;
	}
	return jackFacing.right;
}

// Two registered planes, art above and coverage of the enamel below.
// Recolour that one material once per jacket. The filament, clamps and
// rubber keep their own lighting at every status and on every route.
const sheets = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>();

export function jacketSheet(sheet: HTMLImageElement, jacket: string): HTMLCanvasElement {
	let tints = sheets.get(sheet);
	if (!tints) {
		tints = new Map();
		sheets.set(sheet, tints);
	}
	const hit = tints.get(jacket);
	if (hit) return hit;
	const canvas = document.createElement('canvas');
	const w = canvas.width = sheet.naturalWidth;
	const h = canvas.height = sheet.naturalHeight / 2;
	const ctx = canvas.getContext('2d')!;
	ctx.drawImage(sheet, 0, 0);
	const art = ctx.getImageData(0, 0, w, h);
	ctx.clearRect(0, 0, w, h);
	ctx.drawImage(sheet, 0, -h);
	const mask = ctx.getImageData(0, 0, w, h).data;
	const tint = [1, 3, 5].map(i => Number.parseInt(jacket.slice(i, i + 2), 16) / 158);
	for (let i = 0; i < mask.length; i += 4) {
		if (!mask[i]) continue;
		for (let c = 0; c < 3; c++)
			art.data[i + c] *= 1 + (tint[c] - 1) * mask[i] / 255;
	}
	ctx.putImageData(art, 0, 0);
	// Five route colours, two warnings. Bound custom colours too.
	if (tints.size >= 12) tints.clear();
	tints.set(jacket, canvas);
	return canvas;
}

interface Sleeve {
	x: number;
	y: number;
	w: number;
	h: number;
	ox: number;
	oy: number;
	dip: number;
}
const pieces: Readonly<Record<string, Sleeve>> = fitting.pieces;
const slope = 14 / 24;

type Stamp = (sx: number, sy: number, w: number, h: number, x: number, y: number, direction?: number, vertical?: boolean) => void;

function turn(a: Point, b: Point, c: Point) {
	const x = a.x - b.x, z = c.x - b.x;
	if (!x && b.y === c.y && Math.min(Math.abs(a.y - b.y), Math.abs(z)) >= 16) return 8;
	if (!z && b.y === a.y && Math.min(Math.abs(c.y - b.y), Math.abs(x)) >= 16) return 8;
	if (x * (a.y - b.y) * z * (c.y - b.y) >= 0) return 0;
	// Each of two adjacent bends can consume at most half the run.
	const extent = Math.min(Math.abs(x), Math.abs(z));
	return extent >= 24 ? 12 : extent >= 12 ? 6 : extent >= 6 ? 3 : 0;
}

// Short offcuts have a flat tangent. Longer runs hang in balanced spans
// from one to four tiles, with the extra tile always on the screen left.
// Reversing a connection therefore leaves its hardware in the same place.
function isometricRun(a: Point, b: Point, start: number, end: number, stamp?: Stamp, trace?: Point[], supported = false) {
	const sign = Math.sign(b.x - a.x);
	const down = (b.y - a.y) * sign > 0;
	const fall = down ? slope : -slope;
	const key = down ? 'se' : 'ne';
	const x0 = Math.round(a.x) + sign * start;
	const x1 = Math.round(b.x) - sign * end;
	const length = Math.abs(x1 - x0);
	// A bank of supported conduits uses the full-size straight jacket.
	// Independently sagging cables of different lengths would braid together.
	if (supported) {
		if (!stamp) return;
		const tile = pieces[key];
		const left = Math.min(x0, x1), right = Math.max(x0, x1);
		for (let x = left; x < right; x += tile.w) {
			const w = Math.min(tile.w, right - x);
			const cx = x + Math.floor(w / 2);
			const cy = a.y + (b.y - a.y) * (cx - a.x) / (b.x - a.x);
			stamp(tile.x + tile.ox - (cx - x), tile.y, w, tile.h, x, Math.round(cy) - tile.oy, sign);
		}
		return;
	}
	const spare = length % 24;
	const units = Math.floor(length / 24);
	const spans = Math.ceil(units / 4);
	const lead = sign > 0 ? Math.floor(spare / 2) : Math.ceil(spare / 2);
	let x = x0;
	for (let i = -1; i <= spans; i++) {
		const order = sign > 0 ? i : spans - 1 - i;
		const hanging = i >= 0 && i < spans;
		const w = hanging ? 24 * (Math.floor(units / spans) + Number(order < units % spans))
			: i < 0 ? lead : spare - lead;
		if (!w) continue;
		const tile = pieces[hanging ? key + w : key];
		const left = sign > 0 ? x : x - w;
		const cx = left + Math.floor(w / 2);
		// Both mounting points are snapped before layout. Interpolate their
		// small rounding error instead of accumulating it from either end.
		const cy = a.y + (b.y - a.y) * (cx - a.x) / (b.x - a.x);
		// At a jog shorter than a hose diameter the two cuts butt together
		// instead of taking an elbow. Include their shared end column.
		const width = !hanging && left + w === Math.max(x0, x1) ? w + 1 : w;
		stamp?.(tile.x + tile.ox - (cx - left), tile.y, width, tile.h, left, Math.round(cy) - tile.oy, sign);
		if (trace && hanging) {
			for (let j = 1; j < 8; j++) {
				const px = x + sign * w * j / 8;
				const slack = tile.dip * (1 - Math.cos(Math.PI * j / 4)) / 2;
				trace.push({ x: px, y: cy + (px - cx) * fall + slack });
			}
		}
		x += sign * w;
		if (trace && x !== x1) trace.push({ x, y: cy + (x - cx) * fall });
	}
}

// ScalingFloor uses a flat schematic with horizontal and vertical rails.
function diagramRun(a: Point, b: Point, start: number, end: number, stamp: Stamp) {
	const vertical = a.x === b.x;
	const tile = vertical ? pieces.v : pieces.h;
	const first = Math.round(vertical ? a.y : a.x);
	const last = Math.round(vertical ? b.y : b.x);
	const near = first < last ? first + start : last + end;
	const far = first < last ? last - end : first - start;
	const sign = Math.sign(last - first);
	for (let offset = 0; offset < far - near; offset += 64) {
		const span = Math.min(64, far - near - offset);
		const i = sign > 0 ? near + offset : far - offset - span;
		if (vertical) stamp(tile.x, tile.y, tile.w, span, Math.round(a.x) - tile.ox, i, sign, true);
		else stamp(tile.x, tile.y, span, tile.h, i, Math.round(a.y) - tile.oy, sign);
	}
}

// On parallel leads less than half a tile apart a single S-shaped length
// makes the entire transfer. Its origin is the first corner when read
// left to right, regardless of which plug is sending.
function jog(a: Point, b: Point, c: Point, stamp?: Stamp, trace?: Point[]) {
	const sign = Math.sign(b.x - a.x);
	const down = sign * (b.y - a.y) > 0;
	const fall = down ? slope : -slope;
	const offset = sign * (Math.round(c.x) - Math.round(b.x));
	const tile = pieces[(down ? 'se:' : 'ne:') + offset];
	const cx = Math.round(sign > 0 ? b.x : c.x);
	const cy = Math.round((b.y + c.y + offset * fall) / 2);
	stamp?.(tile.x, tile.y, tile.w, tile.h, cx - tile.ox, cy - tile.oy);
	if (trace) for (let j = 0; j <= 8; j++) {
		const t = sign > 0 ? j / 8 : 1 - j / 8;
		const u = 24 * t - 12, v = offset * t * t * (3 - 2 * t);
		const slack = tile.dip * Math.sin(Math.PI * t) ** 2;
		trace.push({ x: cx + u + v, y: cy + (u - v) * fall + slack });
	}
}

function fitsJog(a: Point, b: Point, c: Point, d: Point, start: number, next?: Point) {
	const offset = Math.abs(Math.round(c.x) - Math.round(b.x));
	return offset > 0 && offset <= 12 &&
		(b.x - a.x) * (d.x - c.x) > 0 && (b.y - a.y) * (d.y - c.y) > 0 &&
		(b.x - a.x) * (b.y - a.y) * (c.x - b.x) * (c.y - b.y) < 0 &&
		Math.abs(b.x - a.x) >= start + 12 && Math.abs(d.x - c.x) >= 12 + (next ? turn(c, d, next) : 0);
}

// Ascending, descending and all four elbows are separate bakes. The
// same layout supplies both the sprite rectangles and the pulse path.
function layout(points: readonly Point[], stamp?: Stamp, trace?: Point[], supported = false) {
	if (!points.length) return;
	trace?.push(points[0]);
	let start = 0;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1], b = points[i], c = points[i + 1];
		if (a.x === b.x && a.y === b.y) continue;
		const flat = a.x === b.x || a.y === b.y;
		if (!flat && points[i + 2] && fitsJog(a, b, c, points[i + 2], start, points[i + 3])) {
			isometricRun(a, b, start, 12, stamp, trace, supported);
			jog(a, b, c, stamp, trace);
			start = 12;
			i++;
			continue;
		}
		const end = c ? turn(a, b, c) : 0;
		if (flat) {
			if (stamp) diagramRun(a, b, start, end, stamp);
		} else isometricRun(a, b, start, end, stamp, trace, supported);
		if (end) {
			// Identify the two axes of the elbow. Its 3D centreline is a
			// quarter-circle between the tangents, projected once below.
			const ax = Math.sign(a.x - b.x), ay = Math.sign(a.y - b.y);
			const bx = Math.sign(c.x - b.x), by = Math.sign(c.y - b.y);
			const xSign = flat ? ax || bx : ax === ay ? ax : bx;
			const zSign = flat ? ay || by : ax === ay ? by : ay;
			const tile = pieces[xSign + ',' + zSign + ',' + end];
			stamp?.(tile.x, tile.y, tile.w, tile.h, Math.round(b.x) - tile.ox, Math.round(b.y) - tile.oy);
			if (trace) {
				for (let j = 0; j <= 4; j++) {
					const angle = Math.PI * j / 8;
					const u = end * (1 - Math.sin(angle));
					const v = end * (1 - Math.cos(angle));
					trace.push({ x: b.x + ax * u + bx * v, y: b.y + (ay * u + by * v) * (flat ? 1 : slope) });
				}
			}
		} else trace?.push(b);
		start = end;
	}
}

export function cableCurve(points: readonly Point[], supported = false): Point[] {
	const trace: Point[] = [];
	layout(points, undefined, trace, supported);
	return trace;
}

export function cablePieces(points: readonly Point[], emit: (sx: number, sy: number, w: number, h: number, x: number, y: number) => void, supported = false): void {
	layout(points, (sx, sy, w, h, x, y) => emit(sx, sy, w, h, x, y), undefined, supported);
}

export function drawCable(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, points: readonly Point[], jacket: string): void {
	const loom = jacketSheet(sheet, jacket);
	cablePieces(points, (sx, sy, w, h, x, y) => ctx.drawImage(loom, sx, sy, w, h, x, y, w, h));
}

// Split long sleeves in travel order. Keep the baked profile of each span
// (including its sag), and install bends and S-joints in one piece.
export function cableSections(points: readonly Point[]) {
	const sections: { sx: number; sy: number; w: number; h: number; x: number; y: number }[] = [];
	layout(points, (sx, sy, w, h, x, y, sign, vertical) => {
		if (!sign) {
			sections.push({ sx, sy, w, h, x, y });
			return;
		}
		const length = vertical ? h : w;
		const count = Math.max(2, Math.ceil(length / 12));
		for (let i = 0; i < count; i++) {
			const j = sign > 0 ? i : count - i - 1;
			const from = Math.round(length * j / count);
			const size = Math.round(length * (j + 1) / count) - from;
			if (!size) continue;
			if (vertical) sections.push({ sx, sy: sy + from, w, h: size, x, y: y + from });
			else sections.push({ sx: sx + from, sy, w: size, h, x: x + from, y });
		}
	});
	return sections;
}
