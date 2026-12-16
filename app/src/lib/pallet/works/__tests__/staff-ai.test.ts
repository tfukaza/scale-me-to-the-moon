import { expect, it } from 'vitest';
import { aiGoals, reference } from '../../../campaign/ai-design';
import { findChapter } from '../../../campaign/chapters';
import { platformPlan } from '../../../campaign/platform-design';
import { measure } from '../../../campaign/runtime';
import { starterInstallation } from '../../../campaign/workshop-design';
import { installedMission } from '../../../campaign/workshop-run';
import { packetContents } from '../../../game/packet-mark';
import { piece } from '../../../game/resources/order';
import { passes } from '../playback';
import { staffAI } from '../staff-ai';
import { staffAIWins } from './staff-ai-wins';

const { cards, run } = staffAI;
const trial = (i: number, edits: Record<number, number> = {}) =>
	run(
		cards[i],
		staffAIWins[i].map((v, j) => edits[j] ?? v),
		7143,
	);
const numbers = (i: number, edits: Record<number, number> = {}) =>
	Object.fromEntries(trial(i, edits).checks.map((c) => [c.name, c.value]));

it('keeps the Staff measurements, signed parcels and stable menus across all eight goals', () => {
	expect(cards).toHaveLength(8);
	for (const [i, card] of cards.entries()) {
		const original = aiGoals[i];
		expect(card.id).toBe(original.chapter);
		expect(card.cargo).toBe('order');
		expect(card.pads.length).toBeLessThanOrEqual(6);
		if (card.goal > 1) expect(card.sockets).toBe(cards[i - 1].sockets);
		const board = starterInstallation(findChapter(original.chapter)!, original.id);
		reference(board, original);
		for (const seed of [7143, 4919]) {
			const baseline = measure(installedMission(original.id, board), {}, seed);
			const win = run(card, staffAIWins[i], seed);
			const fail = run(card, card.start, seed);
			expect(fail.checks.every(passes)).toBe(false);
			expect(win.checks.every(passes)).toBe(true);
			// Matching the installed API's 40 ms processor budget takes two
			// 20 ms steps. The first reference win needs only Clone.
			const equivalent = i === 4 ? run(card, [0, 1, 2, 0, 1, 0, 0, 1, 1], seed) : win;
			expect(equivalent.checks.map((c) => c.value)).toEqual(original.targets.map((t) => baseline.metrics[t.metric]));
			if (i === 4) expect(win.checks.map((c) => c.value)).toEqual([12, 360, 1600, 31]);
			for (const receipt of [win, fail]) {
				const shipments = receipt.marks.filter((m) => m.slip);
				expect(shipments).toHaveLength(card.load.orders.length);
				expect(shipments.every((m) => m.request && m.order)).toBe(true);
				expect(shipments.filter((m) => m.slip?.complete).length).toBe(receipt.checks[0].value);
				expect(receipt.marks.every((m) => m.at <= receipt.duration && m.pad < card.pads.length)).toBe(true);
				expect(receipt.marks.map((m) => m.at)).toEqual(receipt.marks.map((m) => m.at).sort((a, b) => a - b));
				expect(receipt.marks[receipt.checks.find((c) => !passes(c))?.focus ?? 0]).toBeDefined();
			}
		}
	}
});

it('shows token spend on the executing host and keeps latency tied to the saved result', () => {
	const focus = (edits: Record<number, number>, metric: string) => {
		const r = trial(0, edits);
		return r.marks[r.checks.find((check) => check.name === metric)!.focus!];
	};
	expect(focus({ 4: 0 }, 'Tokens')).toMatchObject({
		pad: 3, op: 'work', diagnosis: { pad: 3, summary: 'Celery · refund jobs · 3600 tokens' },
	});
	expect(focus({ 11: 0 }, 'Tokens')).toMatchObject({
		pad: 3, op: 'work', diagnosis: { pad: 3, summary: 'Celery · review jobs · 3600 tokens' },
	});
	expect(focus({ 2: 0 }, 'Review max (ms)')).toMatchObject({
		pad: 4, stage: 'Stored', diagnosis: { pad: 1, summary: 'review #1 · Checks in order · saved in 1872 ms' },
	});
	expect(focus({}, 'Review max (ms)')).toMatchObject({ pad: 4, diagnosis: { pad: 3 } });
});

