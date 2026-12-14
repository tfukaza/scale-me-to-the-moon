import { describe, expect, it } from 'vitest';
import type { Point } from '../../game/polyline';
import { cableCurve, cableJackFacing, cablePieces, cableSheet, ethernetArt, jackSprite } from '../ethernet-jack';
import atlas from '../ethernet-loom.json';

function cuts(route: Point[]) {
	const list: number[][] = [];
	cablePieces(route, (...rect) => list.push(rect));
	return list;
}

describe('projected optical cable', () => {
	it('uses a separate native socket on each wall and a common sheet for route colours', () => {
		const anchor = { x: 0, y: 0 };
		for (const [x, y, start, end] of [
			[24, 14, 'right', 'left'], [-24, 14, 'bottom', 'top'],
			[24, -14, 'top', 'bottom'], [-24, -14, 'left', 'right'],
		] as const) {
			const pts = [anchor, anchor, { x, y }];
			expect(cableJackFacing(pts, false)).toBe(start);
			expect(cableJackFacing(pts, true)).toBe(end);
			for (const selected of [true, false]) expect(ethernetArt).toContain(jackSprite(start, selected));
		}
		expect(new Set(ethernetArt).size).toBe(9);
		expect(ethernetArt).toContain(cableSheet);
	});

	it('lays the pulse through the dropped centre of the hanging span', () => {
		const route = [{ x: 20, y: 40 }, { x: 68, y: 68 }];
		const { x, y, w, h, ox, oy, dip } = atlas.pieces.se48;
		expect(cuts(route)).toEqual([[x, y, w, h, 44 - ox, 54 - oy]]);
		const trace = cableCurve(route);
		expect(trace[0]).toEqual(route[0]);
		expect(trace).toContainEqual({ x: 44, y: 54 + dip });
		expect(trace.at(-1)).toEqual(route[1]);
	});

	it('rounds every elbow onto both tangents without changing the plug coordinates', () => {
		const tiles: Record<string, typeof atlas.pieces.se> = atlas.pieces;
		for (const x of [-1, 1]) for (const z of [-1, 1]) for (const radius of [3, 6, 12]) {
			const a = { x: 24 * x, y: 14 * x };
			const b = { x: 0, y: 0 };
			const c = { x: -radius * 2 * z, y: radius * 2 * z * 14 / 24 };
			const route = [a, b, c];
			const elbow = tiles[[x, z, radius].join(',')];
			expect(cuts(route)).toContainEqual([elbow.x, elbow.y, elbow.w, elbow.h, b.x - elbow.ox, b.y - elbow.oy]);
			const trace = cableCurve(route);
			expect(trace[0]).toEqual(a);
			expect(trace.at(-1)).toEqual(c);
			expect(trace).not.toContainEqual(b);
			expect(trace.some(p => p.x === radius * x && Math.abs(p.y - radius * x * 14 / 24) < 0.001)).toBe(true);
		}
	});

	it('uses the same native rectangles in either direction at non-tile lengths', () => {
		for (const width of [1, 3, 9, 24, 25, 47, 55, 172, 481]) {
			const line = [{ x: 30, y: 7 }, { x: 30 + width, y: 7 - Math.round(width * 14 / 24) }];
			const parts = cuts(line);
			expect(parts).toEqual(cuts(line.reverse()).reverse());
			for (const [sx, sy, w, h, x, y] of parts) {
				expect([sx, sy, w, h, x, y].every(Number.isInteger)).toBe(true);
				expect(Object.values(atlas.pieces).some(tile =>
					sx >= tile.x && sy >= tile.y && sx + w <= tile.x + tile.w && sy + h <= tile.y + tile.h)).toBe(true);
			}
		}
	});

	it('eases a narrow offset between parallel leads through one physical length', () => {
		const route = [{ x: 0, y: 0 }, { x: 24, y: 14 }, { x: 14, y: 20 }, { x: 38, y: 34 }];
		const { x, y, w, h, ox, oy } = atlas.pieces['se:-10'];
		const parts = cuts(route);
		expect(parts).toContainEqual([x, y, w, h, 24 - ox, 14 - oy]);
		const trace = cableCurve(route);
		expect(trace).not.toContainEqual(route[1]);
		expect(trace).not.toContainEqual(route[2]);
		expect(trace).toContainEqual({ x: 19, y: 14 + 5 * (14 / 24) + 2 });
		expect(cuts(route.reverse()).reverse()).toEqual(parts);
	});

	it('fits flat diagram rails, duplicates and a pair of short consecutive elbows', () => {
		const a = { x: 83, y: 170 }, b = { x: 205, y: 170 }, c = { x: 205, y: 134 }, d = { x: 271, y: 134 };
		const trace = cableCurve([a, b, c, d, d]);
		expect(trace[0]).toEqual(a);
		expect(trace.at(-1)).toEqual(d);
		expect(trace).toContainEqual({ x: 197, y: 170 });
		expect(trace).not.toContainEqual(b);
		expect(trace).not.toContainEqual(c);
		expect(cuts([a, a])).toEqual([]);
		expect(cableCurve([])).toEqual([]);
	});
});
