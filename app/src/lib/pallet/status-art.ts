import { spillDuration, type Intake, type IntakeStay } from './progress';
import { stamp, box } from './cargo';
import tickets from './receipts.json';
import parts from './status.json';

export const statusArt = '/machines/pallet-status.png';
export type Status = 'Queued' | 'Running' | 'Completed' | '404' | '503';

// A claim check is just a reference. It carries the same punched mark
// as the package without putting a second package at the customer.
export function claim(c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, key: number) {
	stamp(c, img, x, y + 16, tickets.paper[key]);
}

// Each additional stored version exposes one more tab behind its spindle.
export function fileSlips(
	c: CanvasRenderingContext2D,
	img: HTMLImageElement,
	x: number,
	y: number,
	slot: number,
	count: number,
) {
	if (count) stamp(c, img, x, y, parts.store.slips[slot][Math.min(3, count) - 1]);
}

// A fixed seal identifies each spindle even before that job has a status.
// The reader reflects only the last reply, independently of the store.
export function drawStatus(
	c: CanvasRenderingContext2D,
	img: HTMLImageElement,
	x: number,
	y: number,
	site: 'store' | 'client',
	first: Status | undefined,
	firstAt: number,
	second: Status | undefined,
	secondAt: number,
	now: number,
	still: boolean,
) {
	const rack = parts[site];
	stamp(c, img, x, y, rack.body);
	for (let i = 0; i < 2; i++) {
		const state = i ? second : first;
		if (!state) continue;
		const age = now - (i ? secondAt : firstAt);
		const step = still ? 0 : Math.max(0, 4 - Math.floor(Math.max(0, age) / 6));
		stamp(c, img, x, y, rack.leaves[i][state][step]);
	}
}

// The press and three sockets are part of the front casting. Slide each
// refusal clear of the housing, then let it fall without resetting older slips.
export function intake(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	paper: HTMLImageElement,
	x: number,
	y: number,
	readLoad: 'claim' | 'pallet' = 'claim',
) {
	const rack = parts.intake;
	function load(order: IntakeStay, u: number, v: number) {
		const key = Number(order.key) - 1;
		if (order.kind !== 'read') box(c, u, v - 16, key, order.version ?? 1);
		else if (readLoad === 'pallet') stamp(c, sheet, u, v, rack.pallet[key]);
		else claim(c, paper, u, v - 16, key);
	}
	return (view: Intake, now: number, still: boolean) => {
		stamp(c, sheet, x, y, rack.bed[0]);
		for (let k = Math.min(view.waiting.length, rack.slots.length) - 1; k >= 0; k--) {
			const [dx, dy] = rack.slots[k];
			load(view.waiting[k], x + dx, y + dy);
		}
		stamp(c, sheet, x, y, rack.lip[0]);
		const newest = view.refused.at(-1);
		const age = newest ? now - newest.arrive : Infinity;
		const stroke =
			still && newest ? 5 : Math.round(5 * Math.max(0, Math.min(age / 3, 1, (spillDuration - age) / 10)));
		stamp(c, sheet, x, y, rack.gate[stroke]);
		for (const rejected of view.refused) {
			const t = (now - rejected.arrive) / spillDuration;
			const dx = rack.ejector[0] - Math.round(21 * Math.min(1, 3 * t) + 10 * t);
			const dy = rack.ejector[1] + Math.round(-9 * t + 77 * t * t);
			if (rejected.refusedAtIntake && readLoad === 'pallet') load(rejected, x + dx, y + dy);
			else {
				const pose = 2 * Math.round(t * 8) + ((Number(rejected.key) - 1) % 2);
				stamp(c, sheet, x + dx, y + dy, rack.drop[pose]);
			}
		}
	};
}
