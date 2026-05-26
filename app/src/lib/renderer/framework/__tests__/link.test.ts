import { describe, it, expect } from 'vitest';
import {
	computeLinkPath, isStraight, clockwiseOffsetToPathSigned,
} from '../link';

const L = 20;

describe('computeLinkPath — straight case (spec §2.4 Geometry #1)', () => {
	it('right-facing → left-facing along same y produces one straight segment', () => {
		const path = computeLinkPath(
			{ x: 100, y: 50 }, 'right',
			{ x: 200, y: 50 }, 'left',
			L,
		);
		expect(path).toEqual([{ x: 100, y: 50 }, { x: 200, y: 50 }]);
	});

	it('down-facing → up-facing along same x produces one straight segment', () => {
		const path = computeLinkPath(
			{ x: 50, y: 100 }, 'down',
			{ x: 50, y: 200 }, 'up',
			L,
		);
		expect(path).toEqual([{ x: 50, y: 100 }, { x: 50, y: 200 }]);
	});

	it('does NOT collapse to straight when adapters face away', () => {
		// dirA=right but partner is to the LEFT — facing AWAY, not straight.
		const path = computeLinkPath(
			{ x: 200, y: 50 }, 'right',
			{ x: 100, y: 50 }, 'left',
			L,
		);
		expect(path.length).toBeGreaterThan(2);
	});
});

describe('computeLinkPath — Z/S-bend (spec §2.4 Geometry #2)', () => {
	it('right ↔ left with y-offset produces a 3-segment Z (4 points)', () => {
		const path = computeLinkPath(
			{ x: 100, y: 50 }, 'right',
			{ x: 200, y: 80 }, 'left',
			L,
		);
		// Spec calls for two bends — single perpendicular run at the
		// midpoint of the parallel axis. midX = 150.
		expect(path).toEqual([
			{ x: 100, y: 50 },
			{ x: 150, y: 50 },
			{ x: 150, y: 80 },
			{ x: 200, y: 80 },
		]);
	});

	it('falls back to a stair-step when the partners are too close for a clean Z', () => {
		// posB.x - posA.x = 30 < 2*L (=40), so midX-based Z fails its
		// minimum-segment check and the path falls through to a longer
		// stair-step. Verify it's still orthogonal and starts/ends right.
		const path = computeLinkPath(
			{ x: 100, y: 50 }, 'right',
			{ x: 130, y: 80 }, 'left',
			L,
		);
		expect(path[0]).toEqual({ x: 100, y: 50 });
		expect(path[path.length - 1]).toEqual({ x: 130, y: 80 });
		expect(path.length).toBeGreaterThan(4);
		for (let i = 1; i < path.length; i++) {
			expect(path[i].x === path[i - 1].x || path[i].y === path[i - 1].y).toBe(true);
		}
	});
});

describe('computeLinkPath — U-turn (spec §2.4 Geometry #3)', () => {
	it('right ↔ right directly above produces 4 points (right-up-left, 3 segments)', () => {
		// Both adapters face right, B directly above A.
		const path = computeLinkPath(
			{ x: 100, y: 100 }, 'right',
			{ x: 100, y: 50 }, 'right',
			L,
		);
		// pA -> outA (right) -> outB (up) -> pB (left)
		expect(path).toEqual([
			{ x: 100, y: 100 },
			{ x: 120, y: 100 },
			{ x: 120, y: 50 },
			{ x: 100, y: 50 },
		]);
	});

	it('end segments respect minimum segment length', () => {
		const path = computeLinkPath(
			{ x: 100, y: 100 }, 'right',
			{ x: 100, y: 50 }, 'right',
			L,
		);
		const firstSeg = Math.hypot(path[1].x - path[0].x, path[1].y - path[0].y);
		const lastSeg = Math.hypot(
			path[path.length - 1].x - path[path.length - 2].x,
			path[path.length - 1].y - path[path.length - 2].y,
		);
		expect(firstSeg).toBeGreaterThanOrEqual(L);
		expect(lastSeg).toBeGreaterThanOrEqual(L);
	});
});

