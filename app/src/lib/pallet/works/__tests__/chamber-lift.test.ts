import { expect, it, vi } from 'vitest';
import { cargoArt } from '../../cargo';
import { fps } from '../../../ui/animation-rate.json';
import { extras, kitShifts } from '../catalog';
import { platformsFor } from '../platform';
import { chamberArt, motorPose } from '../platform-art';
import motion from '../chamber-motion.json';
import { platformFloor } from '../platform-floor';
import type { Mark } from '../types';
import { Playback } from '../playback';

const route = kitShifts.find((s) => s.key === 'kits/sharding/1')!;
const lab = extras.get(kitShifts.find((s) => s.key === 'kits/night/1')!)!;
const front = new Map<string, boolean>();
for (const pass of ['back', 'front'] as const) {
	for (const tool of Object.values(motion))
		for (const [x, y] of tool[pass].flat()) front.set(x + '/' + y, pass === 'front');
}

function view(shift: typeof route, pad: number, pins: number[]) {
	const play = new Playback(shift, pins);
	const host = platformsFor(shift.card).find((h) => h.pad === pad)!;
	const cargo = {} as HTMLImageElement;
	const tools = {} as HTMLImageElement;
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const ctx = { drawImage } as unknown as CanvasRenderingContext2D;
	// Omit the printer leads from the mock canvas, keep the complete measured build.
	const paint = platformFloor(ctx, { [cargoArt]: cargo, [chamberArt]: tools }, { x: 0, y: 0 }, { ...host, gate: -1 }, pins, shift.card);
	return (at: number, reduced = false) => {
		play.seek(at);
		drawImage.mockClear();
		paint(play.modules!, reduced, undefined, play.pace.screenAt(at));
		const boxes: number[][] = [];
		let near = false;
		let back = false;
		for (const [img, ...coords] of drawImage.mock.calls) {
			if (img === tools) {
				const [x, y] = coords;
				// Moving parts pack by size. Fixed chambers still use the
				// original seven columns per depth pass.
				if (front.get(x + '/' + y) ?? x >= 7 * 104) near = true;
				else {
					expect(near).toBe(false);
					back = true;
				}
				expect(coords.every(Number.isInteger)).toBe(true);
				expect(coords.slice(2, 4)).toEqual(coords.slice(6));
			}
			if (img !== cargo) continue;
			expect(back && !near).toBe(true);
			expect(coords.every(Number.isInteger)).toBe(true);
			expect(coords.slice(2, 4)).toEqual(coords.slice(6));
			boxes.push(coords);
		}
		expect(near).toBe(true);
		return boxes;
	};
}

it('scans both tiers and returns home before the next CPU job, including after rewind', () => {
	const shift = extras.get(kitShifts.find((s) => s.key === 'kits/night/3')!)!;
	const play = new Playback(shift, [0, 2, 1, 2, 2, 0, 1, 0, 0, 0, 1, 0]);
	const start = play.pace.screenAt(8);
	const end = play.pace.screenAt(40);
	for (const [tool, travel] of [
		['filter', 27], ['assemble', 15], ['store', 10],
		['solo', 17], ['soloB', 17], ['a', 17], ['b', 17], ['both', 17],
	] as const) {
		for (const pass of [motion[tool].back, motion[tool].front]) {
			expect(pass.map((cells) => cells.length)).toEqual([travel + 2, travel + 2]);
		}
		for (let i = 0; i <= 2 * travel; i++) {
			const screen = start + ((end - start) * i) / (2 * travel);
			const pose = motorPose(tool, start, end, screen);
			expect(pose).toBe(Math.min(i, 2 * travel - i));
		}
	}
	for (const at of [8, 24, 39.999, 8]) {
		const bay = play.moduleTrace!.at(at).sockets[2];
		expect(bay.motor).toEqual({ start, end });
		expect(bay.lower?.motor).toEqual(bay.motor);
	}
	expect(play.moduleTrace!.at(328).sockets[2].motor).toBeUndefined();
});

