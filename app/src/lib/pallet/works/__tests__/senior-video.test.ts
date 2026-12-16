import { expect, it } from 'vitest';
import { videoActs, videoMetrics as m } from '../../../campaign/video-acts';
import type { Trace } from '../../../factory/workload';
import { Slip } from '../fleet-model';
import { packetContents } from '../../../game/packet-mark';
import { evidence, passes, Playback } from '../playback';
import { seniorVideo as archive } from '../senior-video';
import { ArchiveOrders, lostAfterReceipt } from '../senior-video-orders';
import { seniorVideoWins as wins } from './senior-video-wins';

const { cards, run } = archive;
const testBuild = (i: number, changes: Record<number, number> = {}) =>
	run(cards[i], Object.assign([...wins[i]], changes), 7143);
const values = (i: number, changes: Record<number, number> = {}) =>
	testBuild(i, changes).checks.map((c) => c.value);
function replay(card: (typeof cards)[number], pins: readonly number[]) {
	return new Playback(
		{
			card,
			rank: 'Senior',
			chapter: card.title,
			key: card.id,
			total: cards.length,
			measure: (p) => run(card, p, 7143),
		},
		pins,
	);
}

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
	expect(values(0)).toEqual([105, 63, 0, 0, 43.64, 8]);
	expect(testBuild(0, { 1: 0, 2: 1 }).checks.every(passes)).toBe(true);
	expect(values(0, { 1: 2 })).toEqual([65, 25, 0, 0, 51.64, 8]);
});

it('needs stored builds even with fast acknowledgements and allows the last build to be in flight', () => {
	for (const seed of [7143, 4919]) {
		const queued = Object.assign([...cards[0].start], { 6: 1 });
		const empty = run(cards[0], queued, seed);
		expect(empty.checks.map((c) => c.value)).toEqual([58, 34, 0, 0, 35.64, 0]);
		expect(empty.checks.filter((c) => !passes(c)).map((c) => c.name)).toEqual(['Builds ready']);
		expect(firstMiss(empty).diagnosis).toEqual({ pad: 3, summary: '8 queued · 0 FFmpeg · 0 S3' });
		for (const pins of [Object.assign([...queued], { 7: 1 }), Object.assign([...cards[0].start], { 2: 1 })]) {
			const staffed = run(cards[0], pins, seed);
			expect(staffed.checks.at(-1)?.value).toBe(7);
			expect(staffed.checks.every(passes)).toBe(true);
			expect(run(cards[1], pins, seed).checks.every(passes)).toBe(false);
		}
	}
});

it('keeps the previous worker and counter promises during a power cut', () => {
	for (const seed of [7143, 4919]) {
		const unplug = (slot: number) => run(cards[4], Object.assign([...wins[4]], { [slot]: 0 }), seed);
		const workers = unplug(7);
		expect(workers.checks.filter((c) => !passes(c)).map((c) => c.name)).toEqual(['Unfinished']);
		expect(workers.review?.note).toContain('0 builds ready');
		expect(firstMiss(workers).diagnosis?.pad).toBe(3);
		const counter = unplug(9);
		expect(counter.checks.filter((c) => !passes(c)).map((c) => c.name)).toEqual(['Count delay']);
		expect(evidence(firstMiss(counter))).toBe('Stamp logged · No batch counted');
	}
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
	expect(commit.departed).toBe(cpu.until);
	expect(commit.arrived).toBeCloseTo(cpu.until! + 4);
	expect(commit.at).toBeCloseTo(cpu.until! + 154);
	const log = r.fitted![1].activity!;
	const reply = log.find((m) => m.deliveryId === cpu.deliveryId && m.from === 4)!;
	expect(reply.departed).toBe(commit.at);
	expect(reply.at).toBeCloseTo(commit.at + 2);
	expect(log.some((m) => m.pad === 3 || m.from === 3)).toBe(false);
	const refused = r.marks.find((m) => m.text.includes('No build receipt.'))!;
	expect(r.marks.filter((m) => m.key === refused.key && m.pad > 0).map((m) => m.op)).toEqual(['drop']);
	expect(log.some((m) => m.deliveryId === refused.deliveryId && m.op === 'reply')).toBe(false);
});

