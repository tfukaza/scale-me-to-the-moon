import { describe, it, expect } from 'vitest';
import { pulseAlphaFor } from '../landmark-node';

// LandmarkNodeVisual itself instantiates Pixi Graphics/Text which need
// a DOM environment. The visible behavior is already covered by the
// dev-server screenshot suite. Here we test only the pure pulse-alpha
// calculation that drives glow visibility.

describe('pulseAlphaFor', () => {
	const PULSE_MS = 350;

	it('returns 1.0 at full remaining duration', () => {
		expect(pulseAlphaFor(PULSE_MS, PULSE_MS)).toBe(1);
	});

	it('returns 0 when no time remains', () => {
		expect(pulseAlphaFor(0, PULSE_MS)).toBe(0);
		expect(pulseAlphaFor(-50, PULSE_MS)).toBe(0);
	});

	it('linearly interpolates between 0 and 1', () => {
		expect(pulseAlphaFor(PULSE_MS / 2, PULSE_MS)).toBeCloseTo(0.5);
		expect(pulseAlphaFor(PULSE_MS / 4, PULSE_MS)).toBeCloseTo(0.25);
	});

	it('clamps to 1.0 even if remaining > total', () => {
		// Defensive: if a caller passes stale data, alpha should not exceed 1.
		expect(pulseAlphaFor(PULSE_MS * 2, PULSE_MS)).toBe(1);
	});

	it('returns 0 if total duration is 0 or negative', () => {
		expect(pulseAlphaFor(50, 0)).toBe(0);
		expect(pulseAlphaFor(50, -100)).toBe(0);
	});
});
