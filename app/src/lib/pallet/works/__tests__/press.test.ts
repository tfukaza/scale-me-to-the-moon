import { expect, it, vi } from 'vitest';
import type { Joint } from '../../../game/packet-mark';
import { joins } from '../join';
import { press } from '../press';
import { accepted, rejected, stops } from '../press.json';
import { coupled, seated, tags, turns } from '../joints.json';
import { ghosts } from '../parts.json';

const machine = {} as HTMLImageElement;
const parts = {} as HTMLImageElement;
const joints = {} as HTMLImageElement;
const source = (rect: number[]) => rect.slice(0, 4);

function draw(pair: Joint | undefined, progress: number) {
	const drawImage = vi.fn<(image: CanvasImageSource, ...args: number[]) => void>();
	press({ drawImage } as unknown as CanvasRenderingContext2D, machine, parts, joints, 0, 0, pair, progress);
	return drawImage.mock.calls.slice(1).map((c) => c.slice(1, 5));
}

it('turns each nozzle before the tank comes across, then seats the valve a pixel at a time', () => {
	const unloading = accepted.map((i) => stops[i]);
	const stroke = unloading.filter((s) => s.distance >= 0);
	expect(unloading.length).toBeGreaterThan(60);
	for (const [i, pose] of unloading.entries()) {
		if (i) expect(Math.abs(pose.gap - unloading[i - 1].gap)).toBeLessThanOrEqual(1);
		if (pose.gap < 12) expect(pose.flip).toBe(turns[0].length - 1);
	}
	for (const [key, row] of seated.entries()) {
		expect(coupled[key]).toEqual([14, 12, 8, 4, 1, 0].map((gap) => row[gap]));
		const heights = stroke.map((s) => row[s.distance][5]);
		expect(heights.at(-1)).toBeGreaterThan(heights[0]);
		for (const [i, h] of heights.entries()) if (i) expect([0, 1]).toContain(h - heights[i - 1]);
	}
});

it('leaves incompatible connectors apart, scrubs back to two inputs and clears idle holders', () => {
	const first = (key: number) => joins.run(joins.cards[0], [key, key], 7143).marks.find((m) => m.pair)!.pair!;
	const fit = first(2);
	const fault = first(0);
	expect(draw(undefined, -1)).toEqual([source(ghosts[4]), source(ghosts[2])]);
	expect(draw(fit, 1)).toEqual([source(coupled[fit.left][5])]);
	expect(draw(fit, 0)).toHaveLength(4);
	expect(draw(fit, 0.25)[1]).not.toEqual(draw(fit, 0)[1]);
	expect(draw(fit, 1)).toEqual([source(coupled[fit.left][5])]);
	for (const i of rejected) expect(stops[i].gap).toBeGreaterThanOrEqual(12);
	expect(draw(fault, 1).slice(-2)).toEqual([source(tags[fault.left]), source(tags[fault.right])]);
	expect(draw(fault, 1)).toEqual(draw(fault, 0));
});
