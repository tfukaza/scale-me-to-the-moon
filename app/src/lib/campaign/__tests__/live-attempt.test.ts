import { it, expect } from 'vitest';
import { LiveAttempt } from '../live-attempt';
import { starter } from '../growth-design';
import { lookup } from '../../game/resources/lookup';
import { ownerAt, Ownership } from '../../game/resources/ownership';
import { keys } from '../growth-design';

function begin(fast = false) {
	const a = new LiveAttempt('live-move', starter('live-move'));
	expect(a.command({ type: 'wire', id: 'db1' })).toBe(false);
	expect(a.command({ type: 'copy' })).toBe(false);
	expect(a.command({ type: 'build', id: a.spare, x: 512, y: 416 })).toBe(true);
	expect(a.command({ type: 'wire', id: a.spare })).toBe(true);
	a.command({ type: fast ? 'fast' : 'copy' });
	return a;
}
it('restores a paused migration and leaves the checkpoint unchanged', () => {
	const a = begin();
	a.run.advanceTo(3200);
	const b = LiveAttempt.restore(a.id, a.save());
	expect(b.board).toEqual(a.board);
	expect(b.migration.status()).toEqual(a.migration.status());
	for (const attempt of [a, b]) {
		attempt.run.advanceTo(8000);
		expect(attempt.command({ type: 'verify' })).toBe(false);
		attempt.command({ type: 'catch' });
		attempt.run.advanceTo(8500);
		expect(attempt.command({ type: 'verify' })).toBe(true);
		attempt.run.advanceTo(12000);
		attempt.command({ type: 'switch' });
		attempt.run.finish();
		expect(attempt.checkpoint).toEqual(starter('live-move'));
		expect(attempt.run.snapshot()).toMatchObject({
			'Lost updates': 0,
			'Wrong redirects': 0,
			'Verified before rush': 1,
		});
	}
	expect(a.run.snapshot()).toEqual(b.run.snapshot());
});
it('distinguishes missing records from stale destinations', () => {
	for (const time of [300, 8000]) {
		const a = begin();
		a.run.advanceTo(time);
		a.command({ type: 'switch' });
		a.run.finish();
		expect(a.run.snapshot()['Lost updates']).toBe(time === 8000 ? 1 : 188 - 9 + 1);
		expect(a.run.snapshot()['Wrong redirects']).toBeGreaterThan(0);
	}
});
it('a fast copy builds a real queue and cannot verify until writes finish', () => {
	const fast = begin(true),
		steady = begin();
	for (const a of [fast, steady]) a.run.advanceTo(1600);
	expect(fast.migration.depth(4)).toBeGreaterThan(steady.migration.depth(4));
	expect(fast.migration.phase).toBe('Copying');
	expect(fast.migration.status().copied).toBeGreaterThan(steady.migration.status().copied);
});
it('wraps at zero and only the new token takes keys on ring expansion', () => {
	expect(
		ownerAt(
			[
				{ end: 0, owner: 2 },
				{ end: 0.7, owner: 1 },
			],
			0.95,
		),
	).toBe(2);
	const ring = new Ownership(4, 'Hash ring'),
		virtual = new Ownership(4, 'Virtual nodes');
	for (const map of [ring, virtual]) {
		const moved = map.distribution(keys).moves;
		expect(moved.every((k) => map.owner(k, true) === 4)).toBe(true);
		expect(moved.length).toBeLessThan(new Ownership(4, 'Modulo').distribution(keys).moves.length);
	}
	expect(virtual.distribution(keys).spread).toBeLessThan(ring.distribution(keys).spread);
});
it('uses different access paths to return exactly the same trailers', () => {
	const query = { language: 'Japanese', genre: 'Comedy' };
	const rows = [query, { ...query, genre: 'Drama' }, { ...query, language: 'English' }];
	for (const plan of ['DynamoDB', 'PostgreSQL', 'DynamoDB · Composite', 'PostgreSQL · Composite']) {
		expect(lookup(rows, query, plan)).toMatchObject({
			found: [0],
			fetched: plan === 'DynamoDB' ? 2 : 1,
			entries: plan === 'PostgreSQL' ? 4 : plan === 'DynamoDB' ? 2 : 1,
		});
	}
});

it('rejects a verified cutover after the rush and preserves the preflight state', () => {
	const a = begin();
	a.run.advanceTo(8000);
	a.command({ type: 'catch' });
	a.run.advanceTo(a.migration.input.surge + 100);
	expect(a.command({ type: 'verify' })).toBe(true);
	a.command({ type: 'switch' });
	a.run.finish();
	expect(a.run.snapshot()['Verified before rush']).toBe(0);
	expect(a.checkpoint).toEqual(starter('live-move'));
});
