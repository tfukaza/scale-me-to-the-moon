import { expect, it } from 'vitest';
import { geometry } from '../floor';
import { loom } from '../loom';
import { leadPath } from '../platform-floor';
import { platformMount, platformsFor, routePin, toolAt } from '../platform';
import { matchAndAssemble } from '../kit-platform';
import { gradKits } from '../catalog';

it('uses the same mount geometry for cloned pallets and two-stage queries', () => {
	const first = gradKits[0].card;
	const [dock] = platformsFor(first);
	expect(dock.gate).toBe(4);
	expect(dock.bays.map((bay) => toolAt(bay, 1))).toEqual(['store', 'clone']);
	const renamed = {
		...matchAndAssemble,
		pads: matchAndAssemble.pads.map((pad) => ({ ...pad, name: '?' })),
		sockets: matchAndAssemble.sockets.map((s) => ({ ...s, title: '?' })),
	};
	const hosts = platformsFor(renamed);
	expect(hosts.map(({ bays }) => bays.map((b) => b.patch))).toEqual([
		[-1, -1],
		[6, 7],
		[8, 9],
	]);
	expect(hosts.map(({ bays }) => bays.map((b) => toolAt(b, renamed.start[b.index])))).toEqual([
		['router', 'router'],
		['filter', 'assemble'],
		['assemble', 'empty'],
	]);
});

it('keeps leads on the same projected axes as the floor in either direction', () => {
	for (const side of [-1, 1])
		for (const chain of [true, false]) {
			const lead = leadPath(0, 0, side, chain);
			expect(lead[0]).toEqual({ x: side * platformMount.spacing, y: platformMount.output });
			expect(lead.at(-1)).toEqual(chain ? { x: -side * 24, y: -17 } : { x: side * 12, y: 18 });
			for (let j = 1; j < lead.length; j++) {
				const p = lead[j],
					q = lead[j - 1];
				expect(12 * Math.abs(p.y - q.y)).toBe(7 * Math.abs(p.x - q.x));
			}
		}
});

it('fits both full platforms and their controls after resizing on fractional grids', () => {
	for (const dpr of [1, 1.25, 1.5, 1.875, 2, 2.625, 3]) {
		for (const width of [312, 384, 580, 733, 758, 970, 1180, 1380, 1760]) {
			const { b, positions, unit } = geometry(width, 844, dpr, 4, false, true, false, 480, true);
			expect(unit * dpr).toBeCloseTo(Math.round(unit * dpr));
			for (const { x, y } of positions.slice(2)) {
				expect(Math.min(x, b.w - x)).toBeGreaterThanOrEqual(128);
				expect(y).toBeGreaterThanOrEqual(101);
				expect((b.h - y - platformMount.label) * unit).toBeGreaterThanOrEqual(48);
			}
			const runs = loom(
				b.w,
				b.h,
				positions,
				[
					[0, 1],
					[1, 2],
					[1, 3],
				],
				new Set([2, 3]),
			);
			for (const path of runs) {
				expect(path.every((p) => p.x >= 0 && p.x <= b.w && p.y >= 0 && p.y < b.h)).toBe(true);
			}
		}
	}
});

it('disconnects individual dispatch fibers without removing the mounted Router', () => {
	expect([0, 1, 2, 3, 4].map((pin) => routePin(pin, 0))).toEqual([4, 2, 1, 3, 0]);
	expect([0, 1, 2, 3, 4].map((pin) => routePin(pin, 1))).toEqual([2, 4, 0, 3, 1]);
});
