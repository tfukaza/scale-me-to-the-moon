import { describe, it, expect } from 'vitest';
import { queueColorFor, QUEUE_BUFFER_WIDTH, QUEUE_BUFFER_HEIGHT } from '../queue-buffer-node';

describe('queueColorFor', () => {
	it('returns green under 60% load', () => {
		expect(queueColorFor(0)).toBe(0x16a34a);
		expect(queueColorFor(0.3)).toBe(0x16a34a);
		expect(queueColorFor(0.59)).toBe(0x16a34a);
	});

	it('returns orange between 60% and 89%', () => {
		expect(queueColorFor(0.6)).toBe(0xf97316);
		expect(queueColorFor(0.85)).toBe(0xf97316);
		expect(queueColorFor(0.89)).toBe(0xf97316);
	});

	it('returns red at 90% and above', () => {
		expect(queueColorFor(0.9)).toBe(0xef4444);
		expect(queueColorFor(0.99)).toBe(0xef4444);
		expect(queueColorFor(1)).toBe(0xef4444);
	});

	it('clamps out-of-range ratios into [0,1]', () => {
		expect(queueColorFor(-1)).toBe(0x16a34a);
		expect(queueColorFor(2)).toBe(0xef4444);
	});
});

describe('QUEUE_BUFFER dimensions', () => {
	it('match the constants used by ProcessRenderer', () => {
		expect(QUEUE_BUFFER_WIDTH).toBe(50);
		expect(QUEUE_BUFFER_HEIGHT).toBe(38);
	});
});
