import { describe, expect, it } from 'vitest';
import { StationView } from '../playback';
import { line } from '../line';
import type { Receipt } from '../types';
import type { Goal } from '../line-core';
import { lineWins } from './line-wins';

const passes = (r: Receipt) => r.checks.every((c) => (c.max ? c.value <= c.target : c.value >= c.target));
const run = (i: number, pins: readonly number[] = lineWins[i]) => line.run(line.cards[i], pins, 7143);
const values = (i: number, pins?: readonly number[]) => run(i, pins).checks.map((c) => c.value);

describe('Physical work lines', () => {
	it('covers all eight chapters', () => {
		expect(line.cards.length).toBe(18);
		expect(lineWins.length).toBe(line.cards.length);
	});
	line.cards.forEach((c, i) =>
		it(c.title, () => {
			for (const seed of [7143, 4919]) {
				const fail = line.run(c, c.start, seed),
					solved = line.run(c, lineWins[i], seed);
				expect(passes(fail), JSON.stringify(fail.checks)).toBe(false);
				expect(passes(solved), JSON.stringify(solved.checks)).toBe(true);
				expect(
					line.run(
						{
							...c,
							id: 'renamed',
							title: 'renamed',
							goal: 999,
							brief: '',
							lesson: '',
							pads: c.pads.map((p) => ({ ...p, name: 'other' })),
							sockets: c.sockets.map((s) => ({ ...s, title: '?', options: s.options.map(() => '?') })),
						},
						lineWins[i],
						seed,
					),
				).toEqual(solved);
				const goals = c.goals.map(([field, name]): Goal => [field, name, 999999]);
				const harder = line.run({ ...c, goals }, lineWins[i], seed);
				expect(passes(harder)).toBe(false);
				expect(harder.marks).toEqual(solved.marks);
				expect(harder.checks.map((c) => c.value)).toEqual(solved.checks.map((c) => c.value));
				for (const r of [fail, solved]) {
					expect(r.marks.length).toBeGreaterThan(0);
					expect(r.marks.length).toBeLessThan(500);
					expect(
						r.marks.every(
							(m, n) =>
								!!c.pads[m.pad] &&
								(m.from === undefined || !!c.pads[m.from]) &&
								m.at >= (r.marks[n - 1]?.at ?? 0) &&
								m.at <= r.duration &&
								(m.until === undefined || (m.until >= m.at && m.until <= r.duration)),
						),
					).toBe(true);
				}
			}
		}),
	);
	it('urgent priority starves the other truck while throughput stays fixed', () => {
		expect(values(0, [1, 1, 1])).toEqual([10, 2, 10]);
		expect(values(0)).toEqual([7, 5, 10]);
		expect(run(0).marks.filter((m) => m.urgent && m.op === 'wait')).toHaveLength(10);
		expect(run(0).marks.filter((m) => m.op === 'work')).toHaveLength(18);
	});
	it('distinguishes an ordered failure, global serialization and lost confirmations', () => {
		expect(values(1, [0, 2])[2]).toBe(1);
		expect(values(2, [1])).toEqual([2, 0]);
		expect(values(3, [2, 0])).toEqual([2, 0]);
		expect(values(3)).toEqual([4, 0]);
	});
	it('accepts independent capacity layouts and distinguishes completion from publication', () => {
		expect(passes(run(6, [1, 1, 0, 0, 0]))).toBe(true);
		expect(values(7, [1, 0, 1, 1, 0])).toEqual([2, 1, 16]);
		expect(values(7, [1, 1, 0, 1, 0])).toEqual([2, 2, 16]);
		expect(run(7).marks.some((m) => m.op === 'drop' && m.at === 3000 && m.pad === 0)).toBe(true);
	});
	it('lending helps until the review overlaps the finals', () => {
		expect(values(9)).toEqual([100, 4, 29]);
		expect(values(10, [1, 1, 0, 0])[0]).toBeLessThan(95);
		expect(values(10)).toEqual([100, 4, 35]);
		expect(passes(run(10, [1, 1, 0, 2]))).toBe(false);
	});
	it('audits fast but empty lists, bursts, missing sources and stale Redis copies', () => {
		expect(values(4, [0, 0, 1])[0]).toBe(0);
		expect(values(5, [0, 0, 0])[0]).toBe(25);
		expect(values(5)).toEqual([100, 330, 0]);
		expect(values(17)).toEqual([100, 32, 330, 0]);
		expect(values(17, [2, 1, 4, 0])[0]).toBeLessThan(95);
		expect(values(17, [2, 1, 2, 1])[0]).toBeLessThan(95);
		expect(passes(run(17, [2, 1, 2, 2]))).toBe(true);
	});
	it('tracks fan-out by the individual inserts from publish through pickup', () => {
		for (const i of [5, 17]) {
			const result = run(i);
			const queue = new StationView('queue', 2, 100, result.marks);
			for (const [ms, count] of [
				[203, 0],
				[204, 16],
				[210, 15],
				[510, 0],
				[6000, 0],
				[204, 16],
			]) {
				queue.seek(ms);
				expect(queue.line.depth).toBe(count);
			}
			for (const m of result.marks.filter((m) => m.from === 2)) {
				expect(m.at - m.departed!).toBe(4);
				expect(
					result.marks.some((other) => other.key === m.key && other.pad === 2 && other.until === m.departed),
				).toBe(true);
			}
		}
		const crowded = run(16, line.cards[16].start);
		const queue = new StationView('queue', 2, 100, crowded.marks);
		queue.seek(crowded.duration);
		expect(queue.line.depth).toBeGreaterThan(0);
	});
	it('distinguishes ID creation from readiness and partial uploads from peak RAM', () => {
		expect(values(11, [0, 1, 0, 0, 0, 0])[0]).toBe(0);
		expect(values(12, [1, 0, 2, 0, 0, 0])[2]).toBe(0);
		expect(values(13, [1, 1, 2, 0, 1, 0])).toEqual([3, 3, 3, 8, 6, 0]);
		expect(values(13)).toEqual([3, 3, 3, 8, 0, 0]);
	});
	it('acknowledged duplicates and retries exhausted before recovery fail separately', () => {
		expect(values(14, [1, 0, 1, 1, 0])[1]).toBe(1);
		expect(values(14, [1, 1, 1, 1, 0])[0]).toBeLessThan(6);
		expect(values(15, [1, 2, 1, 1, 0])[0]).toBe(5);
		expect(values(15)).toEqual([6, 0, 0, 1, 0]);
	});
});
