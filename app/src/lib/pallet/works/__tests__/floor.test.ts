import { expect, it, vi } from 'vitest';
import { geometry, waitingStack } from '../floor';
import type { Mark } from '../types';

it('stacks a shallow read tray between a write carton and an unclassified parcel', () => {
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const pen: Pick<CanvasRenderingContext2D, 'drawImage'> = { drawImage };
	const wait: Mark = { pad: 2, at: 10, until: 30, op: 'wait', key: 1, text: '' };
	waitingStack(pen as CanvasRenderingContext2D, 100, 100, [
		{ ...wait, waitingFor: 'write' },
		{ ...wait, waitingFor: 'read' },
		wait,
		{ ...wait, waitingFor: 'read' },
	]);
	// Same address, distinct atlas rows. The fourth wait is behind the visible stack.
	expect(drawImage.mock.calls.map(([, column, row, , , , y]) => [column, row, y])).toEqual([
		[44, 224, 65],
		[44, 260, 55],
		[44, 224, 47],
	]);
});

it.each([
	[320, 720, 2],
	[320, 720, 1.875],
	[390, 844, 1.5],
])('reserves phone layout for controls at %i CSS pixels and %i height, DPR %f', (width, height, dpr) => {
	for (const count of [5, 6]) {
		const { b, positions, unit } = geometry(width, height, dpr, count, false, true);
		// Native artwork alone would select the wide layout at these densities.
		expect(b.w).toBeGreaterThanOrEqual(578);
		expect(b.compact).toBe(true);
		expect(unit * dpr).toBeCloseTo(1);
		for (const { x, y } of positions) {
			expect(Math.min(x, b.w - x) * unit).toBeGreaterThanOrEqual(55.5);
			expect((b.h - y - 37) * unit).toBeGreaterThanOrEqual(70);
		}
	}
});

it('retains wide layout when both controls and artwork fit', () => {
	expect(geometry(1280, 900, 1.25, 6, false, true).b.compact).toBe(false);
});

it('reserves the module deck on a laptop without scaling the floor or clipping sockets', () => {
	const room = 458;
	const { b, unit, positions } = geometry(1280, 810, 1.25, 3, false, true, false, room);
	expect(unit).toBe(geometry(1280, 810, 1.25, 3, false, true).unit);
	expect(b.h * unit).toBeLessThanOrEqual(room + 5 * unit);
	for (const { y } of positions) {
		expect(y).toBeGreaterThanOrEqual(135);
		expect((b.h - y - 37) * unit).toBeGreaterThanOrEqual(70);
	}
});

it('registers every footprint to the same projected half-tile grid as the floor', () => {
	for (const [width, height, dpr] of [
		[312, 668, 1.875], [390, 844, 2.625], [770, 740, 1.5], [1280, 810, 1.25], [1536, 960, 2],
	]) {
		for (const [count, platforms, processors] of [
			[2, false], [3, true], [4, 'stamps'], [4, true], [5, false], [5, false, true], [6, true], [6, false],
		] as const) {
			const { b, positions } = geometry(width, height, dpr, count, false, true, false, 500, platforms, [1, 3], processors);
			for (const { x, y } of positions) {
				const dx = (x - Math.round(b.w / 2)) / 24;
				const dy = (y - 16 - Math.round(b.h / 2)) / 14;
				expect(Number.isInteger(dx + dy) && Number.isInteger(dy - dx)).toBe(true);
			}
			if (processors) {
				const hosts = [positions[1], positions[3], positions[4]];
				const sameRow = hosts.every((p) => p.y === hosts[0].y);
				const sameColumn = hosts.every((p) => p.x === hosts[0].x);
				expect(sameRow || sameColumn).toBe(true);
			}
		}
	}
});
