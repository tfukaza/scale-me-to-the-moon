/** Tints the taped band of a crate, keeping the band's own shading. */
function colorTape(pixels: Uint8ClampedArray, mask: Uint8ClampedArray, color: number) {
	const r = (color >> 16) / 255;
	const g = ((color >> 8) & 255) / 255;
	const b = (color & 255) / 255;
	for (let i = 0; i < pixels.length; i += 4) {
		const light = mask[i];
		if (!light || !pixels[i + 3]) continue;
		pixels[i] = light * r;
		pixels[i + 1] = light * g;
		pixels[i + 2] = light * b;
	}
}

// One template per silhouette. The material mask follows each template.
// Column two packs the three die-cut shapes into R, G and B respectively.
export const cargoFinishes = [
	{ color: 'Teal', shape: 'Diamond', tape: 0x1dafa0, seal: 0x70f9df },
	{ color: 'Coral', shape: 'Circle', tape: 0xd45a59, seal: 0xff9a92 },
	{ color: 'Violet', shape: 'Triangle', tape: 0xb380e6, seal: 0xdaaaff },
] as const;

export function finishIndex(key: number) {
	return Math.abs(Math.floor(key)) % cargoFinishes.length;
}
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
	if (!lamp || write) colorTape(pixels, band, lamp ? 0xe17069 : cargoFinishes[key].tape);
	if (!dies) return;
	for (let i = 0; i < pixels.length; i += 4) {
		if (!pixels[i + 3] || !dies[i + 3]) continue;
		const tone = dies[i + key] ? cargoFinishes[key].seal : 0x16242e;
		pixels[i] = tone >> 16;
		pixels[i + 1] = (tone >> 8) & 255;
		pixels[i + 2] = tone & 255;
	}
}

// Expand only the finite game swatches, once on decode. CSS thumbnails
// can still read the first template directly from the source PNG.
const prepared = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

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
			for (let key = cargoFinishes.length - 1; key >= 0; key--) {
				const frame = c.getImageData(base, row, w, h);
				finishCargo(frame.data, band.data, dies, key, lamp, write);
				c.putImageData(frame, ((write ? 3 : 0) + key) * w, row);
			}
		}
	}
	prepared.set(image, atlas);
	return atlas;
}
