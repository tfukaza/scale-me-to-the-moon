import { raisedCable } from '../../factory/floor-cable';
import type { Point } from '../../game/polyline';
import type { FiberRun } from '../fiber';

interface Crossing extends Point { rear: number; front: number }

type Route = readonly Point[] | FiberRun;
interface Span {
	id: number;
	left: number;
	right: number;
	slope: number;
	intercept: number;
}

/** Find overpasses at the actual mounts. Opposite edges of two six-way
 * runs can cross 30 art pixels away from the old centerline intersection.
 * Down-right clears up-right, independent of installation or flow order. */
export function crossingOrder(routes: readonly Route[], ids: readonly number[]) {
	const spans: Span[] = [];
	for (const [k, path] of routes.entries()) {
		const { mounts } = 'mounts' in path ? path : raisedCable(path);
		for (let i = 1; i < mounts.length; i++) {
			const a = mounts[i - 1], b = mounts[i];
			if (a.x === b.x || a.y === b.y) continue;
			const left = a.x < b.x ? a : b, right = left === a ? b : a;
			const slope = (right.y - left.y) / (right.x - left.x);
			spans.push({ id: ids[k], left: left.x, right: right.x, slope, intercept: left.y - slope * left.x });
		}
	}
	const result: Crossing[] = [];
	spans.sort((a, b) => a.left - b.left);
	for (const [i, a] of spans.entries()) {
		for (let j = i + 1; j < spans.length && spans[j].left < a.right; j++) {
			const b = spans[j];
			if (a.id === b.id || a.slope * b.slope > 0) continue;
			const x = (b.intercept - a.intercept) / (a.slope - b.slope);
			// A tap at an endpoint is a jack or an elbow, never an overpass.
			if (x <= b.left + 0.001 || x >= Math.min(a.right, b.right) - 0.001) continue;
			result.push({
				x: Math.round(x), y: Math.round(a.slope * x + a.intercept),
				front: a.slope > 0 ? a.id : b.id, rear: a.slope > 0 ? b.id : a.id,
			});
		}
	}
	return result;
}

type Pen = CanvasRenderingContext2D;
type Paint = (ctx: Pen, broken: boolean) => void;

// Read the actual opaque pixels, including the elbow, clamp and exposed ends,
// once at installation. A cut through the front jacket uncovers the one
// behind it. No readback, new canvases or path building during animation.
export function crossingDepth(
	routes: readonly Route[], ids: readonly number[], fixed: ReadonlyMap<number, Paint>,
	changeable: ReadonlyMap<number, Paint>, width: number, height: number,
) {
	const masks = new Map<number, { id: number; intact: Path2D; broken?: Path2D }[]>();
	let pen: Pen | undefined;
	const size = 36;
	const crossings = crossingOrder(routes, ids);
	const over = new Map<number, Crossing[]>();
	for (const crossing of crossings) {
		const group = over.get(crossing.front);
		if (group) group.push(crossing);
		else over.set(crossing.front, [crossing]);
	}

	function aperture({ x, y, front, rear }: Crossing, draw: Paint, broken: boolean) {
		// Around a tight return, a strand that passes underneath can be
		// on top a few pixels farther along. Protect the nearest overpass
		// at each pixel so overlapping masks never erase both jackets.
		const nearby = over.get(rear)?.filter(p => Math.abs(x - p.x) < size && Math.abs(y - p.y) < size);
		function protectedPixel(px: number, py: number) {
			if (!nearby?.length) return false;
			const here = (x - px) ** 2 + (y - py) ** 2;
			for (const p of nearby) {
				const there = (p.x - px) ** 2 + (p.y - py) ** 2;
				if (there < here || (there === here && rear < front)) return true;
			}
			return false;
		}
		if (!pen) {
			const plane = document.createElement('canvas');
			plane.width = plane.height = size;
			pen = plane.getContext('2d', { willReadFrequently: true })!;
			pen.imageSmoothingEnabled = false;
		}
		const left = x - size / 2, top = y - size / 2;
		pen.clearRect(0, 0, size, size);
		pen.save();
		pen.translate(-left, -top);
		draw(pen, broken);
		pen.restore();
		const pixels = pen.getImageData(0, 0, size, size).data;
		const path = new Path2D();
		path.rect(0, 0, width, height);
		for (let j = 0; j < size; j++) {
			let from = -1;
			for (let i = 0; i <= size; i++) {
				// Leave two pixels of deck around an overpass. A branch has
				// a metal collar instead. Keep the actual cut opening clear.
				const a = (size * j + i) * 4 + 3;
				const rim = !broken && Math.abs(i - size / 2) < 10 && Math.abs(j - size / 2) < 10 &&
					(pixels[a - size * 8] || pixels[a - size * 4] || pixels[a + size * 4] || pixels[a + size * 8]);
				const solid = i < size && (pixels[a] || rim) && !protectedPixel(left + i, top + j);
				if (solid && from < 0) from = i;
				if (!solid && from >= 0) {
					path.rect(left + from, top + j, i - from, 1);
					from = -1;
				}
			}
		}
		return path;
	}
	for (const crossing of crossings) {
		const { rear, front } = crossing;
		const dynamic = changeable.get(front);
		const paint = dynamic ?? fixed.get(front);
		if (!paint) continue;
		let covers = masks.get(rear);
		if (!covers) masks.set(rear, covers = []);
		covers.push({ id: front, intact: aperture(crossing, paint, false),
			broken: dynamic ? aperture(crossing, dynamic, true) : undefined });
	}
	// The static layer always runs below a switchable foreground jacket.
	// Keep the whole rear length there so the severed gap reveals it.
	function clip(c: Pen, key: number, disconnected?: (id: number) => boolean) {
		const covers = masks.get(key);
		if (!covers) return false;
		c.save();
		for (const cover of covers) {
			if (cover.broken && !disconnected) continue;
			c.clip(cover.broken && disconnected?.(cover.id) ? cover.broken : cover.intact, 'evenodd');
		}
		return true;
	}
	return { clip };
}
