import { describe, expect, it } from 'vitest';
import { FeedProjection } from '../../../game/resources/feed-projection';
import { PackageStore } from '../../../game/resources/package-store';
import { piece } from '../../../game/resources/order';
import { juniorLine } from '../junior-line';
import { passes } from '../playback';
import { lineWins } from './junior-line-fixture';

const get = (key: string) => juniorLine.cards.find((c) => c.id + '/' + c.goal === key)!;
const run = (key: string, pins = lineWins[key]) => juniorLine.run(get(key), pins, 7143);
const values = (key: string, pins?: number[]) => run(key, pins).checks.map((check) => check.value);

describe('Junior work orders', () => {
	for (const [key, pins] of Object.entries(lineWins)) {
		it(key + ' keeps the same physical demand across labels, retries and target changes', () => {
			const card = get(key);
			for (const seed of [7143, 4919]) {
				const starter = juniorLine.run(card, card.start, seed);
				const win = juniorLine.run(card, pins, seed);
				expect(starter.checks.every(passes)).toBe(false);
				expect(win.checks.every(passes)).toBe(true);
				expect(
					juniorLine.run(
						{
							...card,
							id: 'other',
							title: 'other',
							goal: 21,
							brief: '',
							lesson: '',
							pads: card.pads.map((p) => ({ ...p, name: '?' })),
							sockets: card.sockets.map((s) => ({ ...s, title: '?', options: s.options.map(() => '?') })),
						},
						pins,
						seed,
					),
				).toEqual(win);
				expect(juniorLine.run({ ...card, goals: [] }, pins, seed).marks).toEqual(win.marks);
				for (const receipt of [starter, win]) {
					const examples = receipt.marks.filter((m) => m.slip);
					expect(examples.length).toBeGreaterThan(0);
					expect(examples.every((m) => m.order && m.request && m.request.at <= m.at)).toBe(true);
					for (const { request, key, contents } of examples) {
						if (request?.operation !== 'Read') continue;
						if (request.object === 'Receipt' && contents === 'receipts' && request.order.actual.length) {
							expect(request.order.actual).toEqual([{ ...piece(5, key), stamp: 'ID' }]);
						} else expect(request.order.actual).toEqual([]);
					}
				}
			}
		});
	}
	it('uses the physical contents for worker time while still owing a whole final', () => {
		const key = 'render-farm/3';
		const card = get(key);
		if (card.load.mode !== 'jobs') throw Error();
		const work = card.load.work.map((job, i) => ({
			...job,
			kind: 'anonymous',
			box: i ? job.box : { ...job.box!, payload: job.box!.payload.slice(1) },
		}));
		const result = juniorLine.run({ ...card, load: { ...card.load, work } }, lineWins[key], 7143);
		expect(result.marks.find((m) => m.slip && m.key === 1)).toMatchObject({ at: 5500, slip: { complete: false } });
		expect(result.checks[1].value).toBe(3);
		expect(values(key, [2, 1, 0, 0])).toEqual([100, 3, 29]);
		expect(values(key)).toEqual([100, 4, 35]);
	});
	it('traces invalid IDs to the first failed lookup or upload, keeping later refused polls visible', () => {
		const key = 'upload-intake/2';
		const fast = run(key, [1, 1, 0, 0, 0, 0]);
		expect(fast.checks.map((c) => c.value)).toEqual([4, 7, 4]);
		const miss = fast.marks[fast.checks[0].focus!];
		expect(miss.diagnosis).toEqual({ pad: 1, summary: 'Zoe · Node.js refused first poll · 503' });
		const firstRead = (id: number) => fast.marks.find((m) => m.key === id && m.request?.operation === 'Read');
		expect(firstRead(miss.key)).toBe(miss);
		const retry = fast.marks.find((m) => m.slip && !m.slip.complete)!;
		expect(retry.at).toBeLessThan(miss.at);
		expect(retry.diagnosis?.summary).toBe('Bo · Node.js refused poll · 503');
		expect(firstRead(retry.key)?.input?.text).toContain('Running');

		const slower = run(key, [1, 1, 1, 0, 0, 0]);
		expect(slower.checks.map((c) => c.value)).toEqual([6, 7, 6]);
		expect(slower.marks[slower.checks[0].focus!]).toMatchObject({
			pad: 1,
			stage: 'Refused',
			text: 'Mika · Upload refused behind status checks',
		});
	});
	it('distinguishes finished packages from readable progress and observed receipts', () => {
		const key = 'upload-intake/2';
		const disconnected = [1, 0, 2, 0, 0, 0];
		expect(values(key, disconnected)).toEqual([8, 8, 0]);
		const local = run(key, disconnected);
		const stale = local.marks[local.checks[2].focus!];
		expect(stale.diagnosis).toEqual({ pad: 3, summary: 'Kai · Ready locally → SQL still Queued' });
		expect(stale.stage).toBe('Result');
		expect(stale.input?.text).toContain('Queued saved at');
		expect(stale.request).toMatchObject({ object: 'Receipt', operation: 'Read' });
		expect(stale.order?.wells).toHaveLength(1);
		expect(stale.stale).toEqual([0]);
		expect(stale.contents).toBe('receipts');
		expect(stale.request?.order.actual).toEqual([{ ...piece(5, stale.key), stamp: 'ID' }]);
		expect(stale.input?.order.actual).toEqual([{ ...piece(5, stale.key, 2), stamp: 'Queued' }]);
		expect(stale.order?.actual).toEqual(stale.input?.order.actual);
		expect(stale.order?.wanted).toEqual([{ ...piece(5, stale.key, 4), stamp: 'Completed' }]);
		expect(values(key)).toEqual([8, 8, 8]);
		const slow = run(key, [1, 1, 3, 0, 0, 0]);
		expect(slow.checks.map((c) => c.value)).toEqual([8, 8, 3]);
		const late = slow.marks[slow.checks[2].focus!];
		expect(late.diagnosis).toBeUndefined();
		expect(late.input?.text).toContain('Completed');
		expect(late.slip).toMatchObject({ complete: true, late: true });
		expect(run(key).checks.every((c) => c.focus === undefined)).toBe(true);
		const completed = run(key).marks.filter((m) => m.stage === 'Result');
		expect(completed).toHaveLength(8);
		for (const mark of completed) {
			expect(mark.input?.text).toContain('Completed');
			expect(mark.order?.actual).toEqual([{ ...piece(5, mark.key, 4), stamp: 'Completed' }]);
		}
	});
	it('reads actual staged chunks, cleans up a disconnect and rejects corrupt output', () => {
		const key = 'upload-intake/3';
		const partial = run(key, [1, 1, 2, 0, 1, 0]).marks.find((m) => m.stage === 'Stored')!;
		expect(partial.request?.order.actual).toHaveLength(3);
		expect(partial.order?.actual).toHaveLength(3);
		expect(run(key).review?.box.order?.actual).toHaveLength(0);
		const card = get(key);
		if (card.load.mode !== 'ingest') throw Error();
		const boxes = card.load.boxes!.map((box, i) => (i ? box : { ...box, payload: box.payload.slice(1) }));
		const result = juniorLine.run({ ...card, load: { ...card.load, boxes } }, lineWins[key], 7143);
		expect(result.checks[1].value).toBe(2);
	});
	it('applies the same order stamp across retries and shows the earlier conflicting credit', () => {
		const key = 'receipts/1';
		expect(values(key, [1, 2, 2, 1, 0])[2]).toBe(1);
		const duplicate = run(key, [1, 0, 1, 1, 0]).marks.filter((m) => m.key === 2 && m.stage === 'Ledger');
		expect(duplicate.map((m) => m.order?.actual.length)).toEqual([1, 2]);
		const conflict = run(key, [1, 1, 1, 1, 0]).marks.find((m) => m.input && !m.slip?.complete)!;
		expect(conflict.input?.order.actual[0].key).not.toBe(conflict.key);
		const once = run(key).review!.box;
		expect(once.order?.actual).toEqual(once.input?.order.actual);
		expect(once.order?.actual).toHaveLength(1);
		expect(run('receipts/2', [1, 2, 1, 3, 3]).marks.some((m) => m.stage === 'Held' && m.slip?.late)).toBe(true);
	});
	it('uses the same saved and direct readers in either order, including on the growth shift', () => {
		const first = get('celebrity/1'),
			landing = get('celebrity/2');
		for (const [card, saved, swapped] of [
			[first, [0, 0, 0, 0, 1, 0], [0, 2, 0, 0, 1, 0, 1, 0, 0]],
			[landing, [2, 1, 2, 0, 1, 1], [2, 2, 2, 0, 1, 1, 2, 0, 0]],
			[juniorLine.extra!.get(landing)!, [2, 1, 2, 2, 1, 1], [2, 2, 2, 2, 1, 1, 2, 0, 0]],
		] as const) {
			const old = juniorLine.run(card, saved, 7143);
			expect(old.checks.every(passes)).toBe(true);
			expect(juniorLine.run(card, [...saved, 0, 0, 0], 7143)).toEqual(old);
			expect(juniorLine.run(card, swapped, 4919)).toEqual(old);
		}
	});
	it('coalesces duplicate tools but charges overlapping data sources and merges their rows', () => {
		const key = 'celebrity/2';
		const duplicateFilters = run(key, [2, 2, 2, 0, 1, 1, 0, 0, 0]);
		const duplicateClones = run(key, [2, 1, 2, 0, 1, 1, 2, 0, 0]);
		expect(duplicateFilters.review?.note).toContain('48 DB lookups · 0 box rows examined');
		expect(duplicateClones.review?.note).toContain('48 DB lookups · 448 box rows examined');
		expect(duplicateFilters.marks.find((m) => m.slip)?.routeFault).toMatchObject({
			source: 'clone',
			kind: 'missing',
		});
		expect(duplicateClones.marks.find((m) => m.slip)?.routeFault).toMatchObject({
			source: 'filter',
			kind: 'missing',
		});
		const overlap = run(key, [2, 1, 0, 0, 1, 1, 0, 0, 0]);
		expect(overlap.review?.note).toContain('480 DB lookups · 448 box rows examined · 448 duplicates merged');
		expect(overlap.checks[0].value).toBe(12.5);
		expect(overlap.marks.filter((m) => m.slip).every((m) => m.slip?.complete)).toBe(true);
		const neither = run(key, [2, 1, 2, 0, 1, 1, 0, 1, 1]);
		expect(neither.review?.note).toContain('32 box updates · 0 DB lookups · 0 box rows examined');
		expect(neither.marks.filter((m) => m.slip).every((m) => m.order?.actual.length === 0)).toBe(true);
		expect(neither.marks.some((m) => m.readVia)).toBe(false);
	});
	it('attributes actual membership lookups for two disjoint delivery histories', () => {
		const template = get('celebrity/1');
		if (template.load.mode !== 'projection') throw Error();
		const card = {
			...template,
			id: 'parcel-history',
			load: {
				...template.load,
				duration: 2000,
				load: {
					audiences: [1, 10],
					members: [[0], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]],
					writers: [0],
					burst: 2,
					order: 'revision' as const,
				},
			},
		};
		const result = juniorLine.run(card, [1, 1, 1, 0, 1, 1, 0, 0, 0], 4919);
		const returns = result.marks.filter((m) => m.slip);
		// The first customer has no direct lookup. The second checks an
		// empty saved stack before receiving only the direct entry.
		expect(returns.map((m) => m.order?.actual.map((p) => p.key))).toEqual([[3, 1], [2]]);
		expect(returns.map((m) => m.readVia)).toEqual(['clone', 'both']);
		expect(result.review?.note).toContain('1 box updates · 3 DB lookups · 2 box rows examined');
		expect(result.checks.every(passes)).toBe(true);
	});
	it('checks the order supplied by the crew even when an upsert replaces a launch', () => {
		const key = 'celebrity/2';
		const pages = (pins?: number[]) => run(key, pins).marks.filter((m) => m.slip);
		const right = pages(),
			wrong = pages([2, 1, 2, 0, 0, 1]);
		expect(right).toHaveLength(48);
		expect(wrong).toHaveLength(right.length);
		for (const [i, m] of right.entries()) {
			expect(m.order?.wanted).toEqual(wrong[i].order?.wanted);
			expect(m.slip?.complete).toBe(true);
			expect(wrong[i].slip?.complete).toBe(false);
		}
		expect(right.at(-1)?.order?.actual.map((p) => p.key)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
		expect(wrong.at(-1)?.order?.actual.map((p) => p.key)).toEqual([12, 11, 10, 8, 7, 6, 5, 4, 3]);
		expect(wrong.at(-1)?.text).toContain('Launch #9 replaced by #11');
	});
	it('a matching index costs time on every copy and shortens actual reads', () => {
		const key = 'celebrity/2';
		const scan = [2, 1, 2, 0, 1, 0];
		expect(values(key, scan)).toEqual([2.08, 32, 170, 0]);
		expect(values(key)).toEqual([100, 32, 330, 0]);
		const first = (pins?: number[]) => run(key, pins).marks.find((m) => m.slip)!;
		expect(first(scan).input?.text).toContain('144 rows examined');
		expect(first().input?.text).toContain('9 rows examined');
		expect(first().order?.actual).toEqual(first(scan).order?.actual);
		const extra = juniorLine.extra!.get(get(key))!;
		expect(juniorLine.run(extra, extra.start, 7143).checks[0].value).toBe(85.71);
		expect(juniorLine.run(extra, [2, 1, 2, 2, 1, 1], 7143).checks.every(passes)).toBe(true);
	});
	it('retrieves inventory revisions and delivery receipts through either access path', () => {
		for (const index of ['scan', 'owner'] as const) {
			const rows = new PackageStore('revision', index);
			for (const [owner, id] of [
				[2, 1],
				[5, 2],
				[2, 4],
				[2, 3],
			])
				rows.put(owner, 1, id);
			expect(rows.select(2, 2)).toEqual({ ids: [4, 3], examined: index === 'scan' ? 4 : 2 });
			const feed = new FeedProjection(
				[1, 2],
				0,
				{ list: true, above: Infinity },
				3,
				undefined,
				{ key: 'slot', index, distribute: [0, 1], fetch: [] },
				'revision',
			);
			for (const [source, id] of [
				[0, 1],
				[0, 2],
				[1, 3],
			]) {
				feed.publish(source, id);
				feed.deliver(0, id);
			}
			expect(feed.read(0)).toMatchObject({ expected: [3, 2, 1], result: [3, 2] });
		}
	});
});
