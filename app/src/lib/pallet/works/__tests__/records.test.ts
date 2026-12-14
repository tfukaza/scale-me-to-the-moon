import { describe, it, expect } from 'vitest';
import { records } from '../records';
import { recordWins } from './records-wins';
import type { Receipt } from '../types';

const passed = (r: Receipt) => r.checks.every((c) => (c.max ? c.value <= c.target : c.value >= c.target));

describe('Record operations', () => {
	it('covers every goal with one replay fixture', () => {
		expect(recordWins).toHaveLength(records.cards.length);
		expect(new Set(records.cards.map((c) => c.id)).size).toBe(13);
	});
	for (const [i, card] of records.cards.entries())
		it(card.id + ' ' + card.goal, () => {
			const win = recordWins[i];
			const bad = records.run(card, card.start, 7143);
			const good = records.run(card, win, 7143);
			expect(passed(bad), JSON.stringify(bad.checks)).toBe(false);
			expect(passed(good), JSON.stringify(good.checks)).toBe(true);
			expect(records.run(card, win, 7143)).toEqual(good);
			expect(passed(records.run(card, win, 4919))).toBe(true);
			const renamed = {
				...card,
				id: 'X',
				title: 'Y',
				brief: 'Z',
				goal: 99,
				pads: card.pads.map((p) => ({ ...p, name: '?' })),
				sockets: card.sockets.map((s) => ({ ...s, title: '?', options: s.options.map(() => '?') })),
			};
			expect(records.run(renamed, win, 7143)).toEqual(good);
			const strict = records.run(
				{ ...card, targets: card.targets.map(([k, label]) => [k, label, -1, true]) },
				win,
				7143,
			);
			expect(strict.marks).toEqual(good.marks);
			expect(strict.checks.map((c) => c.value)).toEqual(good.checks.map((c) => c.value));
			expect(passed(strict)).toBe(false);
			for (const { marks, duration } of [bad, good]) {
				expect(marks.length).toBeGreaterThan(0);
				expect(marks.length).toBeLessThan(500);
				expect(
					marks.every(
						(m, j) =>
							m.at >= (marks[j - 1]?.at ?? 0) &&
							m.at < duration &&
							(m.until ?? m.at) <= duration &&
							card.pads[m.pad] &&
							(m.from === undefined || card.pads[m.from]),
					),
				).toBe(true);
			}
		});
});

function run(id: string, goal: number, ...pins: number[]) {
	const card = records.cards.find((c) => c.id === id && c.goal === goal)!;
	return records.run(card, pins, 7143);
}

it('charges rent on active stores and accepts both consolidated product and separate document layouts', () => {
	const shared = run('marketplace', 1, 1, 2, 1, 1, 1);
	const separate = run('marketplace', 1, 1, 3, 0, 1, 1);
	const costly = run('marketplace', 1, 1, 3, 1, 1, 1);
	expect(passed(shared)).toBe(true);
	expect(passed(separate)).toBe(true);
	expect(passed(costly)).toBe(false);
	expect([shared, separate, costly].map((r) => r.checks[2].value)).toEqual([32, 34, 44]);
	expect(run('marketplace', 1, 0, 2, 1, 1, 1).checks[1].value).toBe(1);
});

it('limits expansion at the risk of losing a path when record order changes', () => {
	const board = records.cards.find((c) => c.id === 'people' && c.goal === 3)!;
	if (board.work.op !== 'read' || !board.work.graph) throw new Error('Missing graph');
	const changed = { ...board, work: { ...board.work, graph: { ...board.work.graph, late: true } } };
	expect(passed(records.run(changed, [2, 1, 1], 7143))).toBe(false);
});

