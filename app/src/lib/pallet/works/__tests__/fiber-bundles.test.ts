import { expect, it } from 'vitest';
import { cablePieces } from '../../../factory/ethernet-jack';
import { raisedCable } from '../../../factory/floor-cable';
import type { Point } from '../../../game/polyline';
import { cableSamples, fiber, type FiberRun } from '../../fiber';
import { fiberColors, fiberPitch, planFibers } from '../fiber-bundles';
import { crossingOrder } from '../fiber-depth';

const [teal, blue, copper] = fiberColors;
const run = [{ x: 0, y: 60 }, { x: 96, y: 4 }];

function bank(routes: Point[][], colors: string[], ids?: number[]) {
	const { paths } = planFibers(routes, colors, ids);
	return paths.map(path => {
		if (!('pts' in path)) throw Error('Missing shared lane');
		return path;
	});
}

function section(paths: FiberRun[], x: number) {
	return paths.map(({ pts }) => cableSamples(pts).find(p => p.x === x)?.y);
}

it('uses a complete native jacket on each of the 1,092 ordered finishes', () => {
	let cases = 0;
	for (let n = 1; n <= 6; n++) {
		for (let code = 0; code < 3 ** n; code++) {
			const dyes = Array.from({ length: n }, (_, i) => fiberColors[Math.floor(code / 3 ** i) % 3]);
			const routes = dyes.map(() => run);
			if (n === 1) expect(planFibers(routes, dyes).paths[0]).toBe(run);
			else {
				const paths = bank(routes, dyes);
				// The registered atlas source and target rectangles must match
				// pixel for pixel even where two successive dyes are identical.
				const pieces = paths.map(path => {
					const stamps: number[][] = [];
					cablePieces(path.mounts, (...args) => stamps.push(args), true);
					return stamps;
				});
				const fits = pieces.every((stamps, i) => stamps.length === pieces[0].length &&
					stamps.every((stamp, k) => stamp.every((n, j) => n === pieces[0][k][j] + (j === 5 ? i * 7 : 0))));
				expect(fits && pieces[0].length > 0).toBe(true);
			}
			cases++;
		}
	}
	expect(cases).toBe(1092);
});

it('holds the same physical lane for reversed fibers and a reordered receipt', () => {
	const reversed = run.toReversed();
	const a = bank([run, reversed, run], [teal, blue, copper], [8, 9, 2]);
	const b = bank([reversed, run, reversed], [copper, blue, teal], [2, 9, 8]);
	const y = a[2].mounts[0].y;
	expect(a[0].mounts[0].y).toBe(y + fiberPitch);
	expect(a[1].mounts[1].y).toBe(y + 2 * fiberPitch);
	for (const [i, path] of a.entries())
		expect(b[2 - i].pts).toEqual(path.pts.toReversed());
});

it('carries six enamel jackets around a shared elbow without pinching', () => {
	const bend = [run[0], run[1], { x: 192, y: 60 }];
	const jackets = [teal, blue, copper, copper, teal, blue];
	const paths = bank(jackets.map(() => bend), jackets);
	for (const x of [90, 93, 96, 99, 102]) {
		const lanes = section(paths, x);
		expect(lanes).toEqual(jackets.map((_, i) => lanes[0]! + i * 7));
	}
});

it('retains each through line across a split and the same fixed jacks at both walls', () => {
	const left = { x: 24, y: 46 }, right = { x: 72, y: 18 };
	const path = [{ x: 0, y: 32 }, left, right, { x: 48, y: 4 }];
	const short = [{ x: 84, y: 39 }, { x: 60, y: 25 }, right, { x: 96, y: 32 }];
	const routes = [run, path, short];
	const paths = bank(routes, [teal, teal, copper]);
	for (const [i, p] of paths.entries()) {
		const expected = raisedCable(routes[i]).mounts;
		expect([p.mounts[0], p.mounts.at(-1)]).toEqual([expected[0], expected.at(-1)]);
	}
	expect(paths[0].mounts).toEqual(raisedCable(run).mounts);
	const signal = fiber({} as CanvasRenderingContext2D, {}, teal, paths[0]);
	for (const x of [12, 36, 60, 66, 72, 84])
		expect(signal.branch.some(p => p.x === x && Math.abs(p.y - (52 - x * 7 / 12)) <= 1)).toBe(true);
});

it('leaves a full lane between adjacent crowded half-tile racks', () => {
	const neighbor = run.map(p => ({ ...p, y: p.y + 14 }));
	const paths = bank([run, run, run, neighbor, neighbor, neighbor, neighbor],
		[teal, copper, blue, teal, blue, copper, blue]);
	const lanes = section(paths, 48);
	expect(lanes).toEqual(paths.map((_, i) => lanes[0]! + i * 7));
});

it('keeps perpendicular runs and unassigned paths out of neighboring racks', () => {
	const crossing = [{ x: 0, y: 4 }, { x: 96, y: 60 }];
	const plan = planFibers([run, crossing, run, run], [blue, teal, undefined, copper]);
	expect(plan.paths[1]).toBe(crossing);
	expect(plan.paths[2]).toBe(run);
	expect(plan.paths[0]).not.toBe(run);
	expect(plan.paths[3]).not.toBe(run);
});

it('swaps foreground locally when the same two fibers cross again after a bend', () => {
	const upper = [{ x: 0, y: 4 }, { x: 96, y: 60 }, { x: 192, y: 4 }];
	const lower = [{ x: 0, y: 60 }, { x: 96, y: 4 }, { x: 192, y: 60 }];
	const expected = [
		{ x: 48, y: 24, front: 34, rear: 12 },
		{ x: 144, y: 24, front: 12, rear: 34 },
	];
	expect(crossingOrder([upper, lower], [34, 12])).toEqual(expected);
	expect(crossingOrder([lower.toReversed(), upper.toReversed()], [12, 34]).sort((a, b) => a.x - b.x)).toEqual(expected);
	expect(crossingOrder([upper, upper.toReversed()], [34, 12])).toEqual([]);
});
