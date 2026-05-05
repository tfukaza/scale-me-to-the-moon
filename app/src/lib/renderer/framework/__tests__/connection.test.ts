import { describe, it, expect } from 'vitest';
import {
	orthogonalPath, straightPath, bezierPath, cubicBezierAt,
	drawRoundedPath, drawDashedPath, drawArrowhead,
	type ConnectionEnd,
} from '../connection-paths';
import type { Point } from '../../../game/polyline';

/**
 * Stub Graphics — records every draw call so we can assert geometry
 * without a real Pixi context.
 */
class StubGraphics {
	calls: Array<{ op: string; args: number[] }> = [];
	moveTo(x: number, y: number) { this.calls.push({ op: 'moveTo', args: [x, y] }); }
	lineTo(x: number, y: number) { this.calls.push({ op: 'lineTo', args: [x, y] }); }
	arcTo(x1: number, y1: number, x2: number, y2: number, r: number) {
		this.calls.push({ op: 'arcTo', args: [x1, y1, x2, y2, r] });
	}
	stroke() { this.calls.push({ op: 'stroke', args: [] }); }
	fill() { this.calls.push({ op: 'fill', args: [] }); }
	clear() { this.calls.length = 0; }
}

const e = (x: number, y: number, side: ConnectionEnd['side']): ConnectionEnd => ({ x, y, side });

describe('orthogonalPath', () => {
	it('returns a single straight segment when ports align horizontally', () => {
		const path = orthogonalPath(e(0, 100, 'right'), e(200, 100, 'left'));
		expect(path).toEqual([{ x: 0, y: 100 }, { x: 200, y: 100 }]);
	});

	it('returns a Z-shape through the midpoint when ports differ in Y', () => {
		const path = orthogonalPath(e(0, 0, 'right'), e(200, 100, 'left'));
		expect(path).toEqual([
			{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 },
		]);
	});

	it('returns an L-shape for horizontal→vertical port transitions', () => {
		const path = orthogonalPath(e(0, 0, 'right'), e(50, 100, 'top'));
		expect(path).toEqual([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 100 }]);
	});
});

describe('straightPath', () => {
	it('returns just the two endpoints', () => {
		const path = straightPath(e(10, 20, 'right'), e(50, 80, 'left'));
		expect(path).toEqual([{ x: 10, y: 20 }, { x: 50, y: 80 }]);
	});
});

describe('bezierPath', () => {
	it('starts at from and ends at to', () => {
		const path = bezierPath(e(0, 0, 'right'), e(100, 100, 'left'), 8);
		expect(path[0]).toEqual({ x: 0, y: 0 });
		expect(path[path.length - 1]).toEqual({ x: 100, y: 100 });
	});

	it('produces samples + 1 points', () => {
		const path = bezierPath(e(0, 0, 'right'), e(100, 0, 'left'), 12);
		expect(path.length).toBe(13);
	});

	it('curves perpendicular to port sides at each end', () => {
		// Right-side exit + left-side entry: at t=0, derivative should be horizontal.
		const path = bezierPath(e(0, 0, 'right'), e(200, 100, 'left'), 32);
		// Sample very close to start; should still be near y=0 (perpendicular to right side).
		const near = path[1];
		expect(Math.abs(near.y)).toBeLessThan(Math.abs(near.x));
	});
});

describe('cubicBezierAt', () => {
	it('matches endpoints at t=0 and t=1', () => {
		const p0 = { x: 0, y: 0 };
		const p1 = { x: 10, y: 50 };
		const p2 = { x: 90, y: 50 };
		const p3 = { x: 100, y: 0 };
		expect(cubicBezierAt(p0, p1, p2, p3, 0)).toEqual(p0);
		expect(cubicBezierAt(p0, p1, p2, p3, 1)).toEqual(p3);
	});
});

describe('drawRoundedPath', () => {
	it('emits a single moveTo + lineTo for a 2-point straight path', () => {
		const g = new StubGraphics();
		drawRoundedPath(g as any, [{ x: 0, y: 0 }, { x: 100, y: 0 }], 4);
		expect(g.calls.map((c) => c.op)).toEqual(['moveTo', 'lineTo']);
	});

	it('emits arcTo at every interior corner with the requested radius', () => {
		const g = new StubGraphics();
		// Z-shape: 4 points, 2 interior corners.
		drawRoundedPath(g as any, [
			{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 },
		], 8);
		const ops = g.calls.map((c) => c.op);
		// moveTo, then per corner: lineTo (entry), arcTo, then final lineTo (last point).
		expect(ops.filter((o) => o === 'arcTo').length).toBe(2);
		// All arcTo calls should use radius 8.
		for (const c of g.calls) {
			if (c.op === 'arcTo') expect(c.args[4]).toBe(8);
		}
	});

	it('clamps the corner radius to half the shortest adjacent segment', () => {
		const g = new StubGraphics();
		// Tight Z-shape: 5px segments — 8px requested radius must clamp to 2.5.
		drawRoundedPath(g as any, [
			{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 5 },
		], 8);
		for (const c of g.calls) {
			if (c.op === 'arcTo') expect(c.args[4]).toBeLessThanOrEqual(2.5);
		}
	});

	it('falls back to plain lineTo when cornerRadius=0', () => {
		const g = new StubGraphics();
		drawRoundedPath(g as any, [
			{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 },
		], 0);
		const ops = g.calls.map((c) => c.op);
		expect(ops).toEqual(['moveTo', 'lineTo', 'lineTo']);
	});
});

describe('drawDashedPath', () => {
	it('emits multiple moveTo/lineTo pairs along a long segment', () => {
		const g = new StubGraphics();
		drawDashedPath(g as any, [{ x: 0, y: 0 }, { x: 50, y: 0 }], 6, 4);
		// 50px segment with 6+4 step → 5 dashes.
		const moveCount = g.calls.filter((c) => c.op === 'moveTo').length;
		expect(moveCount).toBeGreaterThanOrEqual(5);
	});
});

describe('drawArrowhead', () => {
	it('produces a triangle with the tip at the given point', () => {
		const g = new StubGraphics();
		drawArrowhead(g as any, { x: 100, y: 0 }, 1, 0, 8);
		// First and last lineTo's tip should be at (100, 0).
		const moveTo = g.calls.find((c) => c.op === 'moveTo')!;
		expect(moveTo.args).toEqual([100, 0]);
		// 3 lineTos for the triangle path back to tip.
		expect(g.calls.filter((c) => c.op === 'lineTo').length).toBe(3);
	});
});

describe('Connection (high-level)', () => {
	// We can't easily construct a Pixi Container in node — but we CAN
	// import the module and verify its exports, then test pointAt math
	// via the path utilities directly. Real animation tests run via the
	// dev-server screenshot in the verification phase.

	it('orthogonal pointAt at t=0 returns from, t=1 returns to', async () => {
		const path: Point[] = orthogonalPath(e(0, 0, 'right'), e(200, 100, 'left'));
		const { interpolatePolyline } = await import('../../../game/polyline');
		expect(interpolatePolyline(path, 0)).toEqual({ x: 0, y: 0 });
		expect(interpolatePolyline(path, 1)).toEqual({ x: 200, y: 100 });
		// At t=0.5 we should be partway through the Z-shape (total length = 100+100+100=300, halfway = 150).
		const mid = interpolatePolyline(path, 0.5);
		expect(mid).toEqual({ x: 100, y: 50 });
	});
});
