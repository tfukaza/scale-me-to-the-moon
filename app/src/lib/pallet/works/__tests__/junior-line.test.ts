import { describe, expect, it } from 'vitest';
import { FeedProjection } from '../../../game/resources/feed-projection';
import { PackageStore } from '../../../game/resources/package-store';
import { piece } from '../../../game/resources/order';
import { FlightTrace, trafficMarks } from '../flight-trace';
import { juniorLine } from '../junior-line';
import { passes } from '../playback';
import { ReplayPace } from '../replay-pace';
import { lineWins } from './junior-line-fixture';

const get = (key: string) => juniorLine.cards.find((c) => c.id + '/' + c.goal === key)!;
const run = (key: string, pins: readonly number[] = lineWins[key]) => juniorLine.run(get(key), pins, 7143);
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
	it('traces a complete late preview to the queue and separates waiting from slot time', () => {
		const key = 'render-farm/1';
		const shared = run(key, [0, 0, 0, 0]);
		expect(shared.checks.map((c) => c.value)).toEqual([83.3, 4, 29]);
		const miss = shared.marks[shared.checks[0].focus!];
		expect(shared.marks.filter((m) => m.key === 5).map((m) => [m.op, m.at, m.until])).toEqual([
			['wait', 2000, 6000],
			['work', 6000, 6500],
			['reply', 6500, undefined],
		]);
		expect(miss.stage).toBe('Result');
		expect(miss.slip).toMatchObject({ complete: true, late: true });
		expect(miss.order?.actual).toEqual([piece(0, 5)]);
		expect(miss.diagnosis).toEqual({ pad: 1, summary: 'Preview #5 · 4000 ms queued + 500 ms work' });
		expect(shared.fitted?.some((f) => f.encoder)).toBe(false);
		const reserved = run(key, [1, 0, 0, 0]);
		expect(reserved.checks.map((c) => c.value)).toEqual([100, 4, 29]);
		const early = reserved.marks.find((m) => m.key === 5 && m.slip)!;
		expect(early.at).toBe(2500);
		expect(early.diagnosis).toBeUndefined();
		expect(early.slip).toMatchObject({ complete: true, late: false });
		const finals = run('render-farm/3', [2, 1, 0, 0]);
		expect(finals.marks[finals.checks[1].focus!].diagnosis?.summary).toBe(
			'Final #4 · 18000 ms queued + 6000 ms work',
		);
	});
	it('reports queued and active jobs at close without inventing a drop or client return', () => {
		const card = get('render-farm/1');
		if (card.load.mode !== 'jobs') throw Error();
		const load = { ...card.load, duration: 2500, work: card.load.work.filter((w) => w.at <= 2500) };
		const result = juniorLine.run({ ...card, load }, card.start, 7143);
		const open = result.marks.filter((m) => m.completesService);
		expect(open.filter((m) => m.stage === 'Processing').map((m) => m.key)).toEqual([1, 2, 3]);
		expect(open.filter((m) => m.stage === 'Queued').map((m) => m.key)).toEqual([4, 5]);
		expect(open.every((m) => m.at === 2500 && m.from === undefined && m.order?.actual.length === 0)).toBe(true);
		expect(result.marks.some((m) => m.op === 'drop' || m.op === 'reply')).toBe(false);
		expect(result.marks[result.checks[0].focus!]).toMatchObject({ pad: 1, key: 5, stage: 'Queued' });
	});
	it('points to the worker when the render alone exceeds its deadline', () => {
		const card = get('render-farm/1');
		if (card.load.mode !== 'jobs') throw Error();
		const work = card.load.work.map((w) => (w.key === 5 ? { ...w, expiry: w.at + 400 } : w));
		const result = juniorLine.run({ ...card, load: { ...card.load, work } }, [1, 0, 0, 0], 7143);
		const slow = result.marks.find((m) => m.slip && m.key === 5)!;
		expect(slow).toMatchObject({ at: 2500, op: 'reply', pad: 3, slip: { complete: true, late: true } });
		expect(slow.diagnosis).toEqual({ pad: 3, summary: 'Preview #5 · 0 ms queued + 500 ms work' });
	});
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
		expect(result.marks.find((m) => m.slip && m.key === 1)).toMatchObject({
			at: 5500,
			op: 'drop',
			slip: { complete: false },
		});
		expect(result.checks[1].value).toBe(3);
		expect(values(key, [2, 1, 0, 0])).toEqual([100, 3, 29]);
		expect(values(key)).toEqual([100, 4, 35]);
	});
	it('preserves all upload verdicts across the 576 available installations', () => {
		let tested = 0;
		for (const goal of [1, 2, 3]) {
			const key = 'upload-intake/' + goal;
			const layouts = get(key).sockets.reduce<number[][]>(
				(rows, socket) => rows.flatMap((row) => socket.options.map((_, index) => [...row, index])),
				[[]],
			);
			for (const pins of layouts) {
				const [ticket, report, poll, backoff, chunks, cleanup] = pins;
				// The pre-limit winning sets, including every equivalent build.
				const accepted = ticket === 1 && (goal === 1 || (report === 1 && (goal === 2
					? poll === 2 || (poll === 1 && backoff === 1)
					: poll < 3 && chunks === 1 && cleanup === 1)));
				const receipt = run(key, pins);
				expect(receipt.checks.every(passes), key + ' ' + pins.join(',')).toBe(accepted);
				expect(receipt.marks.length).toBeLessThan(500);
				tested++;
			}
		}
		expect(tested).toBe(576);
	});
	it('traces invalid IDs to the first failed lookup or upload, keeping later refused polls visible', () => {
		const key = 'upload-intake/2';
		const fast = run(key, [1, 1, 0, 0, 0, 0]);
		expect(fast.checks.map((c) => c.value)).toEqual([3, 6, 4]);
		const miss = fast.marks[fast.checks[0].focus!];
		expect(miss.diagnosis).toEqual({ pad: 1, summary: 'Luna · Node.js full (8) · first poll · 503' });
		const firstRead = (id: number) => fast.marks.find((m) => m.key === id && m.request?.operation === 'Read');
		expect(firstRead(miss.key)).toBe(miss);
		const retry = fast.marks.find((m) => m.key === 2 && m.slip && !m.slip.complete)!;
		expect(retry.diagnosis?.summary).toBe('Bo · Node.js full (8) · poll · 503');
		expect(firstRead(retry.key)?.input?.text).toContain('Running');

		const slower = run(key, [1, 1, 1, 0, 0, 0]);
		expect(slower.checks.map((c) => c.value)).toEqual([6, 7, 6]);
		const upload = slower.marks[slower.checks[0].focus!];
		expect(upload).toMatchObject({
			at: 1200, pad: 1, stage: 'Refused', bufferFull: 'intake',
			text: 'Mika · Upload refused · Node.js full (8)',
		});
		// A retry can fail before the first invalid ID without invalidating the original ID.
		expect(slower.marks.find((m) => m.slip && !m.slip.complete)!.at).toBeLessThan(upload.at);
		expect(trafficMarks(slower).filter((m) => m.key === 7 && m.from === 0 && m.at === upload.at)).toEqual([upload]);
	});
	it('counts each full intake once across all observers, including those outside the journal sample', () => {
		const key = 'upload-intake/2';
		const fast = run(key, [1, 1, 0, 0, 0, 0]);
		const traffic = trafficMarks(fast);
		const losses = traffic.filter((m) => m.bufferFull).sort((a, b) => a.at - b.at);
		expect(losses).toHaveLength(400);
		expect(losses.filter((m) => m.stage === 'Refused')).toHaveLength(2);
		expect(losses.every((m) => m.pad === 1 && m.from === 0 && m.op === 'drop')).toBe(true);
		expect(losses[0].at).toBeCloseTo(401.864);
		expect(fast.marks.find((m) => m.bufferFull)?.at).toBeCloseTo(420);
		const trace = new FlightTrace(traffic, new ReplayPace(fast));
		for (const [at, count] of [[401, 0], [402, 1], [430, 4], [495, 11], [401, 0], [430, 4]]) {
			trace.seek(at);
			expect(trace.losses.map((l) => l.count)).toEqual(count ? [count] : []);
		}
		expect(trafficMarks(run(key, [1, 1, 1, 0, 0, 0])).filter((m) => m.bufferFull)).toHaveLength(26);
		expect(trafficMarks(run(key)).some((m) => m.bufferFull)).toBe(false);
	});
	it('keeps one example of a repeated rejection and recovery without losing the underlying visits', () => {
		const key = 'upload-intake/2';
		const failed = run(key, get(key).start);
		const replies = failed.marks.filter((m) => m.pad === 0 && m.key === 1 && m.stage === 'Ledger' && m.from === 1);
		expect(replies.slice(1).map((m) => m.text)).toEqual(['Ada · Queued', 'Ada · 503', 'Ada · Queued']);
		for (const m of replies) expect(failed.fitted?.[0].activity).toContain(m);
		const physical = trafficMarks(failed);
		expect(physical.filter((m) => m.bufferFull)).toHaveLength(1457);
		expect(physical.filter((m) => m.pad === 0 && m.op === 'drop')).toHaveLength(77);
		expect(physical.filter((m) => m.from !== undefined)).toHaveLength(2673);
	});
	it('starts the first GET after the ID, and returns the captured SQL receipt through Node.js', () => {
		const r = run('upload-intake/1');
		const job = r.marks.filter((m) => m.key === 1);
		const id = job.find((m) => m.pad === 0 && m.stage === 'Ledger')!;
		const api = job.find((m) => m.pad === 1 && m.op === 'read')!;
		const sql = job.find((m) => m.pad === 4 && m.op === 'read')!;
		const returned = job.find((m) => m.pad === 1 && m.from === 4 && m.at >= sql.at)!;
		const client = job.find((m) => m.request?.operation === 'Read')!;
		expect(id.at).toBeCloseTo(279.86);
		expect(api.departed).toBe(id.at);
		expect(sql.departed).toBe(api.until);
		expect(returned.departed).toBe(sql.until);
		expect(client.departed).toBe(returned.at);
		for (const m of [api, sql, returned, client]) expect(m.at - m.departed!).toBeCloseTo(4);
		expect(client.at).toBeCloseTo(309.73);
		expect(client.order?.actual[0].stamp).toBe('Running');
		const early = run('upload-intake/1', [0, 1, 0, 0, 0, 0]);
		expect(early.marks[early.checks[0].focus!]).toMatchObject({ at: 4, pad: 0, diagnosis: { pad: 1 } });
		const missing = run('upload-intake/1', [2, 0, 0, 0, 0, 0]);
		expect(missing.marks[missing.checks[0].focus!].diagnosis?.pad).toBe(3);
	});
	it('shows a single completion per GET and includes a different final observer’s measured wait', () => {
		const one = run('upload-intake/3');
		for (const key of [1, 2, 3]) {
			const done = one.marks.filter(
				(m) => m.key === key && m.pad === 0 && m.order?.actual[0]?.stamp === 'Completed',
			);
			expect(done).toHaveLength(1);
			expect(done[0].stage).toBe('Result');
		}
		const four = run('upload-intake/2');
		const job = four.marks.filter((m) => m.key === 1);
		const seen = job.find((m) => m.stage === 'Result')!;
		expect(seen.at).toBeCloseTo(1866.55);
		const wait = job.find((m) => m.departed === seen.request!.at && m.from === 0)!;
		expect(wait).toMatchObject({ pad: 1, op: 'wait', waitingFor: 'read' });
		expect(wait.until! - wait.at).toBeCloseTo(29.82);
		const read = job.find((m) => m.pad === 1 && m.at === wait.until)!;
		expect(read.from).toBeUndefined();
		expect(job.find((m) => m.pad === 4 && m.departed === read.until)?.op).toBe('read');
		expect(job.find((m) => m.from === 4 && m.at === seen.departed)?.op).toBe('reply');
		const fast = run('upload-intake/2', [1, 1, 0, 0, 0, 0]);
		const refused = fast.marks[fast.checks[0].focus!];
		expect(refused.at).toBeCloseTo(424);
		expect(fast.marks.filter((m) => m.key === refused.key && m.at === refused.departed && m.from === 0))
			.toMatchObject([{ pad: 1, op: 'drop' }]);
		expect(fast.marks.some((m) => m.key === refused.key && m.pad === 4 && m.departed === refused.departed)).toBe(false);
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
	it('captures the concurrent RAM peak before the final chunk flush, without issuing a reply', () => {
		const key = 'upload-intake/3';
		const whole = run(key, get(key).start);
		expect(whole.checks.map((c) => c.value)).toEqual([3, 3, 3, 34, 0, 0]);
		const peak = whole.marks[whole.checks[3].focus!];
		expect(peak).toMatchObject({ at: 1250, pad: 1, op: 'write', stage: 'Held' });
		expect(peak.diagnosis?.summary).toBe('Node.js RAM · 12 + 12 + 10 = 34 MiB');
		expect(peak.slip).toBeUndefined();
		expect(peak.order?.actual.map((p) => p.key)).toEqual([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
		expect(whole.marks.find((m) => m.stage === 'Stored')).toBeUndefined();
		expect(whole.marks.find((m) => m.stage === 'Discarded')).toMatchObject({
			at: 750, pad: 1, key: 4, text: 'Retake · 6 MiB discarded from RAM',
		});

		const streamed = run(key);
		const flush = streamed.marks[streamed.checks[3].focus!];
		expect(flush.at).toBe(250);
		// The first two files have already flushed their cones. Only their fins remain.
		expect(flush.order?.actual).toEqual([piece(1, 1), piece(1, 2), piece(0, 3), piece(0, 4)]);
	});
	it('shows only the orphaned chunks and the stored data before and after cleanup', () => {
		const key = 'upload-intake/3';
		const keep = run(key, [1, 1, 2, 0, 1, 0]);
		const clean = run(key);
		expect(keep.checks.map((c) => c.value)).toEqual([3, 3, 3, 8, 6, 0]);
		expect(clean.checks.map((c) => c.value)).toEqual([3, 3, 3, 8, 0, 0]);
		const partial = keep.marks[keep.checks[4].focus!];
		expect(partial).toMatchObject({ at: 764, pad: 4, stage: 'Stored', key: 4 });
		expect(partial.request?.order.actual).toEqual([piece(0, 4), piece(1, 4), piece(2, 4)]);
		expect(partial.order?.actual).toEqual(partial.request?.order.actual);
		expect(clean.review?.box.input?.order.actual).toEqual(partial.order?.actual);
		expect(clean.review?.box.order?.actual).toEqual([]);
		const writes = clean.marks.filter((m) => m.pad === 4 && m.op === 'write' && m.until !== undefined);
		expect(writes).toHaveLength(26);
		expect(keep.marks.filter((m) => m.pad === 4 && m.op === 'write' && m.until !== undefined)).toHaveLength(25);
		expect(writes.filter((m) => m.at >= 754 && m.at < 764).map((m) => [m.at, m.until])).toEqual([
			[754, 756.5], [756.5, 759], [759, 761.5], [761.5, 764],
		]);
		const retake = clean.marks.filter((m) => m.key === 4 && m.at >= 754 && m.at < 800);
		expect(retake.map((m) => [m.pad, m.op, m.departed, m.at, m.until])).toEqual([
			[4, 'wait', 750, 754, 761.5],
			[4, 'write', undefined, 761.5, 764],
			[4, 'write', undefined, 764, undefined],
			[1, 'reply', 764, 768, undefined],
			[4, 'write', 768, 772, 774.5],
			[4, 'write', undefined, 774.5, undefined],
			[1, 'reply', 774.5, 778.5, undefined],
		]);
		expect(clean.review?.box).toMatchObject({
			at: 774.5, stage: 'Deleted', key: 4, purge: true, completesService: true,
		});
		const staged = retake.find(m => m.stage === 'Stored')!;
		expect(staged.at).toBe(764);
		expect(staged.order?.actual).toEqual(clean.review?.box.input?.order.actual);
		expect(staged.slip?.complete).toBe(true);
		expect(staged.request).toBe(clean.review?.box.request);
		expect(retake.find(m => m.withdrawal)).toMatchObject({ at: 772, until: 774.5, stockKey: 4 });
		expect(retake.some(m => m.op === 'drop')).toBe(false);
		const pace = new ReplayPace(clean);
		expect(pace.screenAt(774.5) - pace.screenAt(772)).toBeGreaterThanOrEqual(600);
		expect(clean.review?.box.text).toBe('Retake · 6 MiB deleted');
		expect(clean.marks.filter((m) => m.slip && m.key !== 4)).toEqual(keep.marks.filter((m) => m.slip && m.key !== 4));
		const early = run(key, [0, 1, 2, 0, 1, 1]);
		expect(early.checks[5].value).toBe(1);
		expect(early.marks[early.checks[5].focus!]).toMatchObject({ key: 4, stage: 'Ledger' });
	});
	it('rejects corrupt upload output', () => {
		const key = 'upload-intake/3';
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
		expect(duplicate.map((m) => m.text)).toEqual([
			'#2 · Saved 10 points · ACK lost',
			'#2 · Duplicate credit · 10 → 20 points',
		]);
		const conflict = run(key, [1, 1, 1, 1, 0]).marks.find((m) => m.input && !m.slip?.complete)!;
		expect(conflict.input?.order.actual[0].key).not.toBe(conflict.key);
		expect(conflict.text).toBe('#1 · Buyer 1 matched #2 · 0 points');
		const once = run(key).review!.box;
		expect(once.text).toBe('#2 · Already credited · 10 points');
		expect(once.order?.actual).toEqual(once.input?.order.actual);
		expect(once.order?.actual).toHaveLength(1);
		expect(run('receipts/2', [1, 2, 1, 3, 3]).marks.some((m) => m.stage === 'Held' && m.slip?.late)).toBe(
			true,
		);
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