it('routes the two bursts behind the lips, then one slip per surviving path', () => {
	const at = view(lab, 1, [1, 2, 0, 2, 1, 2]);
	expect(at(4)).toEqual([]);
	const wave = at(6);
	expect(wave.map(([x]) => x)).toEqual([0, 44, 88, 0, 44, 88]);
	expect(at(8)).toEqual([]);
	expect(at(326).map(([x]) => x)).toEqual([0]);
	expect(at(626).map(([x]) => x)).toEqual([44]);
	expect(at(6)).toEqual(wave);
	expect(at(4, true)).toEqual(wave);
});

it('reads then stamps once on Clone before returning both heads to rest', () => {
	for (const pass of [motion.clone.back, motion.clone.front]) {
		for (const view of pass) {
			expect(view).toHaveLength(32);
			expect(view[1]).toEqual(view.at(-1));
		}
	}
	for (let i = 0; i <= 30; i++) expect(motorPose('clone', 400, 1000, 400 + i * 20)).toBe(i);
});

it('raises and lowers the same carton behind the near lip on either axis, leaving the joint open', () => {
	for (const side of [1, 2]) {
		const at = view(route, 1, [1, 10, 10, side, side, side]);
		expect(at(4)).toEqual([]);
		const entering = at(4.45);
		const leaving = at(8.84);
		for (const strips of [entering, leaving]) {
			expect(strips).toHaveLength(24);
			const edge = strips[0][5] + strips[0][7];
			expect(strips[11][5] + strips[11][7]).toBe(edge + 7);
			expect(strips[23][5] + strips[23][7]).toBe(edge);
		}
		expect(at(7.25)).toEqual([[132, 224, 44, 36, (side === 1 ? -24 : 24) - 22, -54, 44, 36]]);
		expect(at(9)).toEqual([]);
		expect(at(8.84)).toEqual(leaving);
		expect(at(4.45)).toEqual(entering);
		expect(at(4.45, true)).toHaveLength(1);
	}
});

it('carries the first routed save over the rollers and lowers it through a fixed outlet at 1×', () => {
	for (const side of [1, 2]) {
		const pins = [1, 10, 10, side, side, side];
		const at = view(route, 1, pins);
		const { pace } = new Playback(route, pins);
		// Use actual frame boundaries, including the partial final frame.
		let x = 0;
		let y = at(8)[0][5];
		const heights = new Set<number>();
		const first = Math.ceil((pace.screenAt(8) * fps) / 1000);
		for (let f = first; (f * 1000) / fps < pace.screenAt(9); f++) {
			const image = at(pace.simulatedAt((f * 1000) / fps));
			const [, , , , left, top] = image[0];
			const clipped = image.length > 1;
			const step = (left + (clipped ? 12 : 22)) * (side === 1 ? 1 : -1);
			expect(step - x).toBeGreaterThanOrEqual(0);
			expect(step - x).toBeLessThanOrEqual(7);
			expect(top - y).toBeGreaterThanOrEqual(0);
			expect(top - y).toBeLessThanOrEqual(7);
			if (clipped) {
				expect(step).toBe(16);
				heights.add(top);
			}
			x = step;
			y = top;
		}
		expect(heights.size).toBeGreaterThanOrEqual(4);
		expect(at(9)).toEqual([]);
	}
});

it('raises both a Store arrival and a Clone return over successive 1× frames in the opener', () => {
	const opener = kitShifts.find((s) => s.key === 'kits/first-server/1')!;
	const pins = [1, 1, 1, 1, 1];
	const at = view(opener, 1, pins);
	const { pace } = new Playback(opener, pins);
	for (const start of [4, 124]) {
		const first = Math.ceil((pace.screenAt(start) * fps) / 1000);
		const frame = (i: number) => at(pace.simulatedAt(((first + i) * 1000) / fps));
		const low = frame(0);
		const high = frame(1);
		expect(low).toHaveLength(24);
		expect(high).toHaveLength(24);
		expect(low[0][4]).toBe(high[0][4]);
		const rise = low[0][5] - high[0][5];
		expect(rise).toBeGreaterThan(0);
		expect(rise).toBeLessThanOrEqual(10);
		expect(frame(0)).toEqual(low);
	}
});

it('draws the bottom slip under the waiting stack without dropping it back into the lift on pickup', () => {
	const at = view(lab, 2, [1, 0, 2, 0, 1, 0]);
	expect(at(8)).toEqual([]);
	const waiting = at(39.999);
	expect(waiting.map(([x]) => x)).toEqual([0, 44, 88]);
	expect(at(40)).toEqual(waiting);
	expect(at(42)[0][4]).toBeGreaterThan(waiting[0][4]);
	expect(at(40)).toEqual(waiting);
});

