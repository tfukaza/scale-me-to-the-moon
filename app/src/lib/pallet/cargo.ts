// Orthographic foundry sprites. Rebuild with tools/art/lunar/bake-pallet.mjs.
// Screen coordinates use native art pixels. All cargo mounts are bottom centre.
type Pen = CanvasRenderingContext2D;
type Parcel = { key: number; version: number };

export const cargoArt = '/machines/pallet-yard.png';
let sheet: HTMLImageElement;

export function prepareCargo(image: HTMLImageElement) {
	sheet = image;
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

export function shelfSlot(x: number, y: number, i: number): [number, number] {
	return [x + (i - 1) * 20, y + (i === 1 ? 12 : 0)];
}

export function box(c: Pen, x: number, y: number, key: number, version: number) {
	const index = key + (version >= 2 ? 3 : 0);
	c.drawImage(sheet, index * 44, 224, 44, 36, x - 22, y - 35, 44, 36);
}

export function tray(c: Pen, x: number, y: number, key: number, version: number, loaded: boolean, write: boolean) {
	const index = key + (write ? 3 : 0);
	c.drawImage(sheet, index * 44, 260, 44, 36, x - 22, y - 34, 44, 36);
	if (loaded) box(c, x, y - 7, key, version);
}

const pocketOrder = [0, 2, 1] as const;

export function shelf(c: Pen, x: number, y: number, items: readonly Parcel[], rise: number, alarm: boolean) {
	c.drawImage(sheet, rise * 160, 332 + (alarm ? 112 : 0), 160, 112, x - 80, y - 58, 160, 112);
	// Back pockets come first so the nearer nose hides their lowest edge.
	for (const i of pocketOrder) {
		const item = items[i];
		if (!item) continue;
		const [tx, ty] = shelfSlot(x, y, i);
		box(c, tx, ty, item.key, item.version);
	}
}

/** Incoming request slip on a shallow carrier. Its record still lives in storage. */
export function packet(c: Pen, x: number, y: number, key: number, write: boolean) {
	const index = key + (write ? 3 : 0);
	c.drawImage(sheet, index * 44, 296, 44, 36, x - 22, y - 29, 44, 36);
}

export function chamber(c: Pen, x: number, y: number, purge: boolean, phase: number) {
	c.drawImage(sheet, phase * 160, 556 + (purge ? 112 : 0), 160, 112, x - 80, y - 58, 160, 112);
}
