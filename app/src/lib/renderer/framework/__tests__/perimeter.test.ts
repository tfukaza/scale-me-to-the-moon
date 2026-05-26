import { describe, it, expect } from 'vitest';
import {
	projectOnPerimeter, sideAtPoint, oppositeSide, insetTowardInterior,
} from '../perimeter';

const RECT = { hw: 100, hh: 60 };

describe('projectOnPerimeter', () => {
	it('snaps an interior point to the closest edge (left)', () => {
		expect(projectOnPerimeter({ x: -90, y: 0 }, RECT)).toEqual({ x: -100, y: 0 });
	});
	it('snaps to the right edge', () => {
		expect(projectOnPerimeter({ x: 90, y: 10 }, RECT)).toEqual({ x: 100, y: 10 });
	});
	it('snaps to the top edge when closer than left/right', () => {
		expect(projectOnPerimeter({ x: 0, y: -50 }, RECT)).toEqual({ x: 0, y: -60 });
	});
	it('snaps to the bottom edge', () => {
		expect(projectOnPerimeter({ x: 10, y: 50 }, RECT)).toEqual({ x: 10, y: 60 });
	});
	it('clamps a point outside the rectangle before projecting', () => {
		// Far above and slightly right — should land on the top edge at x=80.
		expect(projectOnPerimeter({ x: 80, y: -500 }, RECT)).toEqual({ x: 80, y: -60 });
	});
	it('preserves the perpendicular coord when projecting onto a vertical edge', () => {
		expect(projectOnPerimeter({ x: 99, y: 25 }, RECT)).toEqual({ x: 100, y: 25 });
	});
});

describe('sideAtPoint', () => {
	it('identifies each edge', () => {
		expect(sideAtPoint({ x: -100, y: 30 }, RECT)).toBe('left');
		expect(sideAtPoint({ x: 100, y: -30 }, RECT)).toBe('right');
		expect(sideAtPoint({ x: 20, y: -60 }, RECT)).toBe('top');
		expect(sideAtPoint({ x: -10, y: 60 }, RECT)).toBe('bottom');
	});
	it('tolerates small floating-point drift', () => {
		expect(sideAtPoint({ x: -100.2, y: 0 }, RECT)).toBe('left');
	});
});

describe('oppositeSide', () => {
	it('flips horizontals and verticals', () => {
		expect(oppositeSide('left')).toBe('right');
		expect(oppositeSide('right')).toBe('left');
		expect(oppositeSide('top')).toBe('bottom');
		expect(oppositeSide('bottom')).toBe('top');
	});
});

describe('insetTowardInterior', () => {
	it('moves inward from each side by `inset` pixels', () => {
		expect(insetTowardInterior({ x: -100, y: 0 }, 'left', 26)).toEqual({ x: -74, y: 0 });
		expect(insetTowardInterior({ x: 100, y: 0 }, 'right', 26)).toEqual({ x: 74, y: 0 });
		expect(insetTowardInterior({ x: 0, y: -60 }, 'top', 26)).toEqual({ x: 0, y: -34 });
		expect(insetTowardInterior({ x: 0, y: 60 }, 'bottom', 26)).toEqual({ x: 0, y: 34 });
	});
});
