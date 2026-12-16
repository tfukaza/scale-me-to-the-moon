import { expect, it } from 'vitest';
import { raisedCable } from '../../../factory/floor-cable';
import { fiber } from '../../fiber';
import { fiberShade } from '../../fiber-material';
import { fiberColors, planFibers } from '../fiber-bundles';
import { crossingOrder } from '../fiber-depth';

const [teal, blue, copper] = fiberColors;
const run = [{ x: 0, y: 60 }, { x: 96, y: 4 }];
type Plan = ReturnType<typeof planFibers>;

// Read back the painted cross section, after all strands have been installed.
// Equal colors separated by a shaded edge must stay separately countable.
function section(plan: Plan, x: number) {
	const pixels = new Map<number, string>();
	const pen = {
		fillStyle: '',
		fillRect(left: number, y: number, width: number, height: number) {
			if (x < left || x >= left + width) return;
			for (let i = y; i < y + height; i++) pixels.set(i, this.fillStyle);
		},
	};
	plan.paint(pen as CanvasRenderingContext2D, {});
	const faces = fiberColors.map(color => fiberShade(color, 0.82));
	return [...pixels].sort(([a], [b]) => a - b)
		.filter(([, color]) => faces.includes(color))
		.map(([y, color]) => ({ y, color: fiberColors[faces.indexOf(color)] }));
}

it('retains the ordered jackets of all 1,092 one-to-six-strand combinations', () => {
	let cases = 0;
	for (let n = 1; n <= 6; n++) {
		for (let code = 0; code < 3 ** n; code++) {
			const jackets = Array.from({ length: n }, (_, i) => fiberColors[Math.floor(code / 3 ** i) % 3]);
			const plan = planFibers(jackets.map(() => run), jackets);
			if (n === 1) expect(plan.paths[0]).toBe(run); // native single
			else expect(section(plan, 48).map(t => t.color)).toEqual(jackets);
			cases++;
		}
	}
	expect(cases).toBe(1092);
});

it('holds the same physical lane for reversed fibers and a reordered receipt', () => {
	const reversed = run.toReversed();
	const a = planFibers([run, reversed, run], [teal, blue, copper], [8, 9, 2]);
	const b = planFibers([reversed, run, reversed], [copper, blue, teal], [2, 9, 8]);
	expect(section(a, 48).map(t => t.color)).toEqual([copper, teal, blue]);
	expect(section(b, 48)).toEqual(section(a, 48));
	for (const [i, path] of a.paths.entries()) {
		if (!('pts' in path)) throw Error('Missing shared lane');
		expect(path.mounts).toEqual(raisedCable(i === 1 ? reversed : run).mounts);
		const other = b.paths[2 - i];
		if (!('pts' in other)) throw Error('Missing reversed lane');
		const pixel = ({ x, y }: { x: number; y: number }) => [Math.round(x), Math.round(y)];
		expect(other.pts.map(pixel)).toEqual(path.pts.toReversed().map(pixel));
	}
});

it('carries all lanes around a shared elbow without pinching to one color', () => {
	const bend = [run[0], run[1], { x: 192, y: 60 }];
	const jackets = [teal, blue, copper, copper, teal, blue];
	const plan = planFibers(jackets.map(() => bend), jackets);
	for (const x of [90, 93, 96, 99, 102])
		expect(section(plan, x).map(t => t.color)).toEqual(jackets);
});

it('follows each jacket through a join and split, including duplicate dyes and a short overlap', () => {
	const left = { x: 24, y: 46 }, right = { x: 72, y: 18 };
	const plan = planFibers([run, [left, right], [right, { x: 60, y: 25 }]], [teal, teal, copper]);
	expect(section(plan, 12)).toEqual([]);
	expect(section(plan, 36).map(t => t.color)).toEqual([teal, teal]);
	const full = section(plan, 66);
	expect(full.map(t => t.color)).toEqual([teal, teal, copper]);
	for (const [k, path] of plan.paths.entries()) {
		const cable = fiber({} as CanvasRenderingContext2D, {}, '', path);
		expect(cable.branch).toContainEqual({ x: 66, y: full[k].y });
	}
	expect(section(plan, 84)).toEqual([]);
});

it('keeps a crossing, a cut or a preview out of neighboring sleeves', () => {
	const crossing = [{ x: 0, y: 4 }, { x: 96, y: 60 }];
	const plan = planFibers([run, crossing, run, run], [blue, teal, undefined, copper]);
	expect(plan.paths[1]).toBe(crossing);
	expect(plan.paths[2]).toBe(run);
	expect(section(plan, 48).map(t => t.color)).toEqual([blue, copper]);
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
