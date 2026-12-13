import { describe, expect, it } from 'vitest';
import { chapters } from '../chapters';
import { lessonComparison, lessons, observe } from '../learning-lab';

describe('New Grad interactive lessons', () => {
	for (const chapter of chapters)
		for (const id of chapter.workloads)
			it(id + ' replays a measurable change', () => {
				const lesson = lessons[id];
				expect(lesson).toBeDefined();
				const results = lesson.options.map((_, i) => observe(id, i));
				expect(results.every(Number.isFinite)).toBe(true);
				expect(new Set(results).size, lesson.metric + ' ' + results).toBeGreaterThan(1);
				expect(observe(id, 0)).toBe(results[0]);
			});
	it('shows the outcome of both ways to acknowledge copied names', () => {
		const { rows } = lessonComparison('blog-author-rename');
		expect(rows.map(row => row.values)).toEqual([['74','8','3 ms'], ['74','0','528 ms']]);
	});
	it('compares successful SQLite and PostgreSQL readbacks with their server counts', () => {
		expect(lessonComparison('embedded-store').rows.map(row => row.values)).toEqual([['1', '1'], ['1', '0']]);
	});
});
