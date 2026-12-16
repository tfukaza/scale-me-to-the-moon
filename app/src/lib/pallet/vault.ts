import type { Mount } from './tracking';
import { edgeLanding, edgeChamber, edgePocket, edgeBuffer } from './edge';
import { box, tray, stamp } from './cargo';
import type { Item, Tray, Machine } from './yard';
import type { Mark } from '../game/packet-mark';
import anchors from './vault.json';

export const vaultArt = '/machines/pallet-vault.png';
type Pen = CanvasRenderingContext2D;
type Point = [number, number];
const datum = -16;
const steps = 36;
const home = anchors.positions[0].record;
// The side presses work independently. A read goes in empty and comes out
// with a clone. A write drops its load inside. A miss stays empty throughout.
export function drawerFrame(job: Mark | undefined, now: number, still: boolean) {
	const { parked, positions } = anchors.magazine;
	if (!job || !job.until || now < job.at || now >= job.until) return parked;
	const write = job.op === 'write';
	const t = (now - job.at) / (job.until - job.at);
	// Hold the open drawer briefly at the stops, including the loaded return.
	const reach = still ? 5 : Math.round(5 * Math.min(1, Math.abs(t * 2 - 1) / 0.65));
	const loaded = write ? t < 0.5 : t >= 0.5;
	const version = loaded ? Math.min(2, job.version ?? 0) : 0;
	const payload = (job.stockKey ?? job.key) % 3;
	return positions[(write ? 9 : 0) + payload * 3 + version][reach];
}

export function drawDrives(
	ctx: Pen,
	art: HTMLImageElement,
	x: number,
	y: number,
	drives: readonly (Mark | undefined)[],
	now: number,
	still: boolean,
) {
	// Paint from the bottom up so the next shelf hides the back of the lower one.
	const offsets = anchors.magazine.offsets;
	for (let i = 1; i < drives.length && i <= offsets.length; i++) {
		const base = y + offsets[i - 1];
		stamp(ctx, art, x, base, anchors.magazine.casing);
		stamp(ctx, art, x, base, drawerFrame(drives[i], now, still));
	}
}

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
	postgres?: 'idle' | 'read' | 'write' | 'copy',
) {
	// A lease transfer or a recovered link may light the station, but
	// neither supplies a record for the fork to carry.
	if (postgres === 'idle') job = undefined;
	const order = job?.order;
	// The campaign supplies only admitted operations. A measured write
	// on the former follower is real after promotion. In the original
	// yard a follower still refuses direct writes and only applies copies.
	const writing = copying || !!order?.write;
	const accepts = !replica || copying || postgres === 'write';
	let slot = 0;
	while (slot < records.length && records[slot].key !== order?.key) slot++;
	const contact =
		!!job && job.receipt?.matched === undefined && (writing ? accepts : slot < records.length);
	// Only the front two stock positions are visible.
	slot = Math.min(slot, anchors.pockets.length - 1);
	const progress =
		job && job.end > job.start ? Math.min(1, Math.max(0, (now - job.start) / (job.end - job.start))) : 0;
	const step = contact ? (still ? 16 : Math.round(steps * (writing ? progress : 1 - progress))) : 0;
	const index = step + (contact ? slot : 0) * (steps + 1);
	stamp(ctx, art, x, y, postgres ? anchors.postgres : anchors.housing);
	stamp(ctx, art, x, y, anchors.positions[index].lift);
	if (postgres) {
		// The viewer's left ear drives a write, the right one a read. Each
		// stroke follows its own lift with no independent animation clock.
		const reach = contact ? (still ? 6 : Math.round(12 * Math.min(progress, 1 - progress))) : 0;
		stamp(ctx, art, x, y, anchors.drive[reach > 0 && !writing ? reach + 6 : reach]);
	}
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
