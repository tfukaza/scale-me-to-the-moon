import { expect, it } from 'vitest';
import { videoActs, videoMetrics as m } from '../../../campaign/video-acts';
import type { Trace } from '../../../factory/workload';
import { Slip } from '../fleet-model';
import { packetContents } from '../../../game/packet-mark';
import { evidence, passes } from '../playback';
import { seniorVideo as archive } from '../senior-video';
import { ArchiveOrders, lostAfterReceipt } from '../senior-video-orders';
import { seniorVideoWins as wins } from './senior-video-wins';

const { cards, run } = archive;
const testBuild = (i: number, changes: Record<number, number> = {}) =>
	run(cards[i], Object.assign([...wins[i]], changes), 7143);
const values = (i: number, changes: Record<number, number> = {}) =>
	testBuild(i, changes).checks.map((c) => c.value);

function firstMiss(r: ReturnType<typeof testBuild>) {
	return r.marks[r.checks.find((check) => !passes(check))!.focus!];
}

it('locates the example queue separately from the percentile and physical delivery', () => {
	const r = testBuild(0, { 1: 0, 3: 1 });
	expect(r.checks[0].value).toBe(240);
	const slow = firstMiss(r);
	expect(slow.pad).toBe(0);
	expect(slow.diagnosis?.pad).toBe(1);
	expect(evidence(slow)).toBe('Model 67 · 274 ms · Node.js A queue 217 ms');
	expect(slow.text).toContain('Node.js A (217 ms waiting) → PostgreSQL');
});

it('separates the elapsed wait from the refused lock and tracks a lost upstream reply', () => {
	for (const seed of [7143, 4919]) {
		const blocked = firstMiss(run(cards[3], cards[3].start, seed));
		expect(blocked.pad).toBe(0);
		expect(blocked.diagnosis?.pad).toBe(2);
		expect(blocked.request?.object).toBe('Receipt');
		expect(packetContents(blocked, true)).toBe('receipts');
		expect(packetContents(blocked, false)).toBe('receipts');
		expect(evidence(blocked)).toContain('would time out waiting for the row lock on model 0');
		const ms = Math.round(blocked.at - blocked.request!.at);
		expect(blocked.text).toContain(
			ms + ' ms · Cloudflare → Node.js A (' + (seed === 7143 ? 3 : 1) + ' ms waiting) → PostgreSQL (refused)',
		);
		const offline = firstMiss(run(cards[4], cards[4].start, seed));
		expect(offline.diagnosis?.pad).toBe(1);
		expect(evidence(offline)).toContain('Node.js A');
	}
});

for (const [i, card] of cards.entries()) {
	it(card.title + ' keeps the floor and breaks the previous design', () => {
		expect(card.load.id).toBe(videoActs[i].id);
		expect(card.sockets).toBe(cards[0].sockets);
		if (i) expect(card.start).toEqual(wins[i - 1]);
		for (const seed of [7143, 4919]) {
			for (const pins of [card.start, wins[i]]) {
				const r = run(card, pins, seed);
				expect(r.checks.every(passes)).toBe(pins === wins[i]);
				expect(r.review?.box.request).toBeDefined();
				expect(r.marks.length).toBeLessThan(400);
				expect(
					r.marks.every(
						(x, n) =>
							x.at >= 0 &&
							x.at <= r.duration &&
							(!n || x.at >= r.marks[n - 1].at) &&
							!!card.pads[x.pad] &&
							(x.from === undefined || !!card.pads[x.from]) &&
							(!x.slip || (x.request && x.order && x.request.at <= x.at)),
					),
				).toBe(true);
				for (const c of r.checks.filter((c) => !passes(c))) expect(r.marks[c.focus!]?.text).toBeTruthy();
			}
		}
	});
}

it('allows vertical or horizontal growth and charges for unnecessary equipment', () => {
	expect(values(0)).toEqual([105, 63, 0, 0, 43.64]);
	expect(testBuild(0, { 1: 0, 2: 1 }).checks.every(passes)).toBe(true);
	expect(values(0, { 1: 2 })).toEqual([65, 25, 0, 0, 51.64]);
});

