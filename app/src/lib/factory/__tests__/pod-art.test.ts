import { describe, expect, it } from 'vitest';
import { podArtUrls, podOpacity, podUrl } from '../pod-art';

describe('Pod lifecycle artwork', () => {
	it('advances the container loading strips with simulated startup progress', () => {
		const pod = { id: 1, revision: 1, workload: 'render', phase: 'starting', remaining: 5 } as const;
		const frames = Array.from({ length: 6 }, (_, i) => podUrl({ ...pod, startProgress: i / 5 }));
		expect(new Set(frames).size).toBe(6);
		expect(frames.every(frame => podArtUrls.includes(frame))).toBe(true);
		expect(frames).not.toContain(podUrl({ ...pod, phase: 'ready' }));
	});

	it('blinks while draining and holds a steady reduced-motion treatment', () => {
		expect(podOpacity('draining', 0, false)).toBe(1);
		expect(podOpacity('draining', 350, false)).toBeLessThan(0.2);
		expect(podOpacity('draining', 500, false)).toBe(1);
		expect(podOpacity('draining', 0, true)).toBe(podOpacity('draining', 350, true));
	});
});
