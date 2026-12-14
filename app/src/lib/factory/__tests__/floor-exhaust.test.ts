import { describe, expect, it } from 'vitest';
import { Exhaust, warning } from '../floor-exhaust';
import type { FloorNode } from '../floor-renderer';
import { machineSprite } from '../machine-sprites';

function machine(): FloorNode {
	return { id: 'cache', kind: 'cache', x: 20, y: 40, sprite: machineSprite('cache', 3), active: true };
}

describe('vent effects', () => {
	it('uses measured pressure, keeping successful work clean', () => {
		const fx = new Exhaust(), node = machine();
		const visible = () => fx.stamps.filter(s => s.cell >= 0).map(s => Math.floor(s.cell / 8));
		fx.update(node, 6, 20, 40, 0, false);
		expect(visible()).toEqual([]);
		for (const [i, status] of ['Queued', 'Throttled', 'Saturated'].entries()) {
			node.pressure = warning(status);
			fx.update(node, 12, 20, 40, 30 + i, true);
			expect(visible()).toEqual(i === 2 ? [2, 3] : [i]);
		}
		expect(warning('Refusing connections')).toBe('critical');
		expect(warning('Offline')).toBeUndefined();
		node.pressure = warning('Ready');
		fx.update(node, 0, 20, 40, 35, true);
		expect(visible()).toEqual([]);
	});

	it('leaves released smoke behind, tracks fire at the seam and recovers without allocating more stamps', () => {
		const fx = new Exhaust(), node = machine(), pool = fx.stamps.slice();
		node.pressure = 'critical';
		fx.update(node, 12, 20, 40, 0, false);
		const { x, y } = pool[0];
		fx.update(node, 12, 24, 40, 220, false);
		expect(pool[0]).toMatchObject({ x, y, cell: 18 });
		expect(pool[4].x).toBe(x + 4);
		for (let t = 250; t <= 5000; t += 250) fx.update(node, 13, 24, 40, t, false);
		expect(fx.stamps).toHaveLength(5);
		pool.forEach((p, i) => expect(fx.stamps[i]).toBe(p));
		node.pressure = undefined;
		fx.update(node, 0, 20, 40, 5010, false);
		expect(pool[4].cell).toBe(-1);
		expect(pool[0].cell).toBeGreaterThanOrEqual(0);
		fx.update(node, 0, 20, 40, 5900, false);
		expect(pool.every(p => p.cell < 0)).toBe(true);
	});

	it('clears stale stamps after a rewind', () => {
		const fx = new Exhaust(), node = machine();
		node.pressure = 'critical';
		fx.update(node, 16, 0, 0, 1000, false);
		expect(fx.stamps[4].cell).toBe(-1);
		node.pressure = undefined;
		fx.update(node, 0, 0, 0, 0, false);
		expect(fx.stamps.every(p => p.cell < 0)).toBe(true);
	});
});