it('runs three physical parts through RabbitMQ, FFmpeg and S3 after the early receipt', () => {
	const unstaffed = testBuild(1, { 7: 0 });
	expect(unstaffed.checks.map((c) => c.value)).toEqual([85, 49, 51, NaN, 0, 72, 35.64]);
	expect(firstMiss(unstaffed).diagnosis).toEqual({ pad: 3, summary: '72 queued · 0 FFmpeg · 0 S3' });
	expect(unstaffed.marks.some((m) => m.pad === 4 && m.from === 3)).toBe(false);
	const r = testBuild(1);
	expect(r.checks.map((c) => c.value)).toEqual([85, 151, 51, 1, 0, 2, 51.64]);
	const first = r.marks.find((x) => x.stage === 'Queued')!;
	expect(first.request?.order.actual.map((p) => p.part)).toEqual([0, 4, 2]);
	expect(first.order?.actual).toHaveLength(1);
	expect(first.order?.actual[0].stamp).toBe('Queued');
	expect(packetContents(first, true)).toBeUndefined();
	expect(packetContents(first, false)).toBe('receipts');
	const ready = r.marks.find((x) => x.stage === 'Stored' && x.request?.at === first.request!.at)!;
	expect(ready.request).toBe(first.request);
	expect(ready.input?.order).toEqual(first.order);
	expect(ready.order?.actual).toEqual(first.request?.order.actual);
	expect(ready.at - first.at).toBeGreaterThan(700);
	const job = r.marks.filter((m) => m.key === first.key);
	const enqueue = job.find((m) => m.pad === 3 && m.op === 'wait')!;
	const encode = job.find((m) => m.pad === 4 && m.from === 3)!;
	const upload = job.find((m) => m.waitingFor === 'write')!;
	const stored = job.find((m) => m.pad === 4 && m.op === 'write')!;
	expect(enqueue.until).toBe(encode.at);
	expect(encode.at).toBeLessThan(first.at);
	expect(encode.until! - encode.at).toBeCloseTo(720);
	expect(upload.at).toBeGreaterThan(encode.until!);
	expect(upload.until).toBe(stored.at);
	expect(stored.at - upload.at).toBeCloseTo(150);
	expect(stored.at).toBeLessThan(ready.at);
	const short = run({ ...cards[1], raw: [0] }, wins[1], 7143);
	expect(short.checks[3].value).toBeLessThan(r.checks[3].value);
});

it('keeps inline builds on Node.js, with no fake work after refusal or FFmpeg on S3 reads', () => {
	const r = run(cards[1], cards[1].start, 7143);
	expect(r.fitted?.[4].encoder?.slots).toBe(0);
	expect(r.marks.some((m) => m.pad === 4 && m.op === 'read')).toBe(true);
	expect(r.marks.some((m) => m.pad === 4 && m.from === 3)).toBe(false);
	const cpu = r.marks.find((m) => m.text.includes('built inline'))!;
	expect(cpu.until! - cpu.at).toBeCloseTo(340.909);
	const commit = r.marks.find((m) => m.key === cpu.key && m.pad === 4 && m.op === 'write')!;
	expect(commit.from).toBe(1);
	expect(commit.at).toBeCloseTo(cpu.until! + 154);
	const refused = r.marks.find((m) => m.text.includes('No build receipt.'))!;
	expect(r.marks.filter((m) => m.key === refused.key && m.pad > 0).map((m) => m.op)).toEqual(['drop']);
});

it('separates the closing backlog into untouched, active and storing builds without a phantom write', () => {
	const r = run(cards[5], cards[5].start, 7143);
	const held = firstMiss(r);
	expect(held).toMatchObject({
		at: r.duration,
		key: 982,
		diagnosis: { pad: 4, summary: '4 queued · 4 FFmpeg · 1 S3' },
	});
	expect(held.input?.order.actual[0].stamp).toBe('Queued');
	const active = r.marks.filter((m) => m.pad === 4 && m.op === 'work' && m.until! > r.duration);
	expect(active.map((m) => m.key)).toEqual([247, 320, 432, 537]);
	const job = r.marks.filter((m) => m.key === held.key);
	const work = job.find((m) => m.from === 3)!;
	expect(work.at).toBeCloseTo(29126.386);
	expect(work.until).toBeCloseTo(29846.386);
	const write = job.find((m) => m.waitingFor === 'write')!;
	expect(write.at).toBeCloseTo(29850.432);
	expect(write.until).toBeCloseTo(30000.432);
	expect(job.some((m) => m.pad === 4 && m.op === 'write')).toBe(false);
});

it('makes the two caches serve independent orders on the same load', () => {
	const r = testBuild(2);
	expect(r.checks.map((c) => c.value)).toEqual([97, 64, 53, 0, 3, 64.44]);
	expect(values(2, { 5: 0 })).toEqual([2063, 64, 53, 0, 3, 59.44]);
	expect(values(2, { 0: 0 })[1]).toBeGreaterThan(300);
	for (const object of ['Package', 'Blueprint']) {
		const t = r.marks.find((x) => x.request?.object === object && x.order?.actual[0]?.via === 'cache')!;
		expect(t.request?.order.actual).toEqual([]);
		expect(t.slip?.complete).toBe(true);
	}
});

