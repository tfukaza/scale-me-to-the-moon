import { describe, expect, it } from 'vitest';
import { AnimationFrames, animationFps } from '../animation-frames';

describe('shared animation cadence', () => {
	it.each([30, 50, 60, 75, 90, 120, 144, 165])('samples the same poses on a %i Hz screen', (hz) => {
		const frames = new AnimationFrames();
		const shown: number[] = [];
		for (let i = 0; i <= hz * 4; i++) {
			// Some browsers report only integer milliseconds.
			const at = frames.sample(Math.round((1000 * i) / hz));
			if (at !== undefined) shown.push(at);
		}
		expect(animationFps).toBe(30);
		expect(shown).toEqual(Array.from({ length: 121 }, (_, i) => (i * 1000) / 30));
	});

	it('keeps surfaces on the same grid even when art loads on different refreshes', () => {
		const floor = new AnimationFrames();
		const packets = new AnimationFrames();
		expect(floor.sample(7)).toBe(0);
		expect(floor.sample(33.3)).toBeCloseTo(1000 / 30);
		expect(packets.sample(55)).toBeCloseTo(1000 / 30);
		expect(packets.elapsedMs).toBe(0);
		for (const time of [60, 67, 75, 88, 100, 100.01, 127, 134]) {
			expect(floor.sample(time)).toBe(packets.sample(time));
		}
	});

	it('skips missed frames and preserves elapsed time on slower displays', () => {
		const frames = new AnimationFrames();
		let elapsed = 0;
		for (let i = 0; i <= 24; i++) {
			expect(frames.sample((i * 1000) / 24)).toBeDefined();
			elapsed += frames.elapsedMs;
		}
		expect(elapsed).toBeCloseTo(1000);
		expect(frames.sample(1005)).toBeUndefined();
		expect(frames.sample(1099)).toBeCloseTo(1066.667);
		expect(frames.elapsedMs).toBeCloseTo(2000 / 30);
		expect(frames.sample(1099)).toBeUndefined();
	});
});
