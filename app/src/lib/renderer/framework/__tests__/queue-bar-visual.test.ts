import { describe, it, expect } from 'vitest';
import { queueBarColorFor } from '../queue-bar-visual';

describe('queueBarColorFor', () => {
	it('returns the dark fill color under 50% load', () => {
		expect(queueBarColorFor(0)).toBe(0x1b2332);
		expect(queueBarColorFor(0.4)).toBe(0x1b2332);
		expect(queueBarColorFor(0.5)).toBe(0x1b2332);
	});

	it('returns the warn (orange) color between 50% and 80%', () => {
		expect(queueBarColorFor(0.51)).toBe(0xe16f24);
		expect(queueBarColorFor(0.7)).toBe(0xe16f24);
		expect(queueBarColorFor(0.8)).toBe(0xe16f24);
	});

	it('returns the full (red) color above 80%', () => {
		expect(queueBarColorFor(0.81)).toBe(0xe5534b);
		expect(queueBarColorFor(0.95)).toBe(0xe5534b);
		expect(queueBarColorFor(1)).toBe(0xe5534b);
	});
});
