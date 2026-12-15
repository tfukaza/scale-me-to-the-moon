import type { Mount } from './tracking';
import { edgeLanding, edgeChamber, edgePocket, edgeBuffer } from './edge';
import { box, tray, stamp } from './cargo';
import type { Item, Tray, Machine } from './yard';
import anchors from './vault.json';

export const vaultArt = '/machines/pallet-vault.png';
type Pen = CanvasRenderingContext2D;
type Point = [number, number];
const datum = -16;
const steps = 36;
const home = anchors.positions[0].record;
export function landing(pad: Machine, x: number, y: number): Point {
	if (pad === 'edge') return edgeLanding(x, y);
	return pad === 'empty' ? [x - 29, y + 14] : [x + home[0], y + datum + home[1] + 7];
}
export function chamberSlot(pad: Machine, x: number, y: number): Point {
	return pad === 'edge' ? edgeChamber(x, y) : [x + anchors.copy[0], y + datum + anchors.copy[1] + 7];
}
export function pocket(pad: Machine, x: number, y: number, index: number): Point {
	if (pad === 'edge') return edgePocket(x, y, index);
	const [dx, dy] = anchors.pockets[index];
	return [x + dx, y + datum + dy + 7];
}
export function bufferSlot(pad: Machine, x: number, y: number): Point {
	return pad === 'edge' ? edgeBuffer(x, y) : [x + anchors.inlet[0], y + datum + anchors.inlet[1] + 5];
}
function moduleFrame(ctx: Pen, art: HTMLImageElement, x: number, y: number, index: number) {
	stamp(ctx, art, x, y, anchors.attachments[index]);
}
// Project the carton, fork and carriage together. A read plays the same motion in reverse.
// Empty pockets never supply a carton. On a read the original stays in place.
export function vault(
	ctx: Pen,
	art: HTMLImageElement,
	x: number,
	y: number,
	replica: boolean,
	records: readonly Item[],
	job: Tray | undefined,
	now: number,
	still: boolean,
	phase: number,
	purge: boolean,
	alarm: boolean,
	mount: Mount,
	copying = false,
) {
	const order = job?.order;
	// A follower accepts applied copies but refuses direct writes. Do not
	// infer the operation from the presence of a connected copy module.
	const writing = copying || !!order?.write;
	let slot = 0;
	while (slot < records.length && records[slot].key !== order?.key) slot++;
	const contact =
		!!job && job.receipt?.matched === undefined && (writing ? copying || !replica : slot < records.length);
	// Only the front two stock positions are visible.
	slot = Math.min(slot, anchors.pockets.length - 1);
	const progress =
		job && job.end > job.start ? Math.min(1, Math.max(0, (now - job.start) / (job.end - job.start))) : 0;
	const step = contact ? (still ? 16 : Math.round(steps * (writing ? progress : 1 - progress))) : 0;
	const index = step + (contact ? slot : 0) * (steps + 1);
	stamp(ctx, art, x, y, anchors.housing);
	stamp(ctx, art, x, y, anchors.positions[index].lift);
	if (replica) moduleFrame(ctx, art, x, y, 0);
	if (phase >= 0) {
		const jaw = copying && !still ? Math.round(4 * Math.sin(Math.PI * progress)) : phase;
		moduleFrame(ctx, art, x, y, jaw + (purge ? 6 : 1));
	}
	for (let j = 0; j < Math.min(records.length, anchors.pockets.length); j++) {
		// In the replay the new shelf entry is already recorded. Show it once,
		// supported by the moving fork, until it seats at the shelf.
		if (contact && writing && j === slot && records[j].version === order?.version) continue;
		const item = records[j];
		const [dx, dy] = anchors.pockets[j];
		box(ctx, x + dx, y + datum + dy + 7, item.key, item.version);
	}
	if (job && order) {
		const { table, record } = anchors.positions[index];
		tray(
			ctx,
			x + table[0],
			y + datum + table[1] + 8,
			order.key,
			order.version,
			!contact && writing,
			!!order.write,
		);
		if (contact)
			box(
				ctx,
				x + record[0],
				y + datum + record[1] + 7,
				order.key,
				writing ? order.version : records[slot].version,
			);
		mount(job, x + table[0], y + datum + table[1] + 8);
	}
	moduleFrame(ctx, art, x, y, alarm ? 12 : 11);
}
