import { expect, it } from 'vitest';
import { measurePath, starterPath } from '../first';

it('requires both cables and measures the return trip independently of the write path', () => {
	const path = starterPath();
	expect(measurePath(path)).toBeUndefined();
	path.app = path.db = path.ingress = true;
	expect(measurePath(path)).toBeUndefined();
	path.query = true;
	expect(measurePath({ ...path, replies: false })).toMatchObject({ passed: false, check: { freshAuthorReplies: 0 } });
	const sample = measurePath(path);
	expect(sample).toMatchObject({ passed: true, check: { onTimePercent: 100, freshAuthorReplies: 1 } });
	expect(sample?.trace?.version).toBeGreaterThanOrEqual(sample!.trace!.expected);
	expect(measurePath(path)).toEqual(sample);
});