it('links worker contention and local routing to the submitted parts', () => {
	expect(numbers(0, { 2: 0 })).toMatchObject({ 'Support max (ms)': 422, 'Review max (ms)': 1872 });
	expect(numbers(0)).toMatchObject({ 'Support max (ms)': 790, 'Review max (ms)': 1472 });
	expect(numbers(0, { 11: 0 })).toMatchObject({ Tokens: 6600 });
	expect(numbers(0, { 4: 0 })).toMatchObject({ Tokens: 7200 });
	expect(numbers(2, { 8: 2 })).toMatchObject({ 'Provider retries': 15, 'Support max (ms)': 1168 });
	expect(numbers(2, { 5: 0 })).toMatchObject({ 'Support max (ms)': 1548 });
	expect(numbers(2, { 9: 0 })).toMatchObject({ 'Correct outcomes': 12 });
	const card = cards[0];
	if (card.load.kind !== 'platform') throw Error('Expected check jobs');
	const original = card.load.orders;
	const orders = original.map((o, i) =>
		i === 2 ? { ...o, parts: original[1].parts.map((p) => ({ ...p, key: o.at })) } : o,
	);
	const other = run({ ...card, load: { ...card.load, orders } }, staffAIWins[0], 7143);
	expect(other.checks.find((c) => c.name === 'Tokens')?.value).toBe(5200);
	const damaged = original.map((o, i) => (i === 0 ? { ...o, parts: o.parts.slice(0, 2) } : o));
	const mismatch = run({ ...card, load: { ...card.load, orders: damaged } }, staffAIWins[0], 7143);
	expect(mismatch.checks[0].value).toBe(11);
	expect(mismatch.marks[mismatch.checks[0].focus!].slip?.complete).toBe(false);
});

it('shares one CPU across two local jobs and a competing submission, yielding only between batches', () => {
	const card = cards[0];
	if (card.load.kind !== 'platform') throw Error('Expected check jobs');
	const orders = [0, 0, 64].map((at, i) => ({ at, parts: [piece(i === 2 ? 3 : 1, at)] }));
	const board = { ...card, load: { ...card.load, orders } };
	const play = (edits: Record<number, number>) =>
		run(board, Object.assign([...staffAIWins[0]], edits), 7143);
	const local = play({});
	const cpu = local.marks.filter((m) => m.pad === 1 && m.op === 'work');
	expect(cpu.map((m) => [m.key, m.at, m.until])).toEqual([
		[1, 36, 56], [2, 56, 76], // Both submissions reach the API at 36.
		[1, 76, 156], [2, 156, 236],
		[3, 236, 256], // A dispute arrived during the first batch, ahead of both second batches.
		[1, 256, 336], [2, 336, 416],
	]);
	expect(cpu[4].arrived).toBe(100);
	const batches = cpu.filter((m) => m.localWorkKind === 'celery');
	expect(batches).toHaveLength(4);
	expect(batches.every((m) => m.from === undefined)).toBe(true);
	expect(local.marks.find((m) => m.key === 1 && m.at === 156)).toMatchObject({
		op: 'wait', pad: 1, until: 256,
	});
	// The API is already running job 2 when job 1 crosses to SQL and commits.
	expect(local.marks.find((m) => m.key === 1 && m.slip)).toMatchObject({
		stage: 'Stored', from: 1, departed: 336, arrived: 340, at: 342,
	});
	expect(local.checks.map((c) => c.value)).toEqual([3, 1000, 558, 0, 35]);
	const faster = play({ 1: 1 });
	expect(faster.marks.filter((m) => m.localWorkKind).map((m) => m.until! - m.at)).toEqual([40, 40, 40, 40]);
	expect(faster.checks.map((c) => c.value)).toEqual([3, 1000, 488, 0, 43]);
	const external = play({ 4: 0 });
	expect(external.marks.some((m) => m.localWorkKind)).toBe(false);
	expect(external.marks.find((m) => m.key === 3 && m.pad === 1)?.at).toBe(100);
	expect(external.checks.map((c) => c.value)).toEqual([3, 1800, 708, 0, 35]);
});

it('charges tokens on actual CPU starts and never fabricates a loopback cable', () => {
	const goal = aiGoals[0];
	const board = starterInstallation(findChapter(goal.chapter)!, goal.id);
	reference(board, goal);
	const { model } = platformPlan(board, goal.id, 7143);
	// Two review checks are already running. Refund 4 waits from 232 to 306.
	for (const [time, paid] of [[125, 400], [127, 500], [225, 500], [233, 600], [305, 600], [307, 700], [387, 800]]) {
		model.advanceTo(time);
		expect(model.metrics().Tokens).toBe(paid);
	}
	const traffic = model.floor!().traffic!;
	expect(traffic.legs.some((l) => l.from === l.to)).toBe(false);
	const api = board.nodes.find((n) => n.tool === 'app')!;
	expect(traffic.stays.find((s) => s.node === api.id && s.key === 4 && s.arrive === 232))
		.toMatchObject({ start: 306, end: 386 });
});

