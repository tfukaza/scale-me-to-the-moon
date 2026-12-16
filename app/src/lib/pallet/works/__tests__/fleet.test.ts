import { expect, it } from 'vitest';
import { fleet } from '../fleet';
import type { Receipt } from '../types';
import { fleetWins } from './fleet-wins';

const passes = (r: Receipt) => r.checks.every((c) => (c.max ? c.value <= c.target : c.value >= c.target));
const replay = (i: number, pins: readonly number[] = fleetWins[i]) => fleet.run(fleet.cards[i], pins, 7143);
const values = (r: Receipt) => r.checks.map((c) => c.value);

it('covers all placement, forecast and growth goals', () => {
	expect(fleet.cards).toHaveLength(17);
	expect(fleetWins).toHaveLength(fleet.cards.length);
	expect(new Set(fleet.cards.map((c) => c.id)).size).toBe(10);
});

for (const [i, card] of fleet.cards.entries())
	it(card.id + ' ' + card.goal + ' preserves outcomes across labels, replays and grading changes', () => {
		const bad = replay(i, card.start),
			good = replay(i);
		expect(passes(bad), JSON.stringify(bad.checks)).toBe(false);
		expect(passes(good), JSON.stringify(good.checks)).toBe(true);
		expect(passes(fleet.run(card, fleetWins[i], 4919))).toBe(true);
		const renamed = structuredClone(card);
		renamed.id = 'x';
		renamed.goal = 7;
		renamed.title = 'other';
		renamed.brief = 'other';
		for (const pad of renamed.pads) pad.name = 'a';
		for (const port of renamed.sockets) {
			port.title = 'b';
			port.options = port.options.map(() => '?');
		}
		expect(fleet.run(renamed, fleetWins[i], 7143)).toEqual(good);
		renamed.targets = [];
		const observed = fleet.run(renamed, fleetWins[i], 7143);
		expect(observed.checks).toEqual([]);
		expect(observed.marks).toEqual(good.marks);
		for (const { marks, duration } of [bad, good]) {
			expect(marks.length).toBeGreaterThan(0);
			expect(marks.length).toBeLessThan(500);
			expect(
				marks.every(
					(m, j) =>
						m.at >= (marks[j - 1]?.at ?? 0) &&
						m.at <= duration &&
						(m.until ?? m.at) <= duration &&
						(m.until ?? m.at) >= m.at &&
						card.pads[m.pad] &&
						(m.from === undefined || card.pads[m.from]),
				),
			).toBe(true);
		}
	});

it('shows every file leaving the queue for a real slot, with a different tradeoff for a single job', () => {
	expect(values(replay(0))).toEqual([6004, 6.2]);
	expect(values(replay(1, [4, 0]))).toEqual([3, 6.2]);
	const batch = replay(1);
	expect(values(batch)).toEqual([10, 6.2]);
	const waiting = batch.marks.filter((m) => m.op === 'wait' && m.pad === 0);
	expect(waiting).toHaveLength(10);
	for (const entry of waiting) {
		const work = batch.marks.find((m) => m.from === 0 && m.key === entry.key);
		expect(entry.until).toBe(1000);
		expect(work).toMatchObject({ departed: entry.until, at: 1004 });
	}
});

it('separates shared power loss from a surviving disk without an eligible host', () => {
	expect(replay(3, [2, 1, 0]).marks.filter((m) => m.op === 'off' && m.pad >= 2)).toHaveLength(2);
	expect(replay(4, [0, 0]).marks.some((m) => m.wipe)).toBe(true);
	expect(replay(4).marks.some((m) => m.wipe)).toBe(false);
	expect(replay(5, [1, 1]).marks.some((m) => m.text.includes('Volume in zone A'))).toBe(true);
	expect(values(replay(5))[0]).toBe(1);
});

it('distinguishes the host boot from the Pod warmup', () => {
	const six = replay(8, [2, 2, 0, 4]);
	expect(values(six)[1]).toBe(1);
	expect(values(replay(8))[1]).toBe(0);
});

it('accepts deliveries of purchased machines and an alternative rental contract', () => {
	const purchase = replay(11, [0, 2, 3, 0, 0]);
	expect(passes(purchase)).toBe(true);
	expect(values(purchase).at(-1)).toBe(2388);
	expect(purchase.marks.find((m) => m.text.includes('Hardware delivered'))?.at).toBe(14 * 86400000);
	expect(values(replay(11)).at(-1)).toBe(1800);
});

it('checks service and publication independently', () => {
	const r = replay(12, [2, 0, 2, 1, 2]);
	expect(r.checks[0].value).toBeGreaterThanOrEqual(98);
	expect(r.checks[1].value).toBeLessThan(98);
	expect(passes(r)).toBe(false);
});

it('distinguishes movements, load spread, a missed edit and a correct but late switch', () => {
	expect(values(replay(14, [1, 0, 0, 0, 1, 1]))).toEqual([89, 141]);
	expect(values(replay(14))).toEqual([188, 53]);
	expect(values(replay(15, [1, 1, 0, 0, 1, 1]))[5]).toBe(1);
	const late = replay(16, [1, 1, 0, 2, 2, 4]);
	expect(values(late).slice(3, 6)).toEqual([0, 0, 0]);
	expect(passes(late)).toBe(false);
	expect(passes(replay(16, [1, 1, 1, 2, 2, 2]))).toBe(true);
});

it('routes unrelated part numbers through the same copy and replay mechanism', () => {
	const card = fleet.cards[15];
	if (card.kind !== 'growth') throw Error('Expected a timed transfer');
	const parts = { ...card, keys: Array.from({ length: 150 }, (_, i) => 'bolt-' + i) };
	const good = fleet.run(parts, fleetWins[15], 7143);
	expect(passes(good)).toBe(true);
	expect(good.marks.some((m) => m.text.startsWith('bolt-') && m.op === 'copy')).toBe(true);
});
