import { cargoFinishes, finishCargo, finishIndex } from './cargo-colors';
import { frames, band } from './kit-cargo.json';

export const kitCargoArt = '/machines/kit-cargo.png';
const prepared = new WeakMap<HTMLImageElement, readonly CanvasImageSource[]>();
let sheets: readonly CanvasImageSource[];

// All carriers have the same inlaid strip. The change of serial colour
// leaves the silhouette and the contact registration on the source atlas.
export function prepareKitCargo(image: HTMLImageElement) {
	const existing = prepared.get(image);
	if (existing) {
		sheets = existing;
		return;
	}
	if (!image.naturalWidth) {
		sheets = cargoFinishes.map(() => image);
		return;
	}
	sheets = cargoFinishes.map((_, key) => {
		const atlas = document.createElement('canvas');
		atlas.width = image.naturalWidth;
		atlas.height = image.naturalHeight;
		const c = atlas.getContext('2d', { willReadFrequently: true })!;
		c.drawImage(image, 0, 0);
		const [x, y, w, h] = band;
		const mask = c.getImageData(x, y, w, h).data;
		for (const [u, v] of frames) {
			const frame = c.getImageData(u, v, w, h);
			finishCargo(frame.data, mask, undefined, key, false, false);
			c.putImageData(frame, u, v);
		}
		return atlas;
	});
	prepared.set(image, sheets);
}

export function kitFrame(part: number, _key = 0, version = 1) {
	return frames[2 * part + Number(version >= 2)];
}

// The same bottom-centre mount as box(), seven pixels below the bed.
export function kitBox(c: CanvasRenderingContext2D, x: number, y: number, part: number, key = 0, version = 1) {
	const [sx, sy, w, h, dx, dy] = kitFrame(part, key, version);
	c.drawImage(sheets[finishIndex(key)], sx, sy, w, h, x + dx, y + dy, w, h);
}