it('releases the inline CPU for a read while the build client still waits for S3', () => {
	const p = replay(cards[0], cards[0].start);
	const { marks } = p.receipt;
	const build = marks.find((m) => m.pad === 1 && m.op === 'work' && m.deliveryId !== undefined)!;
	const job = marks.filter((m) => m.deliveryId === build.deliveryId);
	const saving = job.find((m) => m.waitingFor === 'write')!;
	const stored = job.find((m) => m.pad === 4 && m.op === 'write')!;
	const receipt = job.find((m) => m.pad === 0 && m.op === 'reply')!;
	const read = marks.find((m) => m.pad === 1 && m.op === 'work' && m.at > saving.at)!;
	expect(build.until).toBe(stored.departed);
	expect(build.until!).toBeLessThan(saving.at);
	expect(read.deliveryId).toBeUndefined();
	expect(saving.until).toBe(stored.at);
	expect(receipt.at).toBeGreaterThan(stored.at);
	p.seek(read.at);
	expect(p.stations[1].work?.mark).toBe(read);
	expect(p.stations[4].encoder?.saving).toBe(saving);
});

it('distinguishes fiber arrival, broker admission, immediate pickup and the actual acknowledgement', () => {
	const r = testBuild(1);
	const log = r.fitted![1].activity!;
	expect(log).toBe(r.fitted![3].activity);
	expect(log).toBe(r.fitted![4].activity);
	expect(log.every((m, i) => !i || m.at >= log[i - 1].at)).toBe(true);
	const receipt = r.marks.find((m) => m.stage === 'Queued')!;
	const job = log.filter((m) => m.deliveryId === receipt.deliveryId);
	const [cpu, admission, pickup, ack, delivered, saving, commit] = job;
	expect(cpu).toMatchObject({ key: 265, from: 0, pad: 1, departed: 375, arrived: 379 });
	expect(cpu.at).toBeCloseTo(390.364);
	expect(admission.departed).toBe(cpu.until);
	expect(admission.arrived).toBeCloseTo(421.636);
	expect(admission.at).toBeCloseTo(422.136);
	expect(pickup).toMatchObject({ from: 3, pad: 4, departed: admission.at, at: admission.at });
	expect(ack).toMatchObject({ from: 3, pad: 1, op: 'reply', departed: admission.at });
	expect(ack.at).toBeCloseTo(424.136);
	expect(delivered.departed).toBe(ack.at);
	expect(delivered.arrived).toBeCloseTo(426.136);
	expect(delivered.at).toBe(426); // The original rounded customer result is kept.
	expect(delivered).toBe(receipt);
	expect(r.marks).not.toContain(ack);
	expect(saving.from).toBeUndefined(); // FFmpeg and S3 share a pad.
	expect(saving.departed).toBe(pickup.until);
	expect(saving.arrived).toBeCloseTo(1146.136);
	expect(saving.at).toBeCloseTo(1146.864);
	expect(commit.at).toBe(saving.until);
});

