import { describe, expect, it } from 'vitest';
import { cranePose } from '../lunar-crane';
import { poses, paths } from '../lunar-crane.json';

describe('crane modem', () => {
	it('holds at rest, raises the boom, dwells and returns through the same poses', () => {
		const seen = new Set<number>();
		let prior = 0;
		for (let t = 0; t <= 6800; t += 16) {
			const pose = cranePose(t, false);
			expect(Math.abs(pose - prior)).toBeLessThanOrEqual(1);
			if (t < 450 || t >= 4200) expect(pose).toBe(0);
			if (t >= 1850 && t <= 2350) expect(pose).toBe(poses - 1);
			seen.add(pose);
			prior = pose;
		}
		expect(seen.size).toBe(poses);
		expect(cranePose(6800 + 1250, false)).toBe(cranePose(1250, false));
		expect(cranePose(2000, true)).toBe(0);
	});
	it('keeps the drum end and the long drop registered while the sheave travels', () => {
		const apex = (path: number[]) => Math.min(...path.filter((_, i) => i % 2 === 1));
		const reach = paths.map(path => Math.min(...path.slice(0, 150).filter((_, i) => i % 2 === 0)));
		expect(Math.max(...reach) - Math.min(...reach)).toBeGreaterThan(12);
		expect(Math.max(...paths.map(apex)) - Math.min(...paths.map(apex))).toBeGreaterThan(20);
		for (const path of paths) {
			expect(Math.abs(path[0] - paths[0][0])).toBeLessThanOrEqual(3);
			expect(path[path.length - 2]).toBe(paths[0][paths[0].length - 2]);
		}
	});
});
