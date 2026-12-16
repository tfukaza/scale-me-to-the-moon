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
	expect(second.request).toMatchObject({
		operation: 'Read',
		object: 'Package',
		address: '1',
		order: { actual: [] },
	});
	expect(second.order?.actual.map((p) => p.part)).toEqual([4]);
	expect(second.order?.wanted.map((p) => p.part)).toEqual([2, 3, 4]);
	for (const shape of [31, 32, 33]) expect(run('product-catalog', 1, shape, 1, 0).checks.every(passes)).toBe(true);
	const noTank = run('product-catalog', 1, 33, 0, 0);
	expect(noTank.checks[0].value).toBe(0);
	expect(run('product-catalog', 1, 33, 0, 1).checks[0].value).toBe(3);
});

it('traces confirmed writes separately from stale reads on two unrelated record shapes', () => {
	for (const [id, goal, prefix, wait, writes, readAt] of [
		['byline', 1, 1, 222, 74, 232],
		['product-catalog', 3, 33, 303, 101, 240],
	] as const) {
		const sync = run(id, goal, prefix, 1, 0);
		const later = run(id, goal, prefix, 2, 0);
		const linked = run(id, goal, prefix, 0, 1);
		const hybrid = run(id, goal, prefix, 2, 1);
		expect(sync.checks.slice(0, 2).map((c) => c.value)).toEqual([wait, 0]);
		expect(sync.marks[sync.checks[0].focus!]).toMatchObject({
			at: wait,
			request: { operation: 'Update' },
			diagnosis: { pad: 2, summary: 'Tank 1 · ' + writes + ' writes × 3 ms' },
		});
		expect(later.checks[0].value).toBe(3);
		expect(later.checks[1].value).toBeGreaterThan(0);
		expect(later.marks[later.checks[0].focus!]).toMatchObject({
			at: 3,
			diagnosis: { pad: 2, summary: 'Tank 1 · 1 write · 3 ms' },
		});
		expect(later.marks[later.checks[1].focus!]).toMatchObject({
			at: readAt,
			request: { operation: 'Read' },
			diagnosis: { pad: 2, summary: 'Tank 1 · Copy v1 · need v2' },
		});
		expect(linked.checks.slice(0, 2).map((c) => c.value)).toEqual([3, 0]);
		expect(linked.checks.every(passes)).toBe(true);
		expect(hybrid.checks).toEqual(linked.checks);
		expect(hybrid.marks.filter((m) => m.diagnosis)).toHaveLength(1);

		const card = kitRecords.cards.find((c) => c.id === id && c.goal === goal)!;
		const relaxed = kitRecords.run({ ...card, targets: [['ack', 'Save', 500, true]] }, [prefix, 1, 0], 7143);
		expect(relaxed.checks.every(passes)).toBe(true);
		expect(relaxed.marks).toEqual(sync.marks);
		expect(relaxed.checks[0].focus).toBe(sync.checks[0].focus);
	}
});

it('runs every master and dependent write on one drive, yielding to reads only on a deferred refresh', () => {
	for (const [id, goal, prefix, total] of [
		['byline', 1, 1, 74],
		['product-catalog', 3, 33, 101],
	] as const) {
		for (const mode of [0, 1, 2]) {
			const receipt = run(id, goal, prefix, mode, mode === 0 ? 1 : 0);
			const activity = receipt.fitted![2].activity!;
			const batch = activity.filter((m) => m.batch);
			const writes = mode ? total : 1;
			expect(batch).toHaveLength(writes);
			expect(receipt.marks.filter((m) => m.completesService)).toHaveLength(Math.min(writes, 3));
			expect(activity.filter((m) => !m.batch)).toEqual(receipt.marks);
			const drive = activity.filter((m) => m.pad === 2 && (m.batch || m.op === 'read'));
			let free = 0;
			for (const m of drive) {
				expect(m.at).toBeGreaterThanOrEqual(free);
				free = m.until!;
			}
			for (const [index, m] of batch.entries()) {
				expect(m).toMatchObject({
					pad: 2,
					op: 'write',
					diskLane: 0,
					stockKey: 1,
					version: 2,
					until: m.at + 3,
					batch: { index, total: writes },
				});
				expect(m.from ?? m.shelf).toBeUndefined();
			}
			const finished = batch.at(-1)!.until!;
			expect(receipt.marks.filter((m) => m.completesService).at(-1)!.at).toBe(finished);
			const firstRead = drive.find((m) => m.op === 'read')!;
			if (mode === 2) {
				expect(firstRead.at).toBeLessThan(finished);
				expect(finished).toBeGreaterThan(3 * writes);
			} else {
				expect(firstRead.at).toBeGreaterThanOrEqual(finished);
				expect(finished).toBe(3 * writes);
			}
		}
	}
});

