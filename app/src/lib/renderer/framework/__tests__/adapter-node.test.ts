import { describe, it, expect } from 'vitest';
import {
	ringColorFor, arrowGlyph,
	RING_GREEN, RING_ORANGE, RING_RED,
	ADAPTER_RADIUS, ADAPTER_RING_RADIUS, ADAPTER_STROKE_WIDTH,
} from '../adapter-node';

// AdapterNode itself constructs Pixi Graphics/Text which need a DOM —
// avoid instantiating in node env. The adapter's rendering correctness
// is verified via dev-server screenshots; here we test the pure helpers
// that drive the visible behavior (ring color thresholds, arrow glyph).

describe('ringColorFor', () => {
	it('returns green for ratios under 60%', () => {
		expect(ringColorFor(0)).toBe(RING_GREEN);
		expect(ringColorFor(0.3)).toBe(RING_GREEN);
		expect(ringColorFor(0.59)).toBe(RING_GREEN);
	});

	it('returns orange for ratios in [60%, 90%)', () => {
		expect(ringColorFor(0.6)).toBe(RING_ORANGE);
		expect(ringColorFor(0.75)).toBe(RING_ORANGE);
		expect(ringColorFor(0.89)).toBe(RING_ORANGE);
	});

	it('returns red for ratios at 90% and above', () => {
		expect(ringColorFor(0.9)).toBe(RING_RED);
		expect(ringColorFor(0.99)).toBe(RING_RED);
		expect(ringColorFor(1)).toBe(RING_RED);
	});

	it('clamps out-of-range ratios into [0,1]', () => {
		expect(ringColorFor(-1)).toBe(RING_GREEN);
		expect(ringColorFor(2)).toBe(RING_RED);
		expect(ringColorFor(NaN as unknown as number)).toBe(RING_GREEN);
	});
});

describe('arrowGlyph', () => {
	it('uses the vertical arrow for the loopback variant', () => {
		expect(arrowGlyph('loopback')).toBe('↕');
	});

	it('uses the bidirectional arrow for boundary and inner-shared', () => {
		expect(arrowGlyph('boundary')).toBe('↔');
		expect(arrowGlyph('inner-shared')).toBe('↔');
	});
});

describe('exported visual constants', () => {
	it('match the standard adapter dimensions (matches boundary block today)', () => {
		expect(ADAPTER_RADIUS).toBe(26);
		expect(ADAPTER_STROKE_WIDTH).toBe(2);
		expect(ADAPTER_RING_RADIUS).toBe(32);
	});
});