it('still admits sequential checks on separate queues, but a slower API misses deadlines', () => {
	for (const i of [2, 3]) {
		const serial = trial(i, { 2: 0 });
		expect(serial.checks.every(passes)).toBe(true);
		expect(serial.checks.find((c) => c.name === 'Review max (ms)')?.value).toBe(i === 2 ? 1890 : 2664);
	}
	expect(numbers(2, { 1: 0 })).toMatchObject({
		'Support max (ms)': 886, 'POST max (ms)': 182, 'Visibility max (ms)': 504, 'Lease ($/hr)': 40,
	});
});

it('counts early IDs, repeated work, saves and actual status reads separately', () => {
	const visibility = 'Visibility max (ms)';
	expect(numbers(1, { 3: 1 })).toMatchObject({ 'Unknown IDs': 36, 'Runs seen': 12 });
	expect(numbers(1, { 0: 0 })).toMatchObject({ 'Status reads': 156, [visibility]: 128 });
	expect(numbers(1, { 0: 3 })).toMatchObject({ 'Status reads': 81, [visibility]: 862 });
	expect(numbers(3, { 6: 0 })).toMatchObject({ 'Lost runs': 2 });
	expect(numbers(3, { 7: 0 })).toMatchObject({ 'Lost runs': 2 });
	expect(numbers(3, { 10: 0 })).toMatchObject({ 'Correct outcomes': 15, 'Repeated checks': 5, Tokens: 7800 });
	expect(numbers(3)).toMatchObject({ 'Correct outcomes': 15, 'Repeated checks': 0, Tokens: 6800 });
	const marks = trial(3).marks;
	expect(marks.some((m) => m.request?.operation === 'Read' && m.request.object === 'Receipt')).toBe(true);
	expect(marks.filter((m) => m.stage === 'Held').map((m) => m.order?.actual.length)).toEqual([2, 3]);
});

it('rewinds a lost job to the failed delivery while preserving its deadline verdict', () => {
	for (const [pin, reason] of [
		[6, 'confirmed at pickup'],
		[7, 'attempts exhausted'],
	] as const) {
		const r = trial(3, { [pin]: 0, 10: 0 });
		const lost = r.checks.find((c) => c.name === 'Lost runs')!;
		expect(lost.value).toBe(2);
		expect(r.checks[0]).toMatchObject({ name: 'Correct outcomes', value: 13, focus: lost.focus });
		const crash = r.marks[lost.focus!];
		expect(crash).toMatchObject({
			at: 656,
			pad: 3,
			stage: 'Held',
			key: 1,
			op: 'drop',
			diagnosis: { pad: 2, summary: 'Tank check #1 lost · ' + reason },
		});
		expect(crash.slip).toBeUndefined();
		expect(crash.input?.order.actual).toHaveLength(2);
		expect(crash.order?.actual).toHaveLength(0);
		const close = r.marks.find((m) => m.request === crash.request && m.slip);
		expect(close).toMatchObject({
			at: r.duration,
			pad: 4,
			stage: 'Held',
			op: 'wait',
			slip: { complete: false },
		});
		expect(close?.from).toBeUndefined();
	}
	const retry = trial(3, { 10: 0 });
	expect(retry.checks[0].focus).toBeUndefined();
	const repeated = retry.checks.find((c) => c.name === 'Repeated checks')!;
	expect(retry.marks[repeated.focus!]).toMatchObject({ at: 1156, key: 1, pad: 3 });
	expect(trial(3).marks.filter((m) => m.stage === 'Held' && m.diagnosis)).toHaveLength(0);
});

