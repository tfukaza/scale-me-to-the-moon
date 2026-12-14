import { expect, it } from 'vitest';
import { LinkMotion } from '../link-motion';
import { cableSections } from '../ethernet-jack';
import type { FloorRoute } from '../floor-renderer';

const route: FloorRoute = {
	id: 'source>target',
	pts: [{ x: 0, y: 0 }, { x: 96, y: 56 }],
	length: 152,
	down: false,
	mismatch: '',
};

it('adds consecutive sections, gates traffic until plugged in, and retracts from the far end', () => {
	const wires = new LinkMotion();
	const update = (t: number, installed: boolean) => {
		wires.update(installed ? [route] : [], t, 0, false, true);
		return wires.leads.get(route.id)?.count ?? 0;
	};
	update(0, false);
	expect(update(5, true)).toBe(0);
	const first = update(90, true);
	expect(first).toBeGreaterThan(0);
	expect(wires.connected).toHaveLength(0);
	const last = update(450, true);
	expect(last).toBeGreaterThan(first);
	expect(wires.connected).toEqual([route]);
	expect(update(460, false)).toBe(last);
	expect(wires.connected).toHaveLength(0);
	const remaining = update(610, false);
	expect(remaining).toBeLessThan(last);
	expect(remaining).toBeGreaterThan(0);
	expect(update(615, true)).toBe(remaining);
	expect(update(1000, true)).toBe(last);
	update(1010, false);
	update(1600, false);
	expect(wires.leads.size).toBe(0);
	expect(wires.moving).toBe(false);
});

it('loads finished cables and preserves automatic progress through a pause and geometry change', () => {
	const wires = new LinkMotion();
	wires.update([route], 0, 0, false, false);
	expect(wires.connected).toEqual([route]);
	wires.update([], 10, 10, false, false);
	wires.update([], 120, 120, false, false);
	const partial = wires.leads.get(route.id)!.count;
	wires.update([], 1200, 120, false, true);
	expect(wires.leads.get(route.id)!.count).toBe(partial);
	wires.update([{ ...route, pts: [...route.pts].reverse() }], 1300, 130, false, false);
	expect(wires.leads.get(route.id)!.count).toBe(partial);
	wires.update([route], 1310, 140, true, true);
	expect(wires.connected).toEqual([route]);
	wires.update([], 1320, 150, true, true);
	expect(wires.leads.size).toBe(0);
});

it('cuts straight and sagging runs in travel order without changing the baked pixels', () => {
	for (const end of [{ x: 96, y: 56 }, { x: 0, y: 140 }, { x: 130, y: 0 }]) {
		const pts = [{ x: 0, y: 0 }, end];
		for (const path of [pts, [...pts].reverse()]) {
			const parts = cableSections(path);
			const coord = end.x ? 'x' : 'y';
			const direction = Math.sign(path[1][coord] - path[0][coord]);
			expect(parts.length).toBeGreaterThan(1);
			let edge = path[0][coord];
			for (const part of parts) {
				const span = end.x ? part.w : part.h;
				expect(part[coord] + (direction > 0 ? 0 : span)).toBe(edge);
				edge += direction * span;
			}
			expect(edge).toBe(path[1][coord]);
		}
	}
});