it('pays for each embedded tank once, independently of filing the tank index', () => {
	for (const [index, embed, save] of [
		[0, 0, 140],
		[0, 1, 200],
		[1, 0, 320],
		[1, 1, 380],
	]) {
		const r = run('blog-data', 1, index, embed, 0);
		expect(r.checks.map((c) => c.value)).toEqual([20, save]);
		expect(r.checks.every(passes)).toBe(!index);
		const inserts = r.marks.filter((m) => m.op === 'write');
		const filings = r.marks.filter((m) => m.op === 'copy' && m.until);
		expect(inserts).toHaveLength(20);
		expect(inserts.every((m) => m.until! - m.at === (embed ? 10 : 7))).toBe(true);
		expect(filings).toHaveLength(20 * index);
		expect(filings.every((m) => m.until! - m.at === 9)).toBe(true);
	}
});

it('locates the slowest save, missing index and early acknowledgement at the responsible machines', () => {
	const depot = run('blog-data', 1, 1, 0, 1);
	const last = depot.marks[depot.checks[1].focus!];
	expect(last).toMatchObject({ at: 320, key: 19, diagnosis: { pad: 2 } });
	const late = run('short-links', 1, 1, 0);
	expect(late.marks[late.checks[2].focus!]).toMatchObject({ at: 80, diagnosis: { pad: 1 } });
	const early = run('short-links', 2, 1, 1);
	expect(early.marks[early.checks[1].focus!]).toMatchObject({ at: 35, diagnosis: { pad: 1 } });
	const absent = run('short-links', 1, 0, 1);
	expect(absent.marks[absent.checks[1].focus!].diagnosis?.pad).toBe(2);
	const valid = run('short-links', 1, 1, 1);
	expect(valid.marks.some(m => m.diagnosis)).toBe(false);
});

it('checks the actual ticket at confirmation, even if the list catches up later', () => {
	const early = run('short-links', 2, 1, 1);
	expect(early.checks.map((c) => c.value)).toEqual([3, 0, 35]);
	expect(early.marks.find((m) => m.order)?.order?.actual.map((p) => p.part)).toEqual([3]);
	expect(early.marks.find((m) => m.op === 'copy' && m.order)?.order?.actual.map((p) => p.part)).toEqual([3, 1]);
	expect(run('short-links', 1, 0, 1).checks.every(passes)).toBe(false);
});

it('preserves the family list as it stood at each confirmation and subsequent listing', () => {
	const early = run('short-links', 2, 1, 1);
	const both = run('short-links', 2, 1, 0);
	const snapshots = (r: typeof early) =>
		r.marks.filter((m) => m.input).map((m) => [m.at, m.request?.at, m.input!.order.actual.map((p) => p.key)]);
	expect(snapshots(early).slice(0, 3)).toEqual([
		[35, 0, [790, 780, 770]],
		[80, 0, [800, 790, 780]],
		[155, 120, [800, 790, 780]],
	]);
	expect(snapshots(both).slice(0, 2)).toEqual([
		[80, 0, [800, 790, 780]],
		[80, 0, [800, 790, 780]],
	]);
	expect(early.review?.box.request).toEqual(both.review?.box.request);
	expect(early.review?.box.request?.order.actual.map((p) => p.part)).toEqual([3]);
	expect(early.review?.note).toContain('receipt 35 ms · listed 80 ms');
	expect(both.review?.note).toContain('receipt 80 ms · listed 80 ms');
	expect(run('short-links', 1, 0, 1).review?.note).toContain('no listing');
});

