/** How far one storey of a stacked host rises, in pixels. */
export const tierRise = 88;
import { halfTile } from '$lib/floor/camera/workshop-camera';

// Same registration as the two halves of the supporting frame.
const size = 256,
	left = 128,
	top = 197;

/** Both deck styles bolt onto the same steel rails. Draw the two sides
 * around the working tool so a moving load can pass through the frame. */
export function tierSupport(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement,
	x: number, y: number, offline: boolean, near: boolean, span?: { width: number; height: number },
) {
	const sx = offline ? size : 0, sy = (Number(!!span) * 2 + Number(near)) * size;
	// Modular decks are anchored on the working surface. The tall local
	// rack registers 25 pixels below its working surface.
	const mountY = y - top + (span ? 25 : 0);
	if (!span || span.width === 4 && span.height === 4) {
		c.drawImage(sheet, sx, sy, size, size, x - left, mountY, size, size);
		return;
	}
	const half = size / 2;
	const spread = (span.width + span.height - 8) * 12;
	const lean = (span.width - span.height) * 7;
	c.drawImage(sheet, sx, sy, half, size, x - left - spread, mountY - lean, half, size);
	c.drawImage(sheet, sx + half, sy, half, size, x - left + half + spread, mountY + lean, half, size);
}

// The shadow follows the two slopes, chamfers and lip of the actual deck.
// Keep some fill light at the ceiling and let the exposed sill catch light.
function shadeAlpha(distance: number, rise = tierRise) {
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
