import { describe, expect, it } from 'vitest';
import { kits, joins } from '../packages';
import { experiments } from '../catalog';
import { Playback, passes } from '../playback';
import { FeedProjection } from '../../../game/resources/feed-projection';
import { PackageStore, combine, pairBy } from '../../../game/resources/package-store';
describe('pack by slot or revision', () => {
	it('keeps current stock after a retry and late update, and clones without consuming', () => {
		const store = new PackageStore('slot');
		store.put(1, 0, 7);
		store.put(1, 0, 9);
		expect(store.put(1, 0, 9)).toBe(false);
		expect(store.put(1, 0, 8)).toBe(false);
		const copy = store.clone(1, 4);
		copy.length = 0;
		expect(store.clone(1, 4)).toEqual([9]);
		expect(
			combine(
				[7, 10, 9, 7],
				'slot',
				new Map([
					[7, 0],
					[10, 1],
					[9, 0],
				]),
				2,
			),
		).toEqual([9, 10]);
		expect(combine([7, 10, 9, 7], 'revision', new Map(), 2)).toEqual([10, 9]);
	});
	it('combines local prices and a shared sale for two branches with the same operations', () => {
		const prices = new FeedProjection([1, 1, 2], 0, { list: true, above: Infinity }, 10, [[0], [1], [0, 1]], {
			key: 'slot',
			distribute: [0, 1],
			fetch: [2],
		});
		for (let branch = 0; branch < 2; branch++) {
			expect(prices.publish(branch, branch + 1)).toBe(1);
			prices.deliver(branch, branch + 1);
		}
		expect(prices.publish(2, 3)).toBe(0);
		prices.publish(2, 4);
		expect(prices.read(0).result).toEqual([1, 4]);
		expect(prices.read(1).result).toEqual([2, 4]);
	});
	it('matches all shipments by invoice, independent of input order and unmatched records', () => {
		const rows = pairBy(
			[{ invoice: 10 }, { invoice: 20 }],
			[{ bill: 20 }, { bill: 10 }, { bill: 20 }, { bill: 30 }],
			(l) => l.invoice,
			(r) => r.bill,
		);
		expect(rows.map(({ left, right }) => [left.invoice, right.bill])).toEqual([
			[10, 10],
			[20, 20],
			[20, 20],
		]);
	});
});
describe('rocket kits', () => {
	const [quiet, launch] = kits.cards;
	const surge = kits.extra!.get(launch)!;
	for (const [c, pins] of [
		[quiet, [0, 0, 63, 0]],
		[launch, [62, 1, 1, 0]],
		[surge, [46, 1, 17, 2]],
	] as const) {
		it('can fail and clear ' + c.title, () => {
			const start = kits.run(c, c.start, 25);
			const solution = kits.run(c, pins, 25);
			expect(solution.checks.map((s) => s.value)).toEqual(
				c === quiet ? [100, 0, 0, 0] : c === launch ? [100, 32, 330, 0] : [95.24, 16, 330, 0],
			);
			expect(start.checks.every(passes)).toBe(false);
			expect(solution.checks.every(passes)).toBe(true);
			expect(solution).toEqual(
				kits.run(
					{
						...c,
						id: 'unrelated',
						title: 'Regional inventory',
						sockets: c.sockets.map((s) => ({ ...s, options: s.options.map(() => '?') })),
					},
					pins,
					25,
				),
			);
			expect(kits.run({ ...c, goals: [['writes', 'Smaller limit', 0, true]] }, pins, 25).marks).toEqual(
				solution.marks,
			);
		});
	}
	it('exposes the missing slot, outdated cached copy and rescue by purge', () => {
		const gap = kits.run(launch, [62, 1, 0, 0], 10);
		expect(gap.marks.some((m) => m.slip?.bays[0]?.via === 'missing')).toBe(true);
		const stale = kits.run(surge, [46, 1, 17, 1], 10);
		expect(stale.checks[0].value).toBe(28.57);
		expect(stale.marks.some((m) => m.stale?.includes(0) && m.text.includes('old copy'))).toBe(true);
		expect(gap.marks.every((m) => !m.stale?.length)).toBe(true);
		const fresh = kits.run(surge, [46, 1, 17, 2], 10);
		expect(fresh.marks.some((m) => m.pad === 5 && m.purge && m.component === 0 && m.shelf?.length === 1)).toBe(
			true,
		);
		expect(fresh.marks.every((m) => !m.stale?.length)).toBe(true);
		expect(stale.checks.every(passes)).toBe(false);
	});
	it('can inspect skipped boxes without silently including them in the delivery', () => {
		const unused = kits.run(launch, [62, 0, 1, 0], 25);
		const reply = unused.marks.find((m) => m.slip);
		expect(reply?.stored?.slip.matched).toBe(5);
		expect(reply?.slip?.matched).toBe(1);
		const both = kits.run(launch, [62, 1, 1, 0], 25).marks.find((m) => m.slip);
		expect(both?.stored?.slip.bays).toEqual(reply?.stored?.slip.bays);
		expect(both?.slip?.matched).toBe(6);
		const backlog = kits.run(quiet, quiet.start, 25);
		expect(backlog.marks.some((m) => m.stored?.stale.includes(0))).toBe(true);
	});
	it('starts the scanner on a real clone even within the original request animation', () => {
		const display = new Playback(experiments[1], [62, 1, 1, 0]);
		const reply = display.receipt.marks.findIndex((m) => !!m.slip);
		const at = display.receipt.marks[reply].at;
		display.seek(at, reply);
		expect(display.stations[1].work?.mark.component).toBe(0);
		expect(display.chosen?.stored?.slip.matched).toBe(5);
		display.seek(0);
		expect(display.stations[1].work).toBeUndefined();
	});
	it('reports mismatches and extra pairs on the same order', () => {
		const c = joins.cards[0];
		for (const [pins, results] of [
			[
				[0, 0],
				[0, 2],
			],
			[
				[1, 1],
				[2, 2],
			],
			[
				[2, 2],
				[2, 0],
			],
			[
				[0, 2],
				[0, 0],
			],
		]) {
			const r = joins.run(c, pins, 40);
			expect(r.checks.map((s) => s.value)).toEqual(results);
			expect(r.marks.at(-1)?.slip?.complete).toBe(r.checks.every(passes));
			expect(r.marks.at(-1)?.assemblies).toHaveLength(results[0] + results[1]);
		}
	});
});