it('keeps an issued ID on paper, the submitted parts on the order and the observed state on each reply', () => {
	const r = trial(1);
	const ack = r.marks.find((m) => m.text === 'ID #1 issued after 66 ms')!;
	expect(packetContents(ack, false)).toBe('receipts');
	expect(packetContents(ack, true)).toBeUndefined();
	expect(ack.request?.order.actual.map((p) => p.part)).toEqual([0, 2, 4]);
	const running = r.marks.find((m) => m.text === 'GET #1 · running')!;
	expect(running.at).toBe(106);
	expect(running.request?.order.actual).toEqual(ack.order?.actual);
	expect(packetContents(running, true)).toBe('receipts');
	expect(packetContents(running, false)).toBe('receipts');
	const done = r.marks[r.checks.find((c) => c.name === 'Visibility max (ms)')!.focus!];
	expect(done.text).toBe('GET #3 · completed · seen 188 ms after save');
	expect(done.order?.actual[0].key).toBe(3);
	expect(done.contents).toBe('receipts');
	expect(r.marks.find((m) => m.at === 466 && m.stage === 'Ledger')?.contents).toBeUndefined();
	const early = trial(1, { 3: 1 });
	const missing = early.marks[early.checks.find((c) => c.name === 'Unknown IDs')!.focus!];
	expect(missing).toMatchObject({ at: 22, op: 'drop', contents: 'receipts', diagnosis: { pad: 1 } });
	expect(missing.request?.order.actual).toEqual(ack.order?.actual);
	expect(missing.order?.actual).toEqual([]);
	const lost = run(cards[3], cards[3].start, 7143);
	const failed = lost.marks.filter((m) => m.text.endsWith(' · failed') && m.request?.operation === 'Read');
	expect(failed.map((m) => m.order?.actual[0].stamp)).toEqual(['Failed', 'Failed']);
});

it('traces polling volume at close using every issued GET, independently of the sampled replies', () => {
	for (const [interval, ms, count] of [[0, 100, 156], [1, 250, 117]]) {
		const r = trial(1, { 0: interval });
		const reads = r.checks.find((c) => c.name === 'Status reads')!;
		expect(reads.value).toBe(count);
		expect(passes(reads)).toBe(ms === 250);
		expect(r.marks.filter((m) => m.request?.operation === 'Read').length).toBeLessThan(count);
		const tally = r.marks[reads.focus!];
		expect(tally.at).toBe(r.duration);
		expect(tally.text).toBe(count + ' GETs · 3 observers per job · ' + ms + ' ms after each reply');
		expect(tally.order).toBeUndefined();
		expect(r.stops).not.toContain(reads.focus);
	}
});

it('separates stale citations, missing authorisation on a hit and slow scans', () => {
	expect(numbers(4, { 4: 0 })).toMatchObject({ 'Latency p95 (ms)': 940 });
	expect(numbers(4, { 2: 1 })).toMatchObject({ Tokens: 3200 });
	for (const j of [0, 1])
		expect(numbers(5, { [j]: 0 })).toMatchObject({ 'Private passages': 2, 'Stale citations': 0 });
	for (const j of [3, 5, 6]) {
		expect(numbers(5, { [j]: 0 })).toMatchObject({ 'Private passages': 0, 'Stale citations': 2 });
		expect(trial(5, { [j]: 0 }).marks.filter((m) => m.stale?.length)).toHaveLength(2);
	}
	expect(trial(5).marks.filter((m) => m.stage === 'Refused' && m.slip?.complete)).toHaveLength(2);
});

it('measures first and final output on one GPU slot and counts unfinished parcels at close', () => {
	const first = 'First token p95 (ms)',
		last = 'Latency p95 (ms)';
	expect(numbers(6, { 2: 0 })).toMatchObject({ [first]: 2087, [last]: 2375 });
	expect(numbers(7, { 0: 0, 2: 3, 3: 0 })).toMatchObject({ [first]: 1594, [last]: 1762 });
	expect(numbers(7)).toMatchObject({ [first]: 694, [last]: 3156 });
	expect(numbers(7, { 4: 1 })).toMatchObject({ [first]: 353, [last]: 3156 });
	expect(numbers(7, { 2: 1, 3: 2 })).toMatchObject({ Chats: 7, Summaries: 4 });
	expect(numbers(7, { 1: 1 })).toMatchObject({ Chats: 0 });
	expect(trial(7).marks.filter((m) => m.slip && m.order?.actual.length === 9)).toHaveLength(5);
});

it('replays identically after label changes and keeps thresholds out of execution', () => {
	for (const i of [3, 5, 7]) {
		const card = cards[i],
			win = trial(i);
		const renamed = {
			...card,
			id: 'other',
			title: 'Example',
			brief: 'Other',
			lesson: 'Other',
			sockets: card.sockets.map((p) => ({
				...p,
				title: 'Another',
				options: p.options.map((_, i) => String(i)),
			})),
			pads: card.pads.map((p) => ({ ...p, name: 'Device' })),
		};
		expect(run(renamed, staffAIWins[i], 7143)).toEqual(win);
		const strict = run(
			{ ...card, goals: [{ ...card.goals[0], threshold: 1000 }, ...card.goals.slice(1)] },
			staffAIWins[i],
			7143,
		);
		expect(strict.checks.every(passes)).toBe(false);
		expect(strict.marks).toEqual(win.marks);
		expect(strict.checks.map((c) => c.value)).toEqual(win.checks.map((c) => c.value));
	}
});
