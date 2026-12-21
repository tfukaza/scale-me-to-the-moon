import { halfTile } from '$lib/floor/camera/workshop-camera';
import type { RiserLights } from './riser-light';
import type { Grid } from '../../game/resources/module-grid';
import { housingOf, type gridLayout } from './grid-floor';

// Each bay repeats the four corner trusses and one riser per outward-facing housing.
// Register both to the lower deck's cells, including on non-square platforms.
interface Fitting { readonly index: number; readonly x: number; readonly y: number; readonly column: number; readonly row: number }
export function tierSupports(layout: ReturnType<typeof gridLayout>, grid: Grid) {
	const { width, centers, order } = layout;
	const rear: Fitting[] = [], trusses: Fitting[] = [], risers: Fitting[] = [];
	const fitting = (index: number, column: number, row: number) =>
		({ index, x: centers[index].x, y: centers[index].y, column, row });
	for (const index of order) {
		const housing = housingOf(grid, width, index);
		if (housing) (housing.outward < 2 ? risers : rear).push(fitting(index, housing.outward, 1));
	}
	rear.push(fitting(0, 0, 0));
	trusses.push(fitting(width - 1, 1, 0), fitting(grid.length - width, 2, 0), fitting(grid.length - 1, 3, 0));
	return { rear, trusses, risers };
}

export function paintSupports(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, parts: readonly Fitting[], x: number, y: number,
	lights?: RiserLights, bay = 0, still = false) {
	for (const p of parts) {
		ctx.drawImage(sheet, p.column * 80, p.row * 80, 80, 80, x + p.x - 40, y + p.y - 52, 80, 80);
		if (p.row === 1) lights?.paint(ctx, p.index, p.column, bay, x + p.x, y + p.y, still);
	}
}

// The shadow follows the two slopes, chamfers and lip of the actual deck.
// Keep some fill light at the ceiling and let the exposed sill catch light.
function shadeAlpha(distance: number, rise: number) {
	const t = Math.min(1, Math.max(0, distance / rise));
	return Math.round(94 - 81 * t * t * (3 - 2 * t));
}

/** Register the upper sill's shadow to the same orthographic diamond as
 * the sockets below. The caller masks it to the lower floor's sprites. */
export function deckTierShadow(w: number, h: number, center: { x: number; y: number }, width: number, depth: number, rise: number) {
	const mask = document.createElement('canvas');
	mask.width = w;
	mask.height = h;
	const pen = mask.getContext('2d')!;
	const shadow = pen.createImageData(w, h);
	const frontX = center.x + (width - depth) * halfTile.x;
	const frontY = center.y + (width + depth) * halfTile.y;
	const slope = halfTile.y / halfTile.x;
	for (let x = 0; x < w; x++) {
		if (Math.abs(x - center.x) >= (width + depth) * halfTile.x) continue;
		const sill = frontY - Math.abs(x - frontX) * slope - rise + 8;
		for (let y = 0; y < h; y++) {
			const pixel = (y * w + x) * 4;
			shadow.data[pixel] = 5;
			shadow.data[pixel + 1] = 13;
			shadow.data[pixel + 2] = 23;
			shadow.data[pixel + 3] = shadeAlpha(y - sill, rise);
		}
	}
	pen.putImageData(shadow, 0, 0);
	return mask;
}
