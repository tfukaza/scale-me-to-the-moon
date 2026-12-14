import { expect, it } from 'vitest';
import { lookup } from '../../../game/resources/lookup';
import { kitRecords } from '../kit-records';
import { passes } from '../playback';
import { recordWins } from './kit-records-fixture';

function run(id: string, goal: number, ...pins: number[]) {
	const card = kitRecords.cards.find((c) => c.id === id && c.goal === goal)!;
	return kitRecords.run(card, pins, 7143);
}
for (const card of kitRecords.cards) {
	const key = card.id + '/' + card.goal;
	it(key + ' checks the order, time and promises independently of the story', () => {
		const pins = recordWins[key];
		const bad = kitRecords.run(card, card.start, 7143);
		const good = kitRecords.run(card, pins, 7143);
		expect(bad.checks.every(passes), JSON.stringify(bad.checks)).toBe(false);
		expect(good.checks.every(passes), JSON.stringify(good.checks)).toBe(true);
		expect(good.marks.some((m) => m.order)).toBe(true);
		expect(good.marks.every((m) => !m.slip || m.slip.complete)).toBe(true);
		expect(kitRecords.run(card, pins, 7143)).toEqual(good);
		expect(kitRecords.run(card, pins, 4919)).toEqual(good);
		const renamed = {
			...card,
			id: 'other',
			goal: 99,
			title: '?',
			brief: '?',
			sockets: card.sockets.map((s) => ({ ...s, title: '?', options: s.options.map(() => '?') })),
		};
		expect(kitRecords.run(renamed, pins, 7143)).toEqual(good);
		const changed = kitRecords.run(
			{ ...card, targets: card.targets.map(([key, name]) => [key, name, -1, true]) },
			pins,
			7143,
		);
		expect(changed.marks).toEqual(good.marks);
		expect(changed.checks.map((c) => c.value)).toEqual(good.checks.map((c) => c.value));
		expect(changed.checks.every(passes)).toBe(false);
	});
}

it('preserves the two actual model parts, with an independent join for a tank', () => {
	const mold = run('product-catalog', 1, 3, 1, 0);
	const second = mold.marks.filter((m) => m.order)[1];
	expect(second.order?.actual.map((p) => p.part)).toEqual([4]);
	expect(second.order?.wanted.map((p) => p.part)).toEqual([2, 3, 4]);
	for (const shape of [31, 32, 33]) expect(run('product-catalog', 1, shape, 1, 0).checks.every(passes)).toBe(true);
	const noTank = run('product-catalog', 1, 33, 0, 0);
	expect(noTank.checks[0].value).toBe(0);
	expect(run('product-catalog', 1, 33, 0, 1).checks[0].value).toBe(3);
});

it('trades a cheap early confirmation for stale tanks on two unrelated record shapes', () => {
	for (const [id, goal, prefix, wait] of [
		['byline', 1, 1, 222],
		['product-catalog', 3, 33, 303],
	] as const) {
		const sync = run(id, goal, prefix, 1, 0);
		const later = run(id, goal, prefix, 2, 0);
		const linked = run(id, goal, prefix, 0, 1);
		expect(sync.checks.slice(0, 2).map((c) => c.value)).toEqual([wait, 0]);
		expect(later.checks[0].value).toBe(3);
		expect(later.checks[1].value).toBeGreaterThan(0);
		expect(later.marks.some((m) => m.stale?.length)).toBe(true);
		expect(linked.checks.slice(0, 2).map((c) => c.value)).toEqual([3, 0]);
		expect(linked.checks.every(passes)).toBe(true);
	}
});

it('checks the actual ticket at confirmation, even if the list catches up later', () => {
	const early = run('short-links', 2, 1, 1);
	expect(early.checks.map((c) => c.value)).toEqual([3, 0, 35]);
	expect(early.marks.find((m) => m.order)?.order?.actual.map((p) => p.part)).toEqual([3]);
	expect(early.marks.find((m) => m.op === 'copy' && m.order)?.order?.actual.map((p) => p.part)).toEqual([3, 1]);
	expect(run('short-links', 1, 0, 1).checks.every(passes)).toBe(false);
});

it('loads the same IDs from a scan, either list, their intersection and a paired lookup', () => {
	const attempts = [
		[0, 0],
		[1, 0],
		[2, 0],
		[3, 0],
		[3, 1],
		[2, 1],
	].map((pins) => run('unexpected-query', 1, ...pins));
	const marks = attempts.map((r) => r.marks.find((m) => m.order)!);
	for (const mark of marks)
		expect(mark.order?.actual.map((p) => p.key)).toEqual(Array.from({ length: 10 }, (_, i) => 73 + 100 * i));
	expect(marks.map((m) => m.at)).toEqual([2008, 233, 233, 78, 31, 233]);
	expect(attempts.map((r) => r.checks.every(passes))).toEqual([false, false, false, true, false, false]);
});

it('separates missing tanks from slow scans during the read rush', () => {
	expect(run('blog-data', 2, 1, 0, 0).checks[0].value).toBe(16);
	expect(run('blog-data', 2, 0, 1, 0).checks.every(passes)).toBe(false);
	expect(run('blog-data', 2, 1, 1, 1).checks.every(passes)).toBe(false);
	expect(run('blog-data', 2, 1, 1, 0).checks.every(passes)).toBe(true);
});

it('uses the same scan and paired key on a different two-field price list', () => {
	const items = [
		{ size: 'M', colour: 'blue' },
		{ size: 'L', colour: 'red' },
		{ size: 'L', colour: 'blue' },
	];
	for (const mode of ['scan', 'filter', 'intersect', 'composite'] as const) {
		const r = lookup(
			items,
			items[2],
			mode,
			(r) => r.size,
			(r) => r.colour,
		);
		expect(r.found).toEqual([2]);
		if (mode === 'scan') expect([r.entries, r.fetched, r.work]).toEqual([0, 3, 6]);
	}
});
it('fits individual fixed columns, then charges for carrying even the empty ones', () => {
	for (let mask = 0; mask < 32; mask++) {
		const quiet = run('product-catalog', 1, mask, 1, 0);
		expect(quiet.checks.every(passes)).toBe(mask === 31);
	}
	expect(run('product-catalog', 2, 31, 1, 0).checks[0].value).toBeLessThan(19);
	const partial = run('product-catalog', 1, 15, 1, 0)
		.marks.filter((m) => m.order)
		.at(-1)!;
	expect(partial.order?.wells.find((w) => !w.fits)?.wanted?.part).toBe(5);
});
it('shows the rows before a filter or a master lookup finishes the order', () => {
	const first = (probe: number) => run('unexpected-query', 1, probe, 0).marks.find((m) => m.input)!;
	expect(first(1).input?.order.wells.map((w) => w.fits)).toEqual([true, false, true, false, true, false]);
	expect(first(2).input?.order.wells.map((w) => w.fits)).toEqual([false, true, false, true, false, true]);
	expect(first(3).input?.order.wells.every((w) => w.fits)).toBe(true);
	const linked = run('product-catalog', 3, 33, 0, 1).marks.find((m) => m.input)!;
	expect(linked.input?.order.actual.map((p) => p.part)).not.toContain(4);
	expect(linked.order?.actual.at(-1)).toMatchObject({ part: 4, revision: 2 });
});