it('carries exactly one set of input and return hops for each accepted job through the surge', () => {
	for (const [i, pins, count, dispatched] of [
		[1, wins[1], 72, 72],
		[5, cards[5].start, 170, 166],
		[5, wins[5], 167, 167],
	] as const) {
		const p = replay(cards[i], pins);
		const r = p.receipt;
		const log = r.fitted![1].activity!;
		const hops = log.filter((m) => m.deliveryId !== undefined && m.from !== undefined);
		const flights = p.flights.legs.filter((f) => f.mark.deliveryId !== undefined);
		expect(flights).toHaveLength(count * 4 + dispatched);
		expect(new Set(flights.map((f) => f.mark)).size).toBe(hops.length);
		expect(flights.every((f) => p.wires.some(([a, b]) => f.cable === 10 * a + b))).toBe(true);
		for (const m of r.marks) {
			if (m.deliveryId !== undefined && m.from !== undefined) expect(hops).toContain(m);
		}
		for (const [from, pad] of [
			[0, 1],
			[1, 3],
			[3, 1],
			[1, 0],
		]) {
			const path = hops.filter((m) =>
				(m.from === from || (from === 1 && m.from === 6)) && (m.pad === pad || (pad === 1 && m.pad === 6)),
			);
			expect(path).toHaveLength(count);
			expect(new Set(path.map((m) => m.deliveryId)).size).toBe(count);
			expect(path.every((m) => m.departed! < m.arrived!)).toBe(true);
		}
		for (const ingress of hops) {
			if (ingress.from !== 0) continue;
			const host = ingress.pad;
			const legs = hops.filter((m) => m.deliveryId === ingress.deliveryId);
			expect(legs).toEqual(expect.arrayContaining([
				expect.objectContaining({ from: host, pad: 3 }),
				expect.objectContaining({ from: 3, pad: host }),
				expect.objectContaining({ from: host, pad: 0 }),
			]));
		}
		const pickups = hops.filter((m) => m.from === 3 && m.pad === 4);
		expect(pickups.every((m) => m.departed === m.at)).toBe(true);
		expect(pickups).toHaveLength(dispatched);
	}
	const surge = testBuild(1).fitted![3].activity!.filter((m) => m.key === 228);
	const waiting = surge.find((m) => m.from === 1 && m.pad === 3)!;
	const taken = surge.find((m) => m.from === 3 && m.pad === 4)!;
	expect(waiting.at).toBeCloseTo(4005.136);
	expect(taken.at).toBeCloseTo(4058.136);
	expect(taken.departed).toBe(waiting.until);
});

