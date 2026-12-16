import { colorTape } from '../factory/lunar-crates';

// One template per silhouette. The material mask follows each template.
// Column two packs the three die-cut shapes into R, G and B respectively.
const tape = [0x1dafa0, 0xd45a59, 0xb380e6];
const seals = [0x70f9df, 0xff9a92, 0xdaaaff];
const w = 44,
	h = 36;
type Pixels = Uint8ClampedArray;

export function finishCargo(
	pixels: Pixels,
	band: Pixels,
	dies: Pixels | undefined,
	key: number,
	lamp: boolean,
	write: boolean,
) {
	if (!lamp || write) colorTape(pixels, band, lamp ? 0xe17069 : tape[key]);
	if (!dies) return;
	for (let i = 0; i < pixels.length; i += 4) {
		if (!pixels[i + 3] || !dies[i + 3]) continue;
		const tone = dies[i + key] ? seals[key] : 0x16242e;
		pixels[i] = tone >> 16;
		pixels[i + 1] = (tone >> 8) & 255;
		pixels[i + 2] = tone & 255;
	}
}

// Expand only the finite game swatches, once on decode. CSS thumbnails
// can still read the first template directly from the source PNG.
const prepared = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
export function cargoSheet(image: HTMLImageElement) {
	return prepared.get(image) ?? image;
}
export function prepareColors(image: HTMLImageElement) {
	const existing = prepared.get(image);
	if (existing) return existing;
	const atlas = document.createElement('canvas');
	atlas.width = image.naturalWidth;
	atlas.height = image.naturalHeight;
	const c = atlas.getContext('2d', { willReadFrequently: true })!;
	c.drawImage(image, 0, 0);
	for (const row of [224, 260, 296]) {
		const lamp = row === 260;
		const dies = row === 296 ? undefined : c.getImageData(2 * w, row, w, h).data;
		// Prepare the write lamp before the read swatches reuse its mask cell.
		for (const write of [true, false]) {
			const base = write && !lamp ? 3 * w : 0;
			const band = c.getImageData(base + w, row, w, h);
			// Repaint the template last, so it supplies the same lighting to all three finishes.
			for (let key = 2; key >= 0; key--) {
				const frame = c.getImageData(base, row, w, h);
				finishCargo(frame.data, band.data, dies, key, lamp, write);
				c.putImageData(frame, ((write ? 3 : 0) + key) * w, row);
			}
		}
	}
	prepared.set(image, atlas);
	return atlas;
}
