import { socketRise } from '../../factory/floor-cable';
import type { Point } from '../../game/polyline';
import { halfTile } from './workshop-camera';

interface Crossing extends Point { rear: number; front: number }

/** Equal-height looms use a fixed overpass convention on the deck. At a
 * crossing the down-right run clears the up-right run. The same pair of
 * cables can trade places after a bend. A shared run isn't an overpass. */
export function crossingOrder(routes: Point[][], ids: readonly number[]) {
	const rising = new Map<string, number[]>();
	const result: Crossing[] = [];
	for (const down of [false, true]) {
		for (const [k, path] of routes.entries()) {
			for (let i = 1; i < path.length; i++) {
				const a = path[i - 1], b = path[i];
				const step = Math.sign(b.x - a.x) * halfTile.x;
				const rise = (down ? 1 : -1) * Math.sign(step) * halfTile.y;
				if (!step || (b.y - a.y) * step !== (b.x - a.x) * rise) continue;
				const length = (b.x - a.x) / step;
				for (let n = 1; n < length; n++) {
					const x = a.x + step * n, y = a.y + rise * n;
					const key = x + ',' + y;
					const peers = rising.get(key);
					if (!down) {
						if (peers) peers.push(ids[k]);
						else rising.set(key, [ids[k]]);
					} else if (peers) {
						for (const rear of peers) if (rear !== ids[k])
							result.push({ x, y: y - socketRise, rear, front: ids[k] });
					}
				}
			}
		}
	}
	return result;
}

type Pen = CanvasRenderingContext2D;
type Paint = (ctx: Pen, broken: boolean) => void;

// Read the actual opaque pixels, including the dip, clamp and exposed ends,
// once at installation. A cut through the front jacket uncovers the one
// behind it. No readback, new canvases or path building during animation.
export function crossingDepth(
	routes: Point[][], ids: readonly number[], fixed: ReadonlyMap<number, Paint>,
	changeable: ReadonlyMap<number, Paint>, width: number, height: number,
) {
	const masks = new Map<number, { id: number; intact: Path2D; broken?: Path2D }[]>();
	let pen: Pen | undefined;
	const size = 36;
	function aperture(x: number, y: number, draw: Paint, broken: boolean) {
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
				const solid = i < size && pixels[(size * j + i) * 4 + 3] > 0;
				if (solid && from < 0) from = i;
				if (!solid && from >= 0) {
					path.rect(left + from, top + j, i - from, 1);
					from = -1;
				}
			}
		}
		return path;
	}
	for (const { rear, front, x, y } of crossingOrder(routes, ids)) {
		const dynamic = changeable.get(front);
		const paint = dynamic ?? fixed.get(front);
		if (!paint) continue;
		let covers = masks.get(rear);
		if (!covers) masks.set(rear, covers = []);
		covers.push({ id: front, intact: aperture(x, y, paint, false),
			broken: dynamic ? aperture(x, y, dynamic, true) : undefined });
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
