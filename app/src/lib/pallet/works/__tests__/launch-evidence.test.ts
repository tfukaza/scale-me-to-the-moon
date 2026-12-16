import { expect, it } from 'vitest';
import { juniorLine } from '../junior-line';
import { passes } from '../playback';

const landing = juniorLine.cards.find((card) => card.id === 'celebrity' && card.goal === 2)!;

it('attributes contention to the delayed visit, including both waits on a chained read', () => {
	const { marks } = juniorLine.run(landing, [2, 1, 2, 0, 1, 0, 0, 0, 2], 7143);
	const first = marks.find((m) => m.slip)!;
	expect(first.diagnosis).toEqual({ pad: 4, summary: 'Crew 1 · DB wait 62.5 ms · 48.5 ms late' });
	const queries = marks.filter((m) => m.op === 'read' && m.pad === 4 && m.request === first.request);
	expect(queries.map((m) => m.text)).toEqual([
		'Crew 1 · DB read 10 ms · Wait 1.5 ms',
		'Crew 1 · DB read 150 ms · Wait 61 ms',
	]);
	expect(marks.filter((m) => m.handoff).slice(0, 2).map((m) => m.text)).toEqual([
		'Crew 1 · Filter → Clone · 1 on tray',
		'Crew 2 · Filter → Clone · 1 on tray',
	]);
});

it('does not blame the queue when a single scan alone takes longer than the deadline', () => {
	const { marks } = juniorLine.run(landing, [2, 1, 0, 0, 1, 0], 7143);
	const first = marks.find((m) => m.slip)!;
	expect(first.slip).toMatchObject({ complete: true, lateByMs: 58.5 });
	const query = marks.find((m) => m.pad === 4 && m.op === 'read' && m.request === first.request)!;
	expect(query.text).toBe('Crew 1 · DB read 240 ms · Wait 1.5 ms');
	expect(first.diagnosis).toBeUndefined();
});

it('distinguishes row work from lookup count when scanning and indexing the same crew boxes', () => {
	for (const seed of [7143, 4919]) {
		const scan = juniorLine.run(landing, [2, 1, 2, 0, 1, 0], seed);
		const indexed = juniorLine.run(landing, [2, 1, 2, 0, 1, 1], seed);
		// The eight crews return twice per wave. Their boxes hold 9, 9 and 10
		// rows. A scan examines all 16 recipients' rows on every request.
		const rows = (9 + 9 + 10) * 8 * 2;
		expect(scan.review?.note).toBe('32 box updates · 96 DB lookups · ' + rows * 16 + ' box rows examined');
		expect(indexed.review?.note).toBe('32 box updates · 96 DB lookups · ' + rows + ' box rows examined');
		const service = (marks: typeof scan.marks) => marks.find((m) => m.pad === 4 && m.op === 'read')!;
		// The first scan reads 15 pages and looks up the giant workshop.
		for (const [read, ms] of [
			[service(scan.marks), 160],
			[service(indexed.marks), 20],
		] as const) {
			expect(read.until! - read.at).toBe(ms);
			expect(read.text).toContain('DB read ' + ms + ' ms');
		}
		expect(scan.checks.every(passes)).toBe(false);
		expect(indexed.checks.every(passes)).toBe(true);
	}
});

it('charges only selected reads and keeps the cache distinct from the saved stack', () => {
	const skipped = juniorLine.run(landing, [2, 0, 2, 0, 1, 1], 7143);
	expect(skipped.review?.note).toContain('0 box rows examined');
	expect(skipped.marks.some((m) => m.text.includes('Saved stack skipped'))).toBe(true);
	const missing = juniorLine.run(landing, [2, 1, 4, 0, 1, 1], 7143);
	expect(
		missing.marks.some((m) => m.text.includes('workshop 9 · 256 crews · No copy or workshop lookup')),
	).toBe(true);
	const cached = juniorLine.run(landing, [2, 1, 2, 2, 1, 1], 7143);
	expect(cached.checks.every(passes)).toBe(true);
	expect(cached.review?.note).toContain('64 DB lookups · 448 box rows examined');
	for (const r of [skipped, missing, cached]) {
		expect(r.marks.some((m) => /\b(authors?|followers?|readers?)\b/i.test(m.text))).toBe(false);
	}
});