it('lifts direct reader slips behind the cheeks and keeps them legible with motion reduced', () => {
	const launch = kitShifts.find((s) => s.key === 'kits/celebrity/2')!;
	const at = view(launch, 1, [2, 1, 2, 0, 1, 1, 0, 0, 0]);
	expect(at(804)).toEqual([]);
	const raised = at(805.25);
	expect(raised.length).toBeGreaterThan(1);
	expect(raised.every(([, y]) => y === 296)).toBe(true);
	expect(raised.some(([, , , , x]) => x === -72 - 22)).toBe(true);
	expect(raised.some(([, , , , x]) => x === 72 - 22)).toBe(true);
	expect(at(808)).toEqual([]);
	expect(at(805.25)).toEqual(raised);
	expect(at(804, true).length).toBeGreaterThan(1);
	expect(at(804.45, true)).toEqual(at(804, true));
});

it('leaves a skipped reader empty until its first incoming tray reaches the joint', () => {
	const launch = kitShifts.find((s) => s.key === 'kits/celebrity/2')!;
	const at = view(launch, 1, [2, 1, 4, 2, 1, 1, 0, 0, 2]);
	expect(at(802)).toEqual([]);
	expect(at(803.99)).toEqual([]);
	const joined = at(804);
	expect(joined).toHaveLength(1);
	expect(joined[0][1]).toBe(296);
	expect(at(802)).toEqual([]);
	expect(at(804)).toEqual(joined);
});

it('packs a saved result under Clone before moving it onto the joint, once', () => {
	const launch = kitShifts.find((s) => s.key === 'kits/celebrity/2')!;
	const pins = [2, 1, 2, 0, 1, 1, 0, 2, 0];
	const at = view(launch, 1, pins);
	const play = new Playback(launch, pins);
	const seam = play.receipt.marks.find((m) => m.handoff)!.at;
	expect(seam).toBe(824.5);
	const stroke = play.moduleTrace!.at(seam - 0.01).sockets[1].cargo!;
	expect(stroke.end).toBeCloseTo(play.pace.screenAt(seam));
	const halfway = play.pace.simulatedAt((stroke.start + stroke.end) / 2);
	const pressing = at(halfway);
	expect(pressing[0][1]).toBe(296);
	expect(pressing.slice(1)).toHaveLength(24);
	expect(pressing.slice(1).every(([, y]) => y === 224)).toBe(true);
	const joined = at(seam);
	expect(joined).toHaveLength(1);
	expect(joined[0][1]).toBe(224);
	expect(joined[0][4]).toBe(pressing[0][4]);
	expect(at(halfway)).toEqual(pressing);
});


it('raises overlapping arrivals independently, even at a pickup or closing boundary', () => {
	const launch = kitShifts.find((s) => s.key === 'kits/celebrity/1')!;
	const pins = [0, 0, 0, 0, 1, 0, 0, 0, 0];
	const ticket = (key: number, at: number, start = at): Mark => ({
		at, key, op: 'read', pad: 1, from: 0, text: 'read',
		readerWork: [{ source: 'filter', phase: 'prep', arrive: at, start, end: start + 0.5 }],
	});
	const marks = [ticket(0, 100), ticket(1, 100.25, 100.5), ticket(2, 101), ticket(0, 101.5)];
	const measure = () => ({ ...launch.measure(pins), marks, duration: 101.75, stops: [] });
	const at = view({ ...launch, measure }, 1, pins);
	expect(at(100)).toEqual([]);
	const first = at(100.25);
	expect(first).toHaveLength(1);
	expect(first[0][0]).toBe(0);
	expect(at(100.35).length).toBeGreaterThan(1);
	const next = at(100.5);
	expect(next).toHaveLength(1);
	expect(next[0][0]).toBe(44);
	expect(at(100.4999)).toEqual(next);
	expect(at(101)).toEqual([]);
	expect(at(101.25)[0][0]).toBe(88);
	expect(at(101.5)).toEqual([]);
	expect(at(101.75)).toEqual(first);
	expect(at(100.5)).toEqual(next);
});
