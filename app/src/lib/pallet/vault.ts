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
) {
	const order = job?.order;
	const writing = !!order?.write;
	let slot = 0;
	while (slot < records.length && records[slot].key !== order?.key) slot++;
	const contact = !!job && job.receipt?.matched === undefined && (writing ? !replica : slot < records.length);
	const progress = job ? (now - job.start) / (job.end - job.start) : 0;
	const step = contact ? (still ? 16 : Math.round(steps * (writing ? progress : 1 - progress))) : 0;
	const index = step + (contact ? slot : 0) * (steps + 1);
	stamp(ctx, art, x, y, anchors.housing);
	stamp(ctx, art, x, y, anchors.positions[index].lift);
	if (replica) moduleFrame(ctx, art, x, y, 0);
	if (phase >= 0) moduleFrame(ctx, art, x, y, phase + (purge ? 6 : 1));
	for (let j = 0; j < records.length; j++) {
		const item = records[j];
		const [dx, dy] = anchors.pockets[j];
		box(ctx, x + dx, y + datum + dy + 7, item.key, item.version);
	}
	if (job && order) {
		const { table, record } = anchors.positions[index];
		tray(ctx, x + table[0], y + datum + table[1] + 8, order.key, order.version, !contact && writing, writing);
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
