import type { Point } from '$lib/game/polyline';

/** An axis-aligned floor footprint in board units. */
export interface Footprint {
	left: number;
	right: number;
	top: number;
	bottom: number;
}
export type Side = 'left' | 'right' | 'top' | 'bottom';

/** Cables leave this much floor between themselves and a footprint they pass. */
export const cableClearance = 16;

/** True when an axis-aligned segment enters the open interior of the footprint grown by `margin`. */
export function segmentCrosses(a: Point, b: Point, box: Footprint, margin = 0) {
	return Math.max(a.x, b.x) > box.left - margin && Math.min(a.x, b.x) < box.right + margin &&
		Math.max(a.y, b.y) > box.top - margin && Math.min(a.y, b.y) < box.bottom + margin;
}

export function pointInside(p: Point, box: Footprint, margin = 0) {
	return p.x > box.left - margin && p.x < box.right + margin && p.y > box.top - margin && p.y < box.bottom + margin;
}

// Directions are indexed right, bottom, left, top, so opposites differ by two.
const stepX = [1, 0, -1, 0], stepY = [0, 1, 0, -1];
const sideDirection: Record<Side, number> = { right: 0, bottom: 1, left: 2, top: 3 };

// Min-heap of search states, kept across calls so routing allocates nothing once warm.
let heapKeys = new Float64Array(1024), heapStates = new Int32Array(1024), heapSize = 0;
function push(key: number, state: number) {
	if (heapSize === heapKeys.length) {
		const keys = new Float64Array(heapSize * 2), states = new Int32Array(heapSize * 2);
		keys.set(heapKeys);
		states.set(heapStates);
		heapKeys = keys;
		heapStates = states;
	}
	let i = heapSize++;
	while (i > 0) {
		const parent = (i - 1) >> 1;
		if (heapKeys[parent] <= key) break;
		heapKeys[i] = heapKeys[parent];
		heapStates[i] = heapStates[parent];
		i = parent;
	}
	heapKeys[i] = key;
	heapStates[i] = state;
}
function pop() {
	const top = heapStates[0];
	const key = heapKeys[--heapSize], state = heapStates[heapSize];
	let i = 0;
	for (;;) {
		let child = 2 * i + 1;
		if (child >= heapSize) break;
		if (child + 1 < heapSize && heapKeys[child + 1] < heapKeys[child]) child++;
		if (heapKeys[child] >= key) break;
		heapKeys[i] = heapKeys[child];
		heapStates[i] = heapStates[child];
		i = child;
	}
	heapKeys[i] = key;
	heapStates[i] = state;
	return top;
}

function gridLines(from: number, to: number, origin: number, pitch: number, extras: readonly number[]) {
	const lines: number[] = [];
	for (let v = origin + Math.ceil((from - origin) / pitch) * pitch; v <= to; v += pitch) lines.push(v);
	for (const extra of extras) if (extra >= from && extra <= to) lines.push(extra);
	lines.sort((a, b) => a - b);
	let count = 0;
	for (let i = 0; i < lines.length; i++) if (!count || lines[i] - lines[count - 1] > 1e-6) lines[count++] = lines[i];
	lines.length = count;
	return lines;
}
// First index whose line lies beyond `value`.
function after(lines: readonly number[], value: number) {
	let low = 0, high = lines.length;
	while (low < high) {
		const mid = (low + high) >> 1;
		if (lines[mid] > value) high = mid;
		else low = mid + 1;
	}
	return low;
}

export interface RouteOptions {
	/** Search area. Cables never leave it. */
	bounds: Footprint;
	/** Grid anchor and spacing: cables run along half-tile lines measured from the deck corner. */
	originX: number;
	originY: number;
	pitch: number;
	/** Cost added per corner, in board units of extra cable it is worth. */
	bend?: number;
	/** Extra cost per unit of shared corridor. True uses the default penalty.
	 * A floor can price a crossing lower than running along an occupied strand. */
	congested?: (a: Point, b: Point) => boolean | number;
}

/**
 * Shortest orthogonal run between two exit points that stays `cableClearance` away from every
 * footprint. `from` and `to` sit just outside their own machines; the cable leaves `from` along
 * `fromSide` and enters `to` against `toSide`. Returns the corner points, or null when walled in.
 */
