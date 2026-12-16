import { tierRise } from './platform';

// Same registration as the two halves of the supporting frame.
const size = 256,
	left = 128,
	top = 197;
const shades = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

// The shadow follows the two slopes, chamfers and lip of the actual deck.
// Keep some fill light at the ceiling and let the exposed sill catch light.
export function shadeAlpha(distance: number) {
	const t = Math.min(1, Math.max(0, distance / tierRise));
	return Math.round(94 - 81 * t * t * (3 - 2 * t));
}

function ceilingShadow(plate: HTMLImageElement) {
	const cached = shades.get(plate);
	if (cached) return cached;
	const mask = document.createElement('canvas');
	mask.width = mask.height = size;
	const pen = mask.getContext('2d')!;
	pen.imageSmoothingEnabled = false;
	pen.drawImage(plate, 0, 1088, 256, 160, 0, top - 101 - tierRise, 256, 160);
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
			pixels[i + 3] = rim < 0 ? 0 : shadeAlpha(v - rim);
		}
	}
	pen.putImageData(frame, 0, 0);
	shades.set(plate, mask);
	return mask;
}

// Isolate just the lower storey. Source-atop keeps the open air, cables
// behind the frame and adjacent equipment untouched. Reuse on every tick.
export function shadedTier(plate: HTMLImageElement, x: number, y: number) {
	const mask = ceilingShadow(plate);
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
		paint(target: CanvasRenderingContext2D) {
			pen.globalCompositeOperation = 'source-atop';
			pen.drawImage(mask, dx, dy);
			pen.globalCompositeOperation = 'source-over';
			target.drawImage(layer, dx, dy);
		},
	};
}