it('requires all three seat safeguards and checks a bid at the closing boundary', () => {
	for (const pins of [
		[0, 1, 1],
		[1, 0, 1],
		[1, 1, 0],
	])
		expect(passed(run('seats', 1, ...pins))).toBe(false);
	const board = records.cards.find((c) => c.id === 'auction-night' && c.goal === 2)!;
	if (board.work.op !== 'guard') throw new Error('Missing bid batch');
	const changed = {
		...board,
		work: { ...board.work, changes: board.work.changes.map((c) => (c.at === 4980 ? { ...c, at: 4964 } : c)) },
	};
	expect(passed(records.run(changed, [3, 1, 1, 1, 1], 7143))).toBe(true);
	expect(passed(records.run(changed, [3, 1, 0, 1, 1], 7143))).toBe(false);
});

it('distinguishes access to the correct shop, a mid-write owner change and two viable admission limits', () => {
	expect(passed(run('public-market', 2, 1, 1, 1, 0))).toBe(false);
	expect(passed(run('night', 3, 1, 1, 0, 1, 1))).toBe(false);
	expect(passed(run('night', 3, 1, 1, 1, 1, 0))).toBe(false);
	expect(passed(run('night', 3, 1, 1, 1, 1, 2))).toBe(true);
});

it('separates storage load, stale prices and missed closing checks', () => {
	const direct = run('auction-night', 2, 3, 1, 1, 0, 0);
	const stale = run('auction-night', 2, 3, 1, 1, 1, 0);
	const fresh = run('auction-night', 2, 3, 1, 1, 1, 1);
	expect([direct, stale, fresh].map((r) => r.checks.slice(-2).map((c) => c.value))).toEqual([
		[120, 120],
		[36, 3],
		[120, 6],
	]);
	const evictions = fresh.marks.filter((m) => m.purge);
	expect(evictions.map((m) => m.key)).toEqual([0, 1, 2]);
	for (const m of evictions) {
		expect(m.op).toBe('work');
		expect(m.shelf?.map((r) => r.key)).not.toContain(m.key);
	}
	expect(fresh.marks.some((m) => m.pad === 3 && m.op === 'copy' && m.version === 2)).toBe(true);
	expect(passed(run('auction-night', 2, 3, 1, 0, 1, 1))).toBe(false);
});

it('invalidates the same keyed cache when a seat hold changes but retains it on a denied hold', () => {
	const seat = records.cards.find((c) => c.id === 'seats')!;
	if (seat.work.op !== 'guard') throw new Error('Missing seat changes');
	const reads = [
		{ at: 0, key: 1, expected: 0 },
		{ at: 36, key: 1, expected: 1 },
		{ at: 46, key: 1, expected: 1 },
		{ at: 186, key: 1, expected: 3 },
	];
	const work = { ...seat.work, reads };
	const attempt = (invalidate: boolean) =>
		records.run(
			{
				...seat,
				pads: [...seat.pads, { kind: 'cache', name: 'Holds' }],
				fixed: { cache: true, invalidate },
				work,
				targets: [
					['fresh', 'Current holds', 4],
					['fetches', 'Hold reads', 3, true],
				],
			},
			[1, 1, 1],
			7143,
		);
	expect(attempt(true).checks.map((c) => c.value)).toEqual([4, 3]);
	expect(attempt(false).checks.map((c) => c.value)).toEqual([1, 1]);
});

it('monthly partitions alone cannot keep up with the five-device burst', () => {
	for (const goal of [2, 3]) {
		const unsorted = run('history-store', goal, 2, 0, 1);
		expect(passed(unsorted)).toBe(false);
		expect(passed(run('history-store', goal, 2, 1, 1))).toBe(true);
	}
});

it('reads the version at disk service, after earlier edits on the same lane', () => {
	const supplier = run('product-catalog', 3, 3, 1);
	const byline = run('byline', 1, 1, 1);
	expect(supplier.marks.find((m) => m.text.startsWith('Item 98 '))).toMatchObject({
		at: 335,
		text: expect.stringContaining('name v2'),
	});
	for (const r of [supplier, byline]) {
		const pages = r.marks.filter((m) => m.text.startsWith('Item '));
		expect(pages[0].at).toBe(r.checks[0].value);
		expect(pages.every((m) => m.text.includes('name v2'))).toBe(true);
		expect(passed(r)).toBe(false);
	}
});
