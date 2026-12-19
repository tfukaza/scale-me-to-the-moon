import { kitBox } from './kit-cargo';
// Orthographic foundry sprites. Rebuild with tools/art/lunar/bake-pallet.mjs.
// Screen coordinates use native art pixels. All cargo mounts are bottom centre.
import { cargoFinishes, finishIndex, prepareColors } from './cargo-colors';
type Pen = CanvasRenderingContext2D;

export function apertureEdge(radius: number, offset: number) {
	return Math.round(((radius - Math.abs(offset + 0.5)) * 14) / 24);
}

/** Mask a vertical lift with the two near edges of its projected opening.
 * Use the centre of the bed. Restore the pen after drawing all moving layers. */
export function aperture(c: Pen, x: number, y: number, radius: number) {
	c.save();
	c.beginPath();
	for (let u = -radius; u < radius; u++) {
		const lip = apertureEdge(radius, u);
		c.rect(x + u, y - 32, 1, 32 + lip);
	}
	c.clip();
}

// Native contact plane to the sprite's bottom centre on a machine bed.
export const boxSeat = 7;
export const traySeat = 8;
export const cargoArt = '/machines/pallet-yard.png';
let sheet: CanvasImageSource;

export function prepareCargo(image: HTMLImageElement) {
	sheet = image.naturalWidth ? prepareColors(image) : image;
}

// The 28-unit square pitch projects to 19.80 × 11.55 pixels. Project from
// the centre and round once to keep the paired rollers under each tray.
const bays = [
	[0, -23],
	[20, -12],
	[-20, -12],
	[40, 0],
	[0, 0],
	[-40, 0],
	[20, 12],
	[-20, 12],
	[0, 23],
] as const;

export function dockSlot(x: number, y: number, i: number): [number, number] {
	const [dx, dy] = bays[i];
	return [x + dx, y - 143 + dy];
}

export function dock(c: Pen, x: number, y: number, count: number) {
	c.drawImage(sheet, count > 8 ? 144 : 0, count > 3 ? 112 : 0, 144, 112, x - 72, y - 153 - 56, 144, 112);
}

// Slips, original cartons and revised cartons use the same record finish.
// Family stamps select tools. The record key travels with the physical load.
export function cargoColumn(key: number, loaded: boolean, version = 1) {
	return finishIndex(key) + (loaded ? (version >= 2 ? 6 : 3) : 0);
}

// Draw and pick the same original or revised carton. On the source
// sheet only the first swatch of each version carries the silhouette.
const cartons = Array.from({ length: 2 * cargoFinishes.length }, (_, i) =>
	[i * 44, 224, 44, 36, -22, -35] as const,
);
export function cartonFrame(version = 1, key = 0) {
	return cartons[cargoColumn(key, true, version) - 3];
}

export function box(c: Pen, x: number, y: number, key: number, version: number, encoded = false, kitPart?: number) {
	if (kitPart !== undefined) return kitBox(c, x, y, kitPart, key, version);
	const [sx, sy, w, h, dx, dy] = cartonFrame(version, key);
	c.drawImage(sheet, sx, sy, w, h, x + dx, y + dy, w, h);
	if (encoded) c.drawImage(sheet, 176, 332, w, h, x + dx, y + dy, w, h);
}

export function tray(
	c: Pen,
	x: number,
	y: number,
	key: number,
	version: number,
	loaded: boolean,
	write: boolean,
	kitPart?: number,
) {
	const index = finishIndex(key) + (write ? 3 : 0);
	c.drawImage(sheet, index * 44, 260, 44, 36, x - 22, y - 34, 44, 36);
	if (loaded) box(c, x, y - boxSeat, key, version, false, kitPart);
}

/** Incoming request slip on a shallow carrier. Its record still lives in storage. */
export function packet(c: Pen, x: number, y: number, key: number, write: boolean) {
	const index = finishIndex(key) + (write ? 3 : 0);
	c.drawImage(sheet, index * 44, 296, 44, 36, x - 22, y - 29, 44, 36);
}

// Atlas rectangles retain their native offset from the shared foundation.
export function stamp(c: Pen, art: CanvasImageSource, x: number, y: number, frame: readonly number[], sink = 0) {
	const [sx, sy, w, h, u, v] = frame;
	// A lift lowers the load behind a stationary lip. Keep the original pixel pitch.
	const visible = h - sink;
	if (visible > 0) c.drawImage(art, sx, sy, w, visible, x + u, y - 16 + v + sink, w, visible);
}

export function fitting(c: Pen, x: number, y: number, small: boolean, editor: boolean) {
	const index = (small ? 2 : 0) + Number(editor);
	c.drawImage(sheet, index * 44, 332, 44, 36, x - 22, y - (small ? 29 : 34), 44, 36);
}