export function routeAround(
	from: Point, fromSide: Side, to: Point, toSide: Side,
	footprints: readonly Footprint[], options: RouteOptions,
): Point[] | null {
	const { bounds, pitch } = options;
	const bend = options.bend ?? 3 * pitch;
	const inBounds = (p: Point) => p.x >= bounds.left && p.x <= bounds.right && p.y >= bounds.top && p.y <= bounds.bottom;
	if (!inBounds(from) || !inBounds(to)) return null;
	// Most detours stay near the endpoints. Search there first, then the whole floor.
	for (const reach of [6 * pitch, Infinity]) {
		const area = {
			left: Math.max(bounds.left, Math.min(from.x, to.x) - reach), right: Math.min(bounds.right, Math.max(from.x, to.x) + reach),
			top: Math.max(bounds.top, Math.min(from.y, to.y) - reach), bottom: Math.min(bounds.bottom, Math.max(from.y, to.y) + reach),
		};
		const route = search(from, fromSide, to, toSide, footprints, area, options, bend);
		if (route) return route;
		if (area.left === bounds.left && area.right === bounds.right && area.top === bounds.top && area.bottom === bounds.bottom) break;
	}
	return null;
}

function search(
	from: Point, fromSide: Side, to: Point, toSide: Side,
	footprints: readonly Footprint[], area: Footprint, options: RouteOptions, bend: number,
) {
	const xs = gridLines(area.left, area.right, options.originX, options.pitch, [from.x, to.x]);
	const ys = gridLines(area.top, area.bottom, options.originY, options.pitch, [from.y, to.y]);
	const width = xs.length, height = ys.length;
	const blocked = new Uint8Array(width * height);
	for (const box of footprints) {
		const x0 = after(xs, box.left - cableClearance), x1 = after(xs, box.right + cableClearance - 1e-6);
		const y0 = after(ys, box.top - cableClearance), y1 = after(ys, box.bottom + cableClearance - 1e-6);
		for (let y = y0; y < y1; y++) blocked.fill(1, y * width + x0, y * width + x1);
	}
	const column = (x: number) => after(xs, x - 1e-6), row = (y: number) => after(ys, y - 1e-6);
	const start = row(from.y) * width + column(from.x), goal = row(to.y) * width + column(to.x);
	if (blocked[start] || blocked[goal]) return null;

	const best = new Float64Array(width * height * 4).fill(Infinity);
	const parent = new Int32Array(width * height * 4).fill(-1);
	const arrival = (sideDirection[toSide] + 2) % 4;
	const goalX = xs[goal % width], goalY = ys[(goal / width) | 0];
	const a = { x: 0, y: 0 }, b = { x: 0, y: 0 };
	heapSize = 0;
	const first = start * 4 + sideDirection[fromSide];
	best[first] = 0;
	push(Math.abs(from.x - goalX) + Math.abs(from.y - goalY), first);
	let reached = -1;
	const settled = new Uint8Array(width * height * 4);
	while (heapSize) {
		const state = pop();
		if (settled[state]) continue;
		settled[state] = 1;
		const node = state >> 2, heading = state & 3;
		const cost = best[state];
		if (node === goal) {
			reached = state;
			break;
		}
		const ix = node % width, iy = (node / width) | 0;
		a.x = xs[ix];
		a.y = ys[iy];
		for (let turn = 0; turn < 4; turn++) {
			// A cable never doubles back on itself.
			if (turn === ((heading + 2) & 3)) continue;
			const nx = ix + stepX[turn], ny = iy + stepY[turn];
			if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
			const next = ny * width + nx;
			if (blocked[next]) continue;
			b.x = xs[nx];
			b.y = ys[ny];
			const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
			let total = cost + length + (turn === heading ? 0 : bend);
			const congestion = options.congested?.(a, b);
			if (congestion) total += (congestion === true ? 8 : congestion) * length;
			// The last corner into the socket counts like any other.
			if (next === goal && turn !== arrival) total += bend;
			const key = next * 4 + turn;
			if (total >= best[key]) continue;
			best[key] = total;
			parent[key] = state;
			push(total + Math.abs(b.x - goalX) + Math.abs(b.y - goalY), key);
		}
	}
	if (reached < 0) return null;
	const points: Point[] = [];
	for (let state = reached, heading = -1; state >= 0; state = parent[state]) {
		const node = state >> 2;
		// Keep only the corners, plus both ends.
		if ((state & 3) !== heading || parent[state] < 0) points.push({ x: xs[node % width], y: ys[(node / width) | 0] });
		heading = state & 3;
	}
	points.reverse();
	return straighten(points);
}

function straighten(points: Point[]) {
	let count = 0;
	for (let i = 0; i < points.length; i++) {
		const p = points[i];
		if (count >= 2) {
			const a = points[count - 2], b = points[count - 1];
			if ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y)) count--;
		}
		if (!count || points[count - 1].x !== p.x || points[count - 1].y !== p.y) points[count++] = p;
	}
	points.length = count;
	return points;
}