it('asks for stamps and never gives the reader the resulting model IDs', () => {
	const first = run('unexpected-query', 1, 1, 0).marks.find((m) => m.request)!;
	expect(first.request?.order.actual.map((p) => [p.part, p.key])).toEqual([
		[0, 3],
		[2, 7],
	]);
	expect(first.text).toContain('Cone list · 100 index entries');
	const rush = run('unexpected-query', 2, 3, 0).marks.filter((m) => m.request);
	const quick = run('unexpected-query', 2, 3, 1).marks.filter((m) => m.request);
	expect(rush[0].request).toEqual(first.request);
	expect(rush.map((m) => m.request)).toEqual(quick.map((m) => m.request));
	expect(rush[3].request?.at).toBe(72);
	expect(rush[3].text).toContain('waited 138 ms · 216 ms');
	expect(quick[3].text).toContain('Paired lookup · 10 index entries');
	expect(rush[3].order).toEqual(quick[3].order);
	expect(quick[3].order?.actual).toHaveLength(10);
	const list = run('blog-data', 2, 1, 1, 0).marks.filter((m) => m.request)[1];
	expect(list.request?.order.actual.map((p) => [p.part, p.key])).toEqual([[4, 1]]);
	expect(list.order?.actual.map((p) => p.key)).toEqual([72, 69, 66, 63, 60]);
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
it('groups both stored rows and lists by their matching tank, even when the latest cone belongs elsewhere', () => {
	const tags = run('blog-data', 1, 0, 0, 1).marks.filter((m) => m.input);
	const embedded = run('blog-data', 1, 0, 1, 1).marks.filter((m) => m.input);
	expect(tags[1].input?.text).toContain('Tank tag 2');
	expect(tags[1].input?.order.actual.map((p) => p.part)).toEqual([0]);
	expect(embedded[1].input?.order.actual.at(-1)).toMatchObject({ part: 4, key: 2, revision: 1 });
	for (const index of [0, 1]) {
		const read = run('blog-data', 2, index, 1, 0).marks.filter((m) => m.order);
		expect(read[1].text).toContain((index ? 5 : 73) + ' rows checked');
		expect(read[1].order?.actual.map((p) => p.key)).toEqual([72, 69, 66, 63, 60]);
		expect(read[3].order?.actual.map((p) => p.key)).toEqual([70, 67, 64, 61, 58]);
		expect(read[5].order?.actual.map((p) => p.key)).toEqual([71, 68, 65, 62, 59]);
	}
	const missed = run('blog-data', 2, 1, 0, 0);
	expect(missed.review?.note).toContain('Kits 0/16 · Lists 16/16');
	expect(missed.review?.box.input?.order.wells.every((w) => w.fits)).toBe(true);
	expect(missed.review?.box.slip?.complete).toBe(false);
	const redundant = run('blog-data', 2, 1, 1, 1);
	const skip = run('blog-data', 2, 1, 1, 0);
	expect(redundant.review?.box.text).toContain('same master (+24 ms)');
	expect(redundant.review?.box.at).toBe(56);
	expect(skip.review?.box.at).toBe(32);
	expect(skip.review?.box.order).toEqual(redundant.review?.box.order);
});
it('only updates rows carrying the recalled tag and shows why a master pickup can rescue a stale copy', () => {
	const sync = run('product-catalog', 3, 33, 1, 0);
	const late = run('product-catalog', 3, 33, 2, 0);
	const hybrid = run('product-catalog', 3, 33, 2, 1);
	const linked = run('product-catalog', 3, 33, 0, 1);
	expect(late.checks.map((c) => c.value)).toEqual([3, 1, 5]);
	expect(hybrid.checks).toEqual(linked.checks);
	expect(hybrid.review?.note).toBe('101 writes · 100 pending at confirmation');
	expect(linked.review?.note).toBe('1 write · 0 pending at confirmation');
	expect(hybrid.review?.box.input?.order.actual.at(-1)).toMatchObject({ key: 1, revision: 1 });
	expect(hybrid.review?.box.order?.actual.at(-1)).toMatchObject({ key: 1, revision: 2, via: 'secondary' });
	expect(hybrid.review?.box.at).toBeLessThan(hybrid.marks.find((m) => m.text === 'Updated kit 149')!.at);
	for (const result of [sync, hybrid, linked]) {
		const shipped = result.marks.filter((m) => m.input).map((m) => m.order!.actual.at(-1)!);
		expect(shipped.map((p) => [p.key, p.revision])).toEqual([
			[1, 2],
			[2, 1],
			[1, 2],
			[1, 2],
			[2, 1],
			[1, 2],
		]);
	}
});
it('follows a different set of owner keys on a second parts list without changing the application', () => {
	const c = kitRecords.cards.find((c) => c.id === 'product-catalog' && c.goal === 3)!;
	if (c.work.op !== 'read' || !c.work.fields?.kit) throw Error('Expected a kit order');
	const fields = { ...c.work.fields, rows: 9, kit: { ...c.work.fields.kit, tags: [7, 9, 5] as const } };
	const r = kitRecords.run({ ...c, work: { ...c.work, fields } }, [33, 1, 0], 7143);
	expect(r.checks.map((c) => c.value)).toEqual([12, 0, 6]);
	expect(r.marks.filter((m) => m.input).map((m) => m.order!.actual.at(-1)!.revision)).toEqual([1, 1, 2, 1, 1, 2]);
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
