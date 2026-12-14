import { expect, it } from 'vitest';
import { keyOf, pairBy } from '../../../game/resources/package-store';
import { messageHopMs } from '../../../game/traffic';
import { joins } from '../join';
import { experiments, extras } from '../catalog';
import { passes, Playback } from '../playback';
const twin = joins.cards[0];
const spare = joins.extra!.get(twin)!;
it('handles invoice numbers reused in separate regions, with multiple lines per invoice', () => {
	const invoices = [
		{ area: 'West', n: 1 },
		{ area: 'East', n: 1 },
		{ area: 'East', n: 2 },
	];
	const lines = [
		{ salesRegion: 'East', invoice: 1 },
		{ salesRegion: 'East', invoice: 1 },
		{ salesRegion: 'West', invoice: 2 },
	];
	const areaAndInvoice = pairBy(invoices, lines, keyOf(['area', 'n']), keyOf(['salesRegion', 'invoice']));
	expect(areaAndInvoice.map((p) => p.left)).toEqual([invoices[1], invoices[1]]);
	expect(pairBy(invoices, lines, keyOf(['n']), keyOf(['invoice']))).toHaveLength(5);
	expect(pairBy(invoices, lines, keyOf([]), keyOf([]))).toHaveLength(9);
});
it('keeps the original press timing and traces the first missed comparison even with no ram strokes', () => {
	const display = new Playback(experiments[2], [2, 1]);
	expect(display.receipt.marks.at(-1)?.at).toBe(104);
	const decision = display.receipt.marks[display.problem];
	expect(decision.comparison).toMatchObject({ wanted: true, matches: false });
	expect(decision.text).toContain('Different kinds of marks');
	const all = joins.run(twin, [1, 1], 7143);
	expect(all.marks.at(-1)?.at).toBe(264);
	expect(all.marks.at(-1)?.assemblies?.map((p) => p.well)).toEqual([0, 1, 3, 4]);
	expect(joins.run(twin, [2, 2], 7143).marks.at(-1)?.at).toBe(184);
});
it('accounts for every press stroke across the eight combinations', () => {
	const totals = [
		[2, 4],
		[0, 2],
		[2, 1],
		[0, 0],
		[2, 1],
		[0, 1],
		[2, 0],
		[0, 0],
	];
	for (const [mask, [good, bad]] of totals.entries()) {
		const trial = joins.run(spare, [mask], 7143);
		expect(trial.checks.map((c) => c.value)).toEqual([good, bad]);
		expect(trial.checks.every(passes)).toBe(mask === 6);
		const reply = trial.marks.at(-1)!;
		const strokes = trial.marks.filter((m) => m.pair);
		const first = trial.marks.find((m) => m.comparison)!;
		const loaded = trial.marks.filter((m) => m.pad === 1 && m.component !== undefined);
		expect(loaded).toHaveLength(5);
		expect(loaded.at(-1)?.at).toBe(112);
		expect(first.at).toBeGreaterThanOrEqual(loaded.at(-1)!.at);
		expect(strokes.map((m) => m.pair)).toEqual(reply.assemblies);
		expect(strokes.map((m) => m.at)).toEqual(
			trial.marks.filter((m) => m.comparison?.matches).map((m) => m.at + 2),
		);
		expect(reply.at).toBe(124 + messageHopMs + 40 * (good + bad));
		expect(reply.slip?.complete).toBe(mask === 6);
		expect(reply.assemblies?.filter((m) => !m.wanted)).toHaveLength(bad);
		expect(trial.marks.filter((m) => m.comparison)).toHaveLength(6);
		expect(new Set(reply.assemblies?.map((j) => j.well)).size).toBe(good + bad);
	}
});
it('points the same spare nozzle at different tanks under different comparison keys', () => {
	const s = extras.get(experiments[2])!;
	for (const [pin, tank, nozzle, word] of [
		[2, 0, 1, 'stripe'],
		[4, 1, 1, 'connector'],
		[7, 0, 2, 'positions'],
	] as const) {
		const play = new Playback(s, [pin]);
		const mark = play.receipt.marks[play.problem];
		const joint = mark.pair ?? mark.comparison;
		expect(joint).toMatchObject({ tank, nozzle });
		expect(mark.text).toContain(word);
		play.seek(play.receipt.duration);
		play.seek(mark.at, play.problem);
		expect(play.currentPair).toBe(mark);
		play.seek(0);
		expect(play.currentPair).toBeUndefined();
	}
});
it('keeps sorted input order out of the customer contract, menus and story out of the simulation', () => {
	const renamed = {
		...spare,
		title: 'Invoices',
		id: 'other',
		sockets: spare.sockets.map((p) => ({ ...p, title: '?', options: p.options.map(() => '?') })),
	};
	const run = joins.run(spare, [6], 7143);
	expect(joins.run(renamed, [6], 7143)).toEqual(run);
	expect(joins.run(renamed, [6], 87)).toEqual(run);
	const shuffled = { ...spare, right: [...spare.right].reverse().map((p, i) => ({ ...p, position: i })) };
	expect(joins.run(shuffled, [6], 7143).checks.every(passes)).toBe(true);
});

it('steps through exactly one verdict per pair in time order, preserving the trace on return', () => {
	const shift = extras.get(experiments[2])!;
	for (let mask = 0; mask < 8; mask++) {
		const play = new Playback(shift, [mask]);
		const marks = play.steps.map((i) => play.receipt.marks[i]);
		expect(marks).toHaveLength(6);
		expect(marks.map((m) => m.pair ?? m.comparison)).toEqual(play.comparisons);
		for (let i = 1; i < marks.length; i++) expect(marks[i].at).toBeGreaterThan(marks[i - 1].at);
		if (play.passed) continue;
		const incident = play.receipt.marks[play.problem];
		const step = play.steps.indexOf(play.problem);
		expect(step).toBeGreaterThanOrEqual(0);
		const adjacent = step < 5 ? step + 1 : step - 1;
		play.seek(marks[adjacent].at, play.steps[adjacent]);
		play.seek(marks[step].at, play.steps[step]);
		expect(play.currentPair).toBe(incident);
	}
});

it('explains a skipped pair with the installed gauge even when both marks differ', () => {
	const first = (mask: number) => joins.run(spare, [mask], 7143).marks.find((m) => m.comparison)?.text;
	expect(first(2)).toContain('connectors differ');
	expect(first(4)).toContain('stripe counts differ');
});
