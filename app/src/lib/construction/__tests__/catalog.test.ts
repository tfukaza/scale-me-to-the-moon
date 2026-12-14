import { it, expect } from 'vitest';
import { menuChapters } from '../../campaign/chapters';
import { grad } from '../grad';
import { junior } from '../junior';
it('tracks every playable early-rank chapter and its learning evidence', () => {
	expect(Object.keys(grad).sort()).toEqual(['first-server', ...menuChapters('New Grad').map((c) => c.id)].sort());
	expect(Object.keys(junior).sort()).toEqual(
		menuChapters('Junior')
			.map((c) => c.id)
			.sort(),
	);
	for (const b of Object.values({ ...grad, ...junior })) {
		expect(b.pieces.length).toBeGreaterThan(0);
		for (const text of [b.lesson, b.failure, b.pressure, b.evidence]) expect(text.length).toBeGreaterThan(10);
	}
});
