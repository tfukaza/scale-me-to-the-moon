import { cablePieces, focusedCableSheet, jacketSheet } from '../factory/ethernet-jack';
import type { Point } from '../game/polyline';

export const fiberColors = ['#5ce3bb', '#9bcaeb', '#bda89e'] as const;

function channels(color: string) {
	return [1, 3, 5].map(i => Number.parseInt(color.slice(i, i + 2), 16));
}

// Reuse the same registered mask, rubber, clamps and bends as the single
// cable. Include the baked blue glass in the dye, so a copper strand doesn't
// turn back to blue at its plug. Only the three permanent dyes are cached.
const dyed = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>();
function sleeveSheet(sheet: HTMLImageElement, color: string) {
	let dyes = dyed.get(sheet);
	if (!dyes) dyed.set(sheet, dyes = new Map());
	const cached = dyes.get(color);
	if (cached) return cached;
	const plane = document.createElement('canvas');
	const w = plane.width = sheet.naturalWidth;
	const h = plane.height = sheet.naturalHeight / 2;
	const ctx = plane.getContext('2d')!;
	ctx.drawImage(sheet, 0, 0);
	const image = ctx.getImageData(0, 0, w, h);
	const art = image.data;
	ctx.clearRect(0, 0, w, h);
	ctx.drawImage(sheet, 0, -h);
	const mask = ctx.getImageData(0, 0, w, h).data;
	const dye = channels(color);
	for (let p = 0; p < art.length; p += 4) {
		const coverage = art[p + 2] - art[p] > 42 ? 1 : mask[p] / 255;
		if (!coverage) continue;
		const intensity = (art[p] + art[p + 1] + art[p + 2]) / (3 * 158);
		for (let j = 0; j < 3; j++) art[p + j] += coverage * (intensity * dye[j] - art[p + j]);
	}
	ctx.putImageData(image, 0, 0);
	dyes.set(color, plane);
	return plane;
}

export function drawFiber(c: CanvasRenderingContext2D, sheet: HTMLImageElement, points: Point[], jacket: string, profile: 'fiber' | 'fabric' = 'fiber', focus?: 'ready' | 'cut') {
	// Scissors and construction previews recolor the installed pieces.
	const plane = focus ? focusedCableSheet(sheet, focus === 'cut')
		: profile === 'fabric' ? sheet : fiberColors.some(color => color === jacket)
		? sleeveSheet(sheet, jacket) : jacketSheet(sheet, jacket);
	cablePieces(points, (sx, sy, w, h, x, y) => c.drawImage(plane, sx, sy, w, h, x, y, w, h), profile);
}