it('counts completed batches separately from log acknowledgements and critical row writes', () => {
	const noReader = testBuild(3, { 9: 0 });
	expect(noReader.checks[2].value).toBeNaN();
	expect(noReader.review?.note).toContain('0 stamps counted');
	expect(noReader.review?.box.request?.object).toBe('Receipt');
	expect(noReader.review?.box.stage).toBe('Ledger');
	expect(firstMiss(noReader).diagnosis?.pad).toBe(5);
	expect(evidence(firstMiss(noReader))).toBe('Stamp logged · No batch counted');
	expect(testBuild(3).review?.note).toContain('2774 stamps counted');
	expect(values(3, { 8: 0 })[3]).toBe(38.3);
});

it('retains a second working design across site loss and grades the final backlog', () => {
	expect(values(4, { 5: 1 })[1]).toBe(2058);
	expect(testBuild(4, { 5: 1, 4: 3 }).checks.every(passes)).toBe(true);
	expect(values(4, { 4: 0 })[0]).toBeGreaterThan(5);
	const held = testBuild(5, { 7: 2 });
	expect(held.checks.filter((c) => !passes(c)).map((c) => [c.name, c.value])).toEqual([['Unfinished', 9]]);
	expect(held.marks[held.checks.at(-1)!.focus!].stage).toBe('Held');
	expect(values(5)).toEqual([180, 239, 118, 1, 1, 2.7, 84125, 0, 0]);
	expect(held.review?.note).toContain('9 unfinished · 4 failed before receipt · 0 lost after receipt');
	expect(testBuild(5).review?.note).toContain(
		'0 unfinished · 7 failed before receipt · 0 lost after receipt',
	);
});

it('keeps a lost acknowledged build visible even when the queue is empty', () => {
	const orders = new ArchiveOrders();
	const submit: Trace = {
		id: 1,
		op: 'upload',
		kind: 'edit',
		key: 12,
		start: 10,
		ms: 20,
		steps: [{ name: 'RabbitMQ', kind: 'broker', wait: 0 }],
		ok: true,
		version: 1,
		expected: 1,
	};
	orders.observe(submit);
	orders.observe({ ...submit, id: 2, key: 13, start: 40, ok: false });
	orders.observe({
		...submit,
		id: 3,
		op: 'store',
		start: 990,
		origin: submit.start,
		steps: [{ name: 'S3', kind: 'object', wait: 0 }],
		ok: false,
	});
	const metrics = orders.metrics({
		[m.uploadsStored]: 0,
		[m.uploadsProcessing]: 0,
		[m.uploadsFailed]: 2,
		[m.egress]: 0,
		[m.lease]: 1,
		[m.cost]: 1,
		[m.viewsCounted]: 0,
	});
	const board = cards[5];
	const slip = new Slip(30000);
	orders.describe(slip, board, metrics);
	const target = board.load.targets.find((t) => t.metric === lostAfterReceipt)!;
	const receipt = slip.receipt([[target.metric, target.metric, target.threshold, target.maximum]], metrics);
	expect(receipt.checks[0].value).toBe(1);
	expect(passes(receipt.checks[0])).toBe(false);
	expect(receipt.marks[receipt.checks[0].focus!].text).toContain('Model 12 · Lost after receipt.');
	expect(receipt.marks.some((x) => x.stage === 'Held')).toBe(false);
});

it('replays all marks independently of story, labels and thresholds', () => {
	const c = cards[2],
		pins = wins[2],
		base = run(c, pins, 7143);
	const renamed = {
		...c,
		id: 'test',
		title: 'test',
		goal: 7,
		brief: 'Changed',
		pads: c.pads.map((p) => ({ ...p, name: 'pad' })),
		sockets: c.sockets.map((s) => ({ ...s, title: 'part', options: s.options.map(() => '-') })),
		load: { ...c.load, id: 'renamed', title: 'other', objective: 'test' },
	};
	expect(run(renamed, pins, 7143)).toEqual(base);
	const tight = run(
		{ ...c, load: { ...c.load, targets: c.load.targets.map((t) => ({ ...t, threshold: 0 })) } },
		pins,
		7143,
	);
	expect(tight.checks.every(passes)).toBe(false);
	expect(tight.checks.map((c) => c.value)).toEqual(base.checks.map((c) => c.value));
	expect(tight.marks).toEqual(base.marks);
});
