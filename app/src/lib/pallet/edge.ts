import type { CachePockets } from './works/cache-pockets';
import { live } from '../game/resources/cache';
import type { Mount } from './tracking';
import { aperture, box, tray, stamp } from './cargo';
import type { Item, Tray } from './yard';
import model from './edge.json';

export const edgeArt = '/machines/pallet-edge.png';
type Point = [number, number];
const datum = -16;
export interface EdgeRelease {
	readonly slot: number;
	readonly item: Item;
}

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

// An invalidation takes the original, with no customer pallet. The shoe
// collects it under the same claw and swings it into the disposal jaws.
const onShoe = 0.36;
const inJaws = 0.78;
const clamp = (v: number) => Math.max(0, Math.min(1, v));

function discard(
	c: Pen,
	art: HTMLImageElement,
	x: number,
	y: number,
	removed: EdgeRelease,
	pick: number,
	progress: number,
	closing: number,
) {
	const { key, version } = removed.item;
	const step = Math.round(20 * clamp((progress - onShoe) / (inJaws - onShoe)));
	const [u, v] = progress < onShoe ? model.records[pick] : model.path[step];
	const bottom = y + datum + v + 7;
	if (step < 20) {
		stamp(c, art, x, y, model.shoe[step]);
		box(c, x + u, bottom, key, version, false, removed.item.kitPart);
		return;
	}
	// The aperture covers the lower part of the carton as it sinks.
	const depth = Math.round(28 * closing);
	aperture(c, x + u, bottom - 7, 15);
	box(c, x + u, bottom + depth, key, version, false, removed.item.kitPart);
	c.restore();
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
	stroke?: number,
	removed?: EdgeRelease,
	cacheSlot?: number,
	casing: 'edge' | 'redis' = 'edge',
	pockets?: CachePockets,
) {
	const active = !!job || purge;
	const tick = still
		? 0.5
		: clamp(stroke ?? (job && job.end > job.start ? (now - job.start) / (job.end - job.start) : 0));
	// A full shelf uses one reservation for two mechanical tasks. Clear
	// the outgoing copy first. The same arm then files the arriving one.
	const swapping = !!pockets && copying && !!removed;
	const clearing = swapping && tick < 0.5;
	const progress = swapping && !still ? (clearing ? tick * 2 : tick * 2 - 1) : tick;
	if (clearing) {
		purge = true;
		copying = false;
		job = undefined;
	}
	const order = job?.order;
	const seats = pockets ? (active ? pockets.during : pockets.after) : records;
	let slot = pockets?.slot ?? cacheSlot ?? 0;
	if (!pockets && cacheSlot === undefined)
		while (slot < records.length && records[slot].key !== order?.key) slot++;
	const stored = seats[slot];
	const hit = !!order && !order.write && !!stored;
	// Local reads lower a duplicate. A fill runs the pickup from the tray to
	// the shelf, leaving the newly stored carton there as the shoe retracts.
	const handling = !!order && (copying || hit);
	slot = Math.max(0, Math.min(slot, model.slots.length - 1));
	const release =
		purge && progress < 1 && removed && model.slots[removed.slot] ? removed : undefined;
	const closing = release ? clamp((progress - inJaws) / (1 - inJaws)) : 0;
	// Hold the claw over the socket while the steel carrier crosses its
	// near lip. A fill brings a full pallet in. A hit sends a full one out.
	const lift = clamp(Math.min(progress, 1 - progress) * 4);
	const travel = clamp((progress - 0.25) * 2);
	const step = Math.round(12 * (copying ? 1 - travel : travel));
	const pick = release
		? release.slot * 13 + Math.round(12 * clamp(progress / onShoe))
		: handling
			? slot * 13 + step
			: 0;
	// A miss exposes an empty bypass hatch. No retrieval on refused writes.
	const gate = order && (!order.write || pockets?.action === 'pass') && !handling ? Math.round(5 * Math.sin(Math.PI * progress)) : 0;
	stamp(c, art, x, y, model.case[casing === 'redis' ? 1 : 0]);
	if (casing !== 'redis' && active && !still) {
		const fan = Math.round(tick * 16) % 8;
		if (fan) stamp(c, art, x, y, model.fans[fan - 1]);
	}
	if (pockets) {
		stamp(c, art, x, y, model.pointer[0]);
		const pointer = pockets.pointer(now, active, still ? 1 : tick);
		if (pointer) stamp(c, art, x, y, model.pointer[pointer]);
	}
	stamp(c, art, x, y, model.gate[gate]);
	if (phase >= 0) {
		const jaw = release
			? Math.round(4 * closing)
			: copying && !still
				? Math.round(4 * Math.sin(Math.PI * progress))
				: phase;
		stamp(c, art, x, y, model.copy[jaw + (purge ? 5 : 0)]);
	}
	stamp(c, art, x, y, model.rail[pick]);
	if (!handling || !step || step === 12) stamp(c, art, x, y, model.claw[pick]);
	for (let i = 0; i < Math.min(seats.length, model.slots.length); i++) {
		const item = seats[i];
		if (!item || (pockets && item.expires !== undefined && !live(item.expires, now))) continue;
		if (copying && i === slot && (step < 2 ||
			(item.key === order?.key && item.version === order.version))) continue;
		let [u, v] = model.slots[i];
		// The snapshot has already compacted. Let the claw clear the shelf
		// before moving a surviving carton forward to its new pocket.
		if (!pockets && release && i >= release.slot && progress < 0.6) {
			const prior = model.slots[i + 1];
			if (!prior) continue;
			const slide = clamp((progress - onShoe) / (0.6 - onShoe));
			u = Math.round(prior[0] + (u - prior[0]) * slide);
			v = Math.round(prior[1] + (v - prior[1]) * slide);
		}
		box(c, x + u, y + datum + v + 7, item.key, item.version, false, item.kitPart);
	}
	if (handling && step > 0 && step < 12) stamp(c, art, x, y, model.claw[pick]);
	if (order && lift > 0) {
		const [u, v] = model.table;
		const loaded = !!order.write || (handling && step === 12);
		const version = hit && !copying && stored ? stored.version : order.version;
		const drop = Math.round(36 * (1 - lift * lift * (3 - 2 * lift)));
		const foot = y + datum + v + 8 + drop;
		if (drop) aperture(c, x + u, y + datum + v, 20);
		stamp(c, art, x, y + drop, model.lift[0]);
		tray(c, x + u, foot, order.key, version, loaded, !!order.write,
			hit && !copying && stored ? stored.kitPart : order.kitPart);
		if (job && drop <= 14) mount(job, x + u, foot);
		if (drop) c.restore();
	}
	// The landing point is exactly the loaded tray's bottom. Only one
	// layer owns the carton where the two trajectories meet.
	if (handling && step < 12 && (copying || step >= 2)) {
		const [u, v] = model.records[pick];
		const saved = copying ? order : stored!;
		box(c, x + u, y + datum + v + 7, saved.key, saved.version, false, saved.kitPart);
	}
	if (release) discard(c, art, x, y, release, pick, progress, closing);
	stamp(c, art, x, y, model.alarm[Number(alarm)]);
}
