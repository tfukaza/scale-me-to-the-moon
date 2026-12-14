import { stamp } from './cargo';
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