it('lights the real cable only at dispatch, including the unsampled second upload', () => {
	const p = replay(cards[1], wins[1]);
	for (const [id, start] of [
		[24, 422.136],
		[56, 922.136],
	]) {
		const pulse = (from: number, pad: number) =>
			p.flights.visible.find((f) => f.mark.deliveryId === id && f.mark.from === from && f.mark.pad === pad);
		p.seek(start - 2);
		expect(pulse(1, 3)?.cable).toBe(13);
		expect(pulse(3, 4)).toBeUndefined();
		p.seek(start + 1);
		expect(pulse(3, 4)?.cable).toBe(34);
		expect(pulse(3, 1)).toMatchObject({ cable: 13, reverse: true, hue: 'reply' });
		p.seek(start - 2);
		expect(pulse(3, 4)).toBeUndefined();
	}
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

it('replays all queue admissions and pickups without extra customer stops or a longer clock', () => {
	const idle = replay(cards[1], Object.assign([...wins[1]], { 7: 0 }));
	const line = idle.stations[3].line;
	const { receipt } = idle;
	const log = receipt.fitted![3].activity!;
	expect(log).toBe(receipt.fitted![4].activity);
	const arrivals = log.filter((m) => m.pad === 3 && m.op === 'wait');
	expect(arrivals).toHaveLength(72);
	expect(new Set(arrivals.map((m) => m.deliveryId)).size).toBe(72);
	expect(log.filter((m) => m.from === 3 && m.pad === 4)).toHaveLength(0);
	expect(log.filter((m) => m.from === 3 && m.pad === 1 && m.op === 'reply')).toHaveLength(72);
	expect(receipt.marks.filter((m) => m.stage === 'Queued').length).toBeLessThan(12);
	expect(idle.pace.length).toBeCloseTo(24000);
	for (const [at, count] of [
		[0, 0],
		[5000, 17],
		[18000, 52],
		[24000, 72],
		[3200, 7],
		[24000, 72],
	]) {
		idle.seek(at);
		expect(line.depth).toBe(count);
		expect(idle.stations[4].encoder?.lights).toBe(0);
	}

	const ready = replay(cards[1], wins[1]);
	// This worker was missing from the sparse customer trace.
	ready.seek(1147);
	const encoder = ready.stations[4].encoder!;
	expect(encoder.active?.key).toBe(540);
	expect(encoder.saving?.key).toBe(265);
	expect(encoder.lights).toBe(2);
	expect(ready.receipt.marks).not.toContain(encoder.active);
	ready.seek(5000);
	expect(encoder.lights).toBe(15);
	ready.seek(ready.receipt.duration);
	expect(ready.stations[3].line.depth).toBe(0);
	expect(encoder.lights).toBe(3);
	expect(ready.passed).toBe(true);
});

it('keeps separate deliveries for identical models on one FIFO, including at the deadline', () => {
	const c = cards[5];
	const classes = c.load.classes.map((t) => (t.op === 'upload' ? { ...t, hot: 1 } : t));
	const sameModel = { ...c, load: { ...c.load, classes } };
	const p = replay(sameModel, Object.assign([...wins[5]], { 7: 1 }));
	const log = p.receipt.fitted![3].activity!;
	const arrivals = log.filter((m) => m.pad === 3 && m.op === 'wait');
	const work = log.filter((m) => m.from === 3 && m.op === 'work');
	expect(arrivals).toHaveLength(171);
	expect(arrivals.every((m) => m.key === 0 && m.deliveryId !== undefined)).toBe(true);
	expect(new Set(arrivals.map((m) => m.deliveryId)).size).toBe(arrivals.length);
	expect(work).toHaveLength(84);
	expect(work.map((m) => m.deliveryId)).toEqual(arrivals.slice(0, 84).map((m) => m.deliveryId));
	expect(work.every((m, i) => m.at === arrivals[i].until)).toBe(true);
	expect(p.receipt.marks.length).toBeLessThan(400);
	expect(log.length).toBeLessThan(7 * arrivals.length + p.receipt.marks.length);
	for (const [at, count] of [
		[30000, 87],
		[5000, 16],
		[9000, 28],
		[30000, 87],
	]) {
		p.seek(at);
		const line = p.stations[3].line;
		const picked = work.filter((m) => m.at <= at).length;
		expect(line.depth).toBe(count);
		expect(line.places.slice(0, 8).map((m) => m.id)).toEqual(
			arrivals.slice(picked, picked + 8).map((m) => m.deliveryId),
		);
		expect(p.stations[4].encoder?.lights).toBe(3);
	}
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

it('traces worker contention to the sample’s own measured broker wait, separately from ready p95', () => {
	const r = testBuild(5, { 7: 1 });
	const job = firstMiss(r);
	expect(r.checks.find((c) => c.name === 'Ready p95')?.value).toBe(15.6);
	expect(job.diagnosis).toEqual({ pad: 4, summary: '#777 · 15.47 s waiting for FFmpeg' });
	const events = r.fitted![3].activity!.filter((m) => m.deliveryId === job.deliveryId);
	const accepted = events.find((m) => m.pad === 3)!;
	const pickup = events.find((m) => m.from === 3 && m.pad === 4)!;
	expect(pickup.at - accepted.at).toBeCloseTo(15466.75);
	expect(job.text).toContain('16369 ms');
	expect(job.text).toContain('15467 ms in RabbitMQ');
	const clear = testBuild(5);
	expect(clear.marks[clear.checks.find((c) => c.name === 'Ready p95')!.focus!].diagnosis).toBeUndefined();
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

it('the local tool frees its CPU during the S3 write and a subscription keeps a real wire', () => {
	const local = replay(cards[0], wins[0]);
	expect(local.bays[1]?.installed).toBe(true);
	local.seek(2800);
	expect(local.stations[1].local?.mark).toMatchObject({ key: 265, localWorkKind: 'ffmpeg' });
	local.seek(2995);
	expect(local.stations[1].local).toBeUndefined();
	const idle = replay(cards[0], Object.assign([...wins[0]], { 7: 1 }));
	expect(idle.wires).not.toContainEqual([3, 4]);
	expect(idle.receipt.marks.some(m => m.op === 'work' && m.pad === 4 && m.workerSlot !== undefined)).toBe(false);
	const async = replay(cards[0], Object.assign([...cards[0].start], { 6: 1, 7: 1 }));
	expect(async.bays[1]?.installed).toBe(false);
	expect(async.wires).toContainEqual([3, 4]);
	expect(async.passed).toBe(true);
	expect(local.passed).toBe(true);
});
