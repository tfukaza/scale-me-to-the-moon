import { expect, it } from 'vitest';
import { chamberSlot, landing, pocket } from '../vault';
import vault from '../vault.json';
import cache from '../edge.json';
import { levels } from '../levels';

// Projected cargo in the workshop is measured at the centre of the base.
// The floor's box sprite is registered seven pixels below that point.
const boxFoot = ([x, y]: number[]) => [x, y - 16 + 7];

it('keeps the carriage registered from the cable landing to either shelf in both directions', () => {
	for (const machine of ['primary', 'replica'] as const) {
		for (let slot = 0; slot < vault.pockets.length; slot++) {
			const poses = vault.positions.slice(slot * 37, slot * 37 + 37);
			expect(poses).toHaveLength(37);
			expect(boxFoot(poses[0].record)).toEqual(landing(machine, 0, 0));
			expect(boxFoot(poses[36].record)).toEqual(pocket(machine, 0, 0, slot));
			expect(poses[0].table).toEqual(poses[36].table);
			expect(poses[0].table[1] - poses[0].record[1]).toBe(6);
			for (let i = 1; i < poses.length; i++) {
				const [x, y] = poses[i].record,
					[a, b] = poses[i - 1].record;
				expect(Math.hypot(x - a, y - b)).toBeLessThanOrEqual(5);
			}
		}
	}
});
it('registers both cache pickups at their shelf and the same outgoing tray', () => {
	for (let i = 0; i < cache.slots.length; i++) {
		expect(boxFoot(cache.records[i * 13])).toEqual(pocket('edge', 0, 0, i));
		expect(boxFoot(cache.records[i * 13 + 12])).toEqual(landing('edge', 0, 0));
	}
});
it('has a visible pocket for every distinct record on each playable floor', () => {
	for (const level of levels) {
		const keys = new Set([...level.records, ...level.orders].map((r) => r.key));
		expect(keys.size, level.title).toBeLessThanOrEqual(Math.min(cache.slots.length, vault.pockets.length));
	}
});

it('seats the pivoting shoe at the tray and link port on both sides of a fetch', () => {
	for (const machine of ['edge', 'primary'] as const) {
		const i = machine === 'edge' ? 0 : 21;
		expect(boxFoot(cache.path[i])).toEqual(landing(machine, 0, 0));
		expect(boxFoot(cache.path[i + 20])).toEqual(chamberSlot(machine, 0, 0));
	}
});
