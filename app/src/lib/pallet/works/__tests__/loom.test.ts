import { expect, it } from 'vitest';
import { loom } from '../loom';
import { geometry } from '../floor';
for (const [w, h, dpr] of [
	[320, 658, 2],
	[360, 740, 2.75],
	[390, 844, 2.625],
	[390, 844, 3],
	[640, 480, 1],
	[1280, 910, 1.25],
	[1440, 1024, 2],
])
	it('keeps fiber on the deck at ' + w + ' DPR ' + dpr, () => {
		for (let count = 2; count <= 5; count++) {
			const { b, positions } = geometry(w * 0.96, h, dpr, count);
			const all: [number, number][] = [];
			for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) all.push([i, j]);
			for (const route of loom(b.w, b.h, positions, all)) {
				expect(
					route.every((p) => p.x >= 8 && p.x <= b.w - 8 && p.y >= 8 && p.y < b.h - 8),
					JSON.stringify(route),
				).toBe(true);
				for (let i = 1; i < route.length; i++)
					expect(Math.abs(route[i].y - route[i - 1].y)).toBeCloseTo(
						(14 / 24) * Math.abs(route[i].x - route[i - 1].x),
						4,
					);
			}
		}
	});