describe('computeLinkPath — compound U-turn + zigzag (spec §2.4 Geometry #4)', () => {
	it('right ↔ right with B to the left and slightly higher produces 5 segments', () => {
		const path = computeLinkPath(
			{ x: 100, y: 100 }, 'right',
			{ x: 50, y: 80 }, 'right',
			L,
		);
		// pA → outA → c1 → c2 → outB → pB = 6 points = 5 segments
		expect(path.length).toBe(6);
		expect(path[0]).toEqual({ x: 100, y: 100 });
		expect(path[1]).toEqual({ x: 120, y: 100 }); // outA (right L)
		expect(path[path.length - 1]).toEqual({ x: 50, y: 80 });
		// Orthogonal throughout
		for (let i = 1; i < path.length; i++) {
			expect(path[i].x === path[i - 1].x || path[i].y === path[i - 1].y).toBe(true);
		}
	});

	it('end segments still respect minimum segment length in compound case', () => {
		const path = computeLinkPath(
			{ x: 100, y: 100 }, 'right',
			{ x: 50, y: 80 }, 'right',
			L,
		);
		const firstSeg = Math.hypot(path[1].x - path[0].x, path[1].y - path[0].y);
		const lastSeg = Math.hypot(
			path[path.length - 1].x - path[path.length - 2].x,
			path[path.length - 1].y - path[path.length - 2].y,
		);
		expect(firstSeg).toBeGreaterThanOrEqual(L);
		expect(lastSeg).toBeGreaterThanOrEqual(L);
	});
});

describe('computeLinkPath — perpendicular axes (L-shape)', () => {
	it('right ↔ down with both directions toward partner produces a clean 2-segment L (3 points)', () => {
		// posA at (100,100) faces right; posB at (200,50) faces down.
		// dirA points toward posB on x; dirB points toward posA on y
		// (partner.y > self.y for dirB=down). Both toward → L.
		const path = computeLinkPath(
			{ x: 100, y: 100 }, 'right',
			{ x: 200, y: 50 }, 'down',
			L,
		);
		expect(path).toEqual([
			{ x: 100, y: 100 },
			{ x: 200, y: 100 },
			{ x: 200, y: 50 },
		]);
	});

	it('mixed-axes with one direction facing away falls back to a 4-segment detour', () => {
		// dirA=right, dirB=up, posB upper-right of posA. dirA toward, but
		// dirB faces up while posA is below posB → away. No L-shape.
		const path = computeLinkPath(
			{ x: 0, y: 100 }, 'right',
			{ x: 50, y: 0 }, 'up',
			L,
		);
		expect(path[0]).toEqual({ x: 0, y: 100 });
		expect(path[path.length - 1]).toEqual({ x: 50, y: 0 });
		expect(path.length).toBe(5); // posA, outA, corner, outB, posB
		// Last segment must move "down" in sampled direction — i.e. y
		// increasing — so the line approaches posB from above (matching
		// dirB=up: link extends up from B).
		const last = path[path.length - 1];
		const prev = path[path.length - 2];
		expect(prev.x).toBe(last.x);
		expect(prev.y).toBeLessThan(last.y);
	});
});

describe('isStraight', () => {
	it('detects facing horizontal pair', () => {
		expect(isStraight({ x: 0, y: 0 }, 'right', { x: 50, y: 0 }, 'left')).toBe(true);
	});
	it('rejects offset y', () => {
		expect(isStraight({ x: 0, y: 0 }, 'right', { x: 50, y: 5 }, 'left')).toBe(false);
	});
	it('rejects same-direction (not opposite)', () => {
		expect(isStraight({ x: 0, y: 0 }, 'right', { x: 50, y: 0 }, 'right')).toBe(false);
	});
	it('rejects perpendicular axes', () => {
		expect(isStraight({ x: 0, y: 0 }, 'right', { x: 50, y: 0 }, 'down')).toBe(false);
	});
	it('rejects opposite direction but partner on the wrong side', () => {
		// dirA=right, partner is to the LEFT of A — facing away, not straight.
		expect(isStraight({ x: 50, y: 0 }, 'right', { x: 0, y: 0 }, 'left')).toBe(false);
	});
});

describe('clockwiseOffsetToPathSigned', () => {
	it('flips sign when the reference adapter is at the start vs the end of the path', () => {
		const atStart = clockwiseOffsetToPathSigned(3, 'right', true);
		const atEnd = clockwiseOffsetToPathSigned(3, 'right', false);
		expect(atStart).toBe(-atEnd);
	});

	it('positive clockwise offset from a right-facing start adapter shifts the path "down" in screen coords', () => {
		// `offsetPolyline`'s sign convention: positive = LEFT of travel
		// direction. Travel direction at the start is `right`; left of
		// right is up. We want clockwise (positive) = down, so we should
		// pass a NEGATIVE offset to offsetPolyline. Verify the helper
		// negates the input.
		expect(clockwiseOffsetToPathSigned(3, 'right', true)).toBe(-3);
	});
});
