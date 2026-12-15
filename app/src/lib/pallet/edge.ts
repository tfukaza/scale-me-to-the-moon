import type { Mount } from './tracking';
import { box, tray, stamp } from './cargo';
import type { Item, Tray } from './yard';
import model from './edge.json';

export const edgeArt = '/machines/pallet-edge.png';
type Point = [number, number];
const datum = -16;

// Each mounting location comes from its own projection in the foundry.
// Landing and chamber return the loaded carton's bottom, not the tray lip.
export function edgeLanding(x: number, y: number): Point {
	const [u, v] = model.records[12];
	return [x + u, y + datum + v + 7];
}
export function edgeChamber(x: number, y: number): Point {
	const [u, v] = model.output;
	return [x + u, y + datum + v + 7];
}
export function edgePocket(x: number, y: number, index: number): Point {
	const [u, v] = model.slots[Math.min(index, model.slots.length - 1)];
	return [x + u, y + datum + v + 7];
}
export function edgeBuffer(x: number, y: number): Point {
	const [u, v] = model.inlet;
	return [x + u, y + datum + v + 5];
}
type Pen = CanvasRenderingContext2D;
// Carrier and carton follow a single baked pivot path. The network hop
// between the two local strokes has no pallet on screen.
export function swing(
	c: Pen,
	art: HTMLImageElement,
	x: number,
	y: number,
	cache: boolean,
	progress: number,
): Point {
	const step = (cache ? 0 : 21) + Math.round(20 * progress);
	const [dx, dy] = model.path[step];
	stamp(c, art, x, y, model.shoe[step]);
	return [x + dx, y + datum + dy + 7];
}
export function drawEdge(
	c: Pen,
	art: HTMLImageElement,
	x: number,
	y: number,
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
	let slot = 0;
	while (slot < records.length && records[slot].key !== order?.key) slot++;
	const hit = !!order && !order.write && slot < records.length;
	// Local reads lower a duplicate. A fill runs the pickup from the tray to
	// the shelf, leaving the newly stored carton there as the shoe retracts.
	const handling = !!order && (copying || hit);
	slot = Math.min(slot, model.slots.length - 1);
	const progress =
		job && job.end > job.start
			? still
				? 0.5
				: Math.min(1, Math.max(0, (now - job.start) / (job.end - job.start)))
			: 0;
	const step = Math.round(12 * (copying ? 1 - progress : progress));
	const pick = handling ? slot * 13 + step : 0;
	// A miss exposes an empty bypass hatch. No retrieval on refused writes.
	const gate = order && !order.write && !handling ? Math.round(5 * Math.sin(Math.PI * progress)) : 0;
	stamp(c, art, x, y, model.case[0]);
	stamp(c, art, x, y, model.gate[gate]);
	if (phase >= 0) {
		const jaw = copying && !still ? Math.round(4 * Math.sin(Math.PI * progress)) : phase;
		stamp(c, art, x, y, model.copy[jaw + (purge ? 5 : 0)]);
	}
	stamp(c, art, x, y, model.rail[pick]);
	if (!handling || !step || step === 12) stamp(c, art, x, y, model.claw[pick]);
	for (let i = 0; i < Math.min(records.length, model.slots.length); i++) {
		if (copying && i === slot && step >= 2) continue;
		const item = records[i],
			[u, v] = model.slots[i];
		box(c, x + u, y + datum + v + 7, item.key, item.version);
	}
	if (order) {
		const [u, v] = model.table;
		tray(c, x + u, y + datum + v + 8, order.key, order.version, !!order.write, !!order.write);
	}

	if (handling && step > 0 && step < 12) stamp(c, art, x, y, model.claw[pick]);
	if (handling && step >= 2) {
		const [u, v] = model.records[pick];
		const saved = copying ? job.order : records[slot];
		box(c, x + u, y + datum + v + 7, saved.key, saved.version);
	}
	if (job) mount(job, x + model.table[0], y + datum + model.table[1] + 8);
	stamp(c, art, x, y, model.alarm[Number(alarm)]);
}
