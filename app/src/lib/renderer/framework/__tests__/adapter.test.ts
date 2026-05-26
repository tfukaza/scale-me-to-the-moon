import { describe, it, expect } from 'vitest';
import { Adapter, cardinalToward } from '../adapter';

describe('cardinalToward', () => {
	it('picks the dominant horizontal axis', () => {
		expect(cardinalToward({ x: 0, y: 0 }, { x: 100, y: 10 })).toBe('right');
		expect(cardinalToward({ x: 0, y: 0 }, { x: -100, y: -10 })).toBe('left');
	});
	it('picks the dominant vertical axis', () => {
		expect(cardinalToward({ x: 0, y: 0 }, { x: 5, y: 100 })).toBe('down');
		expect(cardinalToward({ x: 0, y: 0 }, { x: -5, y: -100 })).toBe('up');
	});
	it('ties favour horizontal', () => {
		expect(cardinalToward({ x: 0, y: 0 }, { x: 50, y: 50 })).toBe('right');
		expect(cardinalToward({ x: 0, y: 0 }, { x: -50, y: -50 })).toBe('left');
	});
	it('handles zero (degenerate) by returning right', () => {
		expect(cardinalToward({ x: 0, y: 0 }, { x: 0, y: 0 })).toBe('right');
	});
});

describe('Adapter — defaults', () => {
	it('non-relay defaults to direction=right', () => {
		const a = new Adapter();
		expect(a.direction).toBe('right');
		expect(a.isRelay).toBe(false);
	});

	it('relay defaults to direction=auto', () => {
		const a = new Adapter({ isRelay: true });
		expect(a.direction).toBe('auto');
		expect(a.isRelay).toBe(true);
	});

	it('respects explicit direction even with isRelay', () => {
		const a = new Adapter({ isRelay: true, direction: 'down' });
		expect(a.direction).toBe('down');
	});

	it('default centerPoint is the origin', () => {
		const a = new Adapter();
		expect(a.centerPoint).toEqual({ x: 0, y: 0 });
	});

	it('default hit-radius', () => {
		const a = new Adapter();
		expect(a.hitRadius).toBe(12);
	});

	it('respects explicit hit-radius', () => {
		const a = new Adapter({ hitRadius: 30 });
		expect(a.hitRadius).toBe(30);
	});
});

describe('Adapter — resolveDirectionFor', () => {
	it('returns the preconfigured direction unchanged when not auto', () => {
		const a = new Adapter({ direction: 'left' });
		// No canvas attached, but for non-auto direction worldPos isn't consulted.
		expect(a.resolveDirectionFor({ x: 100, y: 0 })).toBe('left');
	});

	it("returns 'right' fallback for auto when no canvas is attached", () => {
		const a = new Adapter({ direction: 'auto' });
		expect(a.resolveDirectionFor({ x: 100, y: 0 })).toBe('right');
	});
});
