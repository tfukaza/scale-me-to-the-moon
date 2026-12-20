/** How far one storey of a stacked host rises, in pixels. */
export const tierRise = 88;
import { halfTile } from '$lib/render/workshop-camera';

// Same registration as the two halves of the supporting frame.
const size = 256,
	left = 128,
	top = 197;
const shades = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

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
export function roofTierShadow(w: number, h: number, center: { x: number; y: number }, width: number, depth: number, rise: number) {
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

function ceilingShadow(plate: HTMLImageElement, rise: number, deck?: readonly number[]) {
	const cached = shades.get(plate);
	if (cached) return cached;
	const mask = document.createElement('canvas');
	mask.width = mask.height = size;
	const pen = mask.getContext('2d')!;
	pen.imageSmoothingEnabled = false;
	if (deck) {
		const [sx, sy, w, h, dx, dy] = deck;
		pen.drawImage(plate, sx, sy, w, h, left + dx, top + dy - rise - 16, w, h);
	} else pen.drawImage(plate, 0, 1088, 256, 160, 0, top - 101 - rise, 256, 160);
	const frame = pen.getImageData(0, 0, size, size);
	const pixels = frame.data;
	for (let u = 0; u < size; u++) {
		let rim = size - 1;
		while (rim >= 0 && pixels[4 * (rim * size + u) + 3] < 128) rim--;
		for (let v = 0; v < size; v++) {
			const i = 4 * (v * size + u);
			pixels[i] = 5;
			pixels[i + 1] = 13;
			pixels[i + 2] = 23;
			pixels[i + 3] = rim < 0 ? 0 : shadeAlpha(v - rim, rise);
		}
	}
	pen.putImageData(frame, 0, 0);
	shades.set(plate, mask);
	return mask;
}

// Isolate just the lower storey. Source-atop keeps the open air, cables
// behind the frame and adjacent equipment untouched. Reuse on every tick.
export function shadedTier(plate: HTMLImageElement, x: number, y: number, rise = tierRise, deck?: readonly number[]) {
	const mask = ceilingShadow(plate, rise, deck);
	const layer = document.createElement('canvas');
	layer.width = layer.height = size;
	const pen = layer.getContext('2d')!;
	pen.imageSmoothingEnabled = false;
	const dx = x - left,
		dy = y - top;
	pen.translate(-dx, -dy);
	return {
		begin() {
			pen.clearRect(dx, dy, size, size);
			return pen;
		},
		paint(target: CanvasRenderingContext2D, lift = 0) {
			pen.globalCompositeOperation = 'source-atop';
			pen.drawImage(mask, dx, dy);
			pen.globalCompositeOperation = 'source-over';
			target.drawImage(layer, dx, dy + lift);
		},
	};
}
