import { describe, expect, it } from 'vitest';
import { juniorRecords } from '../junior-records';
import { passes } from '../playback';
import { recordWins } from './junior-records-fixture';

function board(key: string) {
	return juniorRecords.cards.find((c) => c.id + '/' + c.goal === key)!;
}
function run(key: string, ...pins: number[]) {
	return juniorRecords.run(board(key), pins.length ? pins : recordWins[key], 7143);
}
const counts = (key: string, ...pins: number[]) => run(key, ...pins).checks.map((c) => c.value);

describe('Junior receipt operations', () => {
	for (const card of juniorRecords.cards) {
		const key = card.id + '/' + card.goal;
		it(key + ' grades actual shipments on the same schedule', () => {
			const settings = recordWins[key];
			const result = run(key);
			expect(result.checks.every(passes)).toBe(true);
			expect(run(key, ...card.start).checks.every(passes)).toBe(false);
			expect(juniorRecords.run(card, settings, 4919).checks.every(passes)).toBe(true);
			expect(
				juniorRecords.run(
					{
						...card,
						id: 'unrelated',
						title: 'Test',
						goal: 99,
						sockets: card.sockets.map((s) => ({ ...s, title: '?', options: s.options.map(() => '?') })),
					},
					settings,
					7143,
				),
			).toEqual(result);
			const strict = juniorRecords.run(
				{ ...card, targets: card.targets.map(([k, name]) => [k, name, -1, true]) },
				settings,
				7143,
			);
			expect(strict.checks.every(passes)).toBe(false);
			expect(strict.marks).toEqual(result.marks);
			const shipments = result.marks.filter((m) => m.slip);
			expect(shipments.length).toBeGreaterThan(0);
			expect(shipments.every((m) => m.order && m.request && m.slip?.complete)).toBe(true);
			expect(
				shipments
					.filter((m) => m.request?.operation === 'Read')
					.every((m) => !m.request?.order.actual.length),
			).toBe(true);
		});
	}

	it('traces excess work even when all shipments fit their orders', () => {
		const focus = (key: string) => {
			const sample = run(key, ...board(key).start);
			const check = sample.checks.find((c) => !passes(c))!;
			expect(sample.marks.every((m) => !m.slip || m.slip.complete)).toBe(true);
			return sample.marks[check.focus!];
		};
		const bid = focus('auction-night/1');
		expect(bid.text).toContain('saw 60 at pickup · DB checked against 80');
		expect(bid.input?.order.actual[0].revision).toBe(60);
		expect(run('auction-night/1').review?.box.text).toContain('saw 80 · skipped DB check');
		expect(focus('history-store/3').text).toContain('largest group 365');
	});
	it('replays the actual indexed part, independently of its revision and the desired shipment', () => {
		const card = board('indexes/1');
		const data = card.work;
		if (data.op !== 'replay') throw Error('Expected a receipt roll');
		const corrupted = juniorRecords.run(
			{ ...card, work: { ...data, events: data.events.map((e) => ({ ...e, part: 4 })) } },
			recordWins['indexes/1'],
			7143,
		);
		const delivery = corrupted.review!.box;
		expect(delivery.order?.actual[0]).toMatchObject({ part: 4, revision: 2 });
		expect(delivery.order?.wanted[0]).toMatchObject({ part: 2, revision: 2 });
		expect(corrupted.checks.every(passes)).toBe(false);
		expect(run('indexes/1', 0, 0, 0).review?.box.order?.actual[0]?.revision).toBe(1);
		expect(counts('indexes/1', 1, 1, 1)).toEqual([1, 2]);
		expect(counts('indexes/2', 1, 0, 1)).toEqual([0, 0]);
		expect(counts('indexes/2', 1, 1, 0)).toEqual([1, 2]);
		expect(counts('indexes/2')).toEqual([1, 1]);
	});

	it('distinguishes a saved price from what a viewer sees for six seconds and checks both closing bids', () => {
		const stale = run('auction-night/2', 3, 1, 1, 1, 0);
		expect(stale.checks.slice(-2).map((c) => c.value)).toEqual([2, 1]);
		const miss = stale.marks.find((m) => m.request?.at === 150)!;
		expect(miss.order?.actual[0]).toMatchObject({ revision: 60, via: 'cache' });
		expect(miss.input?.order.actual[0]).toMatchObject({ revision: 80, via: 'primary' });
		const good = run('auction-night/2');
		expect(good.review?.box.request?.at).toBe(4980);
		expect(good.review?.box.at).toBe(5016);
		expect(good.checks.slice(-2).map((c) => c.value)).toEqual([120, 2]);
		expect(good.marks.filter((m) => m.request?.operation === 'Read').map((m) => m.request!.at)).toEqual(
			Array.from({ length: 120 }, (_, i) => (i + 1) * 50),
		);
		const last = good.marks.filter((m) => m.request?.operation === 'Update').slice(-2);
		expect(last.map((m) => [m.request?.at, m.at, m.order?.actual[0].key])).toEqual([
			[4980, 5016, '0 · closed'],
			[5030, 5066, '0 · closed'],
		]);
		expect(counts('auction-night/2', 3, 1, 0, 1, 1).slice(0, 2)).toEqual([1, 1]);
	});

	it('makes two cold spectators compete for the same lot, then serves warm visits without storage', () => {
		const auction = board('auction-night/2');
		if (auction.work.op !== 'guard') throw Error('Expected bids');
		const reads = [50, 50, 60, 60].map((at) => ({ at, key: 0, expected: 60 }));
		const r = juniorRecords.run({ ...auction, work: { ...auction.work, reads } }, [3, 1, 1, 1, 1], 7143);
		const visits = r.marks.filter((m) => m.cacheWork);
		expect(visits.map((m) => [m.op, m.cacheWork!.start, m.cacheWork!.end])).toEqual([
			['read', 50, 51],
			['read', 51, 52],
			['copy', 54, 55],
			['copy', 57, 58],
			['read', 60, 61],
			['read', 61, 62],
			['work', 136, 137],
		]);
		expect(r.marks.filter((m) => m.request?.operation === 'Read').map((m) => m.at)).toEqual([59, 62, 65, 66]);
		expect(r.checks.slice(-2).map((c) => c.value)).toEqual([4, 2]);
	});

	it('exposes a stale fill that arrives after an eviction without a second price check', () => {
		const auction = board('auction-night/2');
		if (auction.work.op !== 'guard') throw Error('Expected bids');
		const reads = [
			{ at: 129, key: 0, expected: 60 },
			{ at: 129, key: 0, expected: 60 },
			{ at: 140, key: 0, expected: 80 },
		];
		const work = { ...auction.work, reads };
		const r = juniorRecords.run({ ...auction, work }, [3, 1, 1, 1, 1], 7143);
		expect(r.checks.slice(-2).map((c) => c.value)).toEqual([2, 2]);
		expect(r.marks.filter((m) => m.op === 'copy' || m.purge).map((m) => [m.op, m.at])).toEqual([
			['copy', 134],
			['work', 137],
			['copy', 138],
		]);
		const last = r.marks.find((m) => m.request?.at === 140)!;
		expect(last.order?.actual[0]).toMatchObject({ revision: 60, via: 'cache' });
		expect(last.input?.order.actual[0]).toMatchObject({ revision: 80, via: 'primary' });
	});

	it('keeps distinct launch IDs when a secondary access path groups a crew and reads the previous month', () => {
		expect(counts('history-store/2', 1, 0, 0)).toEqual([1]);
		expect(counts('history-store/2')).toEqual([5]);
		expect(counts('history-store/3', 1, 1, 0)).toEqual([5, 365]);
		const short = run('history-store/3', 2, 1, 0).marks.find((m) => m.slip)!;
		const full = run('history-store/3').marks.find((m) => m.slip)!;
		expect(short.request).toEqual(full.request);
		expect(short.order?.wanted).toEqual(full.order?.wanted);
		expect([short.at, short.slip?.matched, full.at, full.slip?.matched]).toEqual([22, 5, 36, 10]);
		expect(full.input?.order.actual).toEqual(short.order?.actual);
		expect(full.order?.actual.map((p) => p.key)).toEqual(
			Array.from({ length: 10 }, (_, i) => '1/' + (365 - i)),
		);
		expect(full.order?.actual.slice(5).every((p) => p.via === 'secondary')).toBe(true);
	});

	it('pays for graph lookups and loses recall when a hub changes link order', () => {
		expect(counts('people/2', 1, 1, 0)).toEqual([3]);
		expect(counts('people/2')).toEqual([5]);
		const result = run('people/3');
		expect(result.marks.find((m) => m.order)?.order?.actual.map((p) => [p.part, p.key])).toEqual([
			[3, 'R'],
			[1, 'R'],
			[1, 'R'],
		]);
		const card = board('people/3'),
			work = card.work;
		if (work.op !== 'read' || !work.graph) throw Error('Expected links');
		const reordered = juniorRecords.run(
			{ ...card, work: { ...work, graph: { ...work.graph, late: true } } },
			recordWins['people/3'],
			7143,
		);
		expect(reordered.duration).toBe(result.duration);
		expect(reordered.checks[0].value).toBe(0);
		expect(reordered.marks.find((m) => m.slip)?.slip?.complete).toBe(false);
	});

	it('accepts different leases and checks the surviving stock independently of delivery rate', () => {
		const failed = run('marketplace/1', 0, 2, 1, 1, 1, 2);
		expect(failed.checks.map((c) => c.value)).toEqual([79, 1, 32]);
		expect(failed.review?.box.order?.actual.map((p) => [p.part, p.revision])).toEqual([
			[5, 1],
			[4, 1],
		]);
		expect(run('marketplace/1').review?.box.order?.actual.map((p) => [p.part, p.revision])).toEqual([[4, 1]]);
		expect(counts('marketplace/1')).toEqual([80, 0, 32]);
		expect(counts('marketplace/1', 1, 3, 0, 1, 1, 2)).toEqual([80, 0, 34]);
		expect(counts('marketplace/1', 1, 3, 1, 1, 1, 2)).toEqual([80, 0, 44]);
		expect(counts('marketplace/1', 1, 2, 1, 0, 1, 2)).toEqual([60, 0, 32]);
	});
});
