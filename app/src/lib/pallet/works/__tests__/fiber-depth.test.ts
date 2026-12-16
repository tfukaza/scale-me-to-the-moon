import { expect, it } from 'vitest';
import { crossingOrder } from '../fiber-depth';
import { fiberColors, planFibers } from '../fiber-bundles';

const falling = [{ x: 32, y: 32 }, { x: 128, y: 88 }];
const rising = [{ x: 32, y: 88 }, { x: 128, y: 32 }];

it('locates all 36 overpasses between two full-width six-fiber racks', () => {
	const ids = Array.from({ length: 12 }, (_, i) => i);
	const { paths } = planFibers(ids.map(i => i < 6 ? falling : rising),
		ids.map(i => fiberColors[i % 3]), ids);
	const crossings = crossingOrder(paths, ids);
	expect(crossings).toHaveLength(36);
	expect(new Set(crossings.map(p => p.x + ',' + p.y)).size).toBe(36);
	expect(crossings.every(p => p.front < 6 && p.rear >= 6)).toBe(true);
	expect(crossings.some(p => p.x === 50)).toBe(true);
	expect(crossings.some(p => p.x === 110)).toBe(true);
});

it('separates plugs and opposing traffic from a real crossing between the grid points', () => {
	const branch = [falling[1], { x: 152, y: 74 }];
	const offset = rising.map(p => ({ x: p.x, y: p.y + 7 }));
	expect(crossingOrder([falling, branch, falling.toReversed()], [0, 1, 2])).toEqual([]);
	expect(crossingOrder([falling, offset], [1, 2])).toEqual([{ x: 86, y: 56, front: 1, rear: 2 }]);
});
