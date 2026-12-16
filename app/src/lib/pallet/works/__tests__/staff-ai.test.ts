import { expect, it } from 'vitest';
import { aiGoals, reference } from '../../../campaign/ai-design';
import { findChapter } from '../../../campaign/chapters';
import { measure } from '../../../campaign/runtime';
import { starterInstallation } from '../../../campaign/workshop-design';
import { installedMission } from '../../../campaign/workshop-run';
import { packetContents } from '../../../game/packet-mark';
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

it('links worker contention and local routing to the submitted parts', () => {
	expect(numbers(0, { 2: 0 })).toMatchObject({ 'Support max (ms)': 422, 'Review max (ms)': 1872 });
	expect(numbers(0)).toMatchObject({ 'Support max (ms)': 790, 'Review max (ms)': 1472 });
	expect(numbers(0, { 11: 0 })).toMatchObject({ Tokens: 6600 });
	expect(numbers(0, { 4: 0 })).toMatchObject({ Tokens: 7200 });
	expect(numbers(2, { 1: 0 })).toMatchObject({ 'POST max (ms)': 182 });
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

it('counts early IDs, repeated work, saves and actual status reads separately', () => {
	const visibility = 'Visibility max (ms)';
	expect(numbers(1, { 3: 1 })).toMatchObject({ 'Unknown IDs': 36, 'Runs seen': 12 });
	expect(numbers(1, { 0: 0 })).toMatchObject({ 'Status reads': 198, [visibility]: 84 });
	expect(numbers(1, { 0: 3 })).toMatchObject({ 'Status reads': 81, [visibility]: 948 });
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
	expect(done.text).toBe('GET #1 · completed · seen 266 ms after save');
	expect(done.order?.actual[0].key).toBe(1);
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
	for (const [interval, ms, count] of [[0, 100, 198], [1, 250, 129]]) {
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
