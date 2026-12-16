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
