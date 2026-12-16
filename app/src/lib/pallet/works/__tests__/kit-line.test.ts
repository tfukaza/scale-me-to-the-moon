import { describe, expect, it } from 'vitest';
import { kitLine } from '../kit-line';
import { lineWins } from './kit-line-fixture';
import { passes, Playback } from '../playback';
import { piece } from '../../../game/resources/order';
import { extras, kitShifts, urlFor } from '../catalog';

const run = (i: number, pins: readonly number[]) => kitLine.run(kitLine.cards[i], pins, 7143);
const values = (i: number, pins: readonly number[]) => run(i, pins).checks.map((c) => c.value);
describe('Jobs with stamped contents', () => {
	for (const card of kitLine.cards)
		it(card.title, () => {
			const pins = lineWins[card.id + '/' + card.goal];
			for (const seed of [7143, 25]) {
				const starter = kitLine.run(card, card.start, seed);
				const pass = kitLine.run(card, pins, seed);
				expect(starter.checks.every(passes)).toBe(false);
				expect(pass.checks.every(passes), JSON.stringify(pass.checks)).toBe(true);
				expect(
					kitLine.run(
						{
							...card,
							id: 'other',
							goal: 99,
							title: 'other',
							sockets: card.sockets.map((s) => ({ ...s, title: 'other', options: s.options.map(() => '?') })),
						},
						pins,
						seed,
					),
				).toEqual(pass);
				const harder = kitLine.run({ ...card, goals: [['priority', 'Tighter target', 999]] }, pins, seed);
				expect(harder.marks).toEqual(pass.marks);
				expect(harder.checks.every(passes)).toBe(false);
				for (const r of [starter, pass]) {
					expect(r.marks.some((m) => m.slip && (card.cargo === 'parts' || m.order))).toBe(true);
					expect(
						r.marks.every(
							(m) => m.at <= r.duration && card.pads[m.pad] && (m.from === undefined || card.pads[m.from]),
						),
					).toBe(true);
				}
			}
		});
	it('changes contested pickups without buying more capacity', () => {
		expect(values(0, [1, 1, 1])).toEqual([10, 2, 10]);
		expect(values(0, [0, 1, 1])).toEqual([5, 6, 10]);
		expect(values(0, [1, 1, 0])).toEqual([7, 5, 10]);
		const fair = run(0, [1, 1, 0]).review!;
		expect(fair.box).toMatchObject({ at: 6000, key: 15, request: { at: 4000, operation: 'Create' } });
		expect(fair.note).toContain('6 late');
		for (const pins of [
			[1, 1, 1],
			[1, 1, 0],
		]) {
			const boxes = run(0, pins).marks.filter((m) => m.order);
			expect(boxes).toHaveLength(18);
			expect(boxes.filter((m) => m.order?.actual[0].part === 2)).toHaveLength(10);
		}
	});
	it('actually reserves a scarce part and suppresses a second handoff only on success', () => {
		expect(values(1, [0, 2])).toEqual([3, 1]);
		expect(values(1, [1, 0])).toEqual([3, 0]);
		const card = kitLine.cards[1];
		if (card.load.mode !== 'jobs') throw Error();
		const load = { ...card.load, shelf: card.load.shelf?.filter((p) => p.part !== 0) };
		const missing = kitLine.run({ ...card, load }, [1, 0], 7143);
		expect(missing.checks.map((c) => c.value)).toEqual([2, 0]);
		expect(
			missing.marks
				.filter((m) => m.slip)
				.map((m) => m.key)
				.sort(),
		).toEqual([2, 3]);
	});
	it('distinguishes stale copies from globally serialized late copies', () => {
		expect(run(2, [0]).marks.filter((m) => m.stale?.length)).toHaveLength(3);
		expect(values(2, [1])).toEqual([2, 0]);
		expect(run(2, [1]).marks.filter((m) => m.slip?.late)).toHaveLength(1);
		expect(values(2, [2])).toEqual([3, 0]);
		const read = run(2, [0]).marks.find((m) => m.slip)!;
		expect(read.request).toMatchObject({ operation: 'Read', at: 250, order: { actual: [] } });
		expect(read.order?.actual).toEqual([piece(3, 1)]);
		expect(read.input).toBeUndefined();
		expect(run(2, [2]).marks.find((m) => m.slip)?.input?.order.actual).toEqual([piece(3, 1, 2)]);
	});
	it('uses a reservation tag separately from the expected contents', () => {
		const card = kitLine.cards[1];
		if (card.load.mode !== 'jobs') throw Error();
		const work = card.load.work.map((w) =>
			w.key === 1 && w.box ? { ...w, box: { ...w.box, wanted: [piece(4, 'Z')] } } : w,
		);
		const result = kitLine.run({ ...card, load: { ...card.load, work } }, [1, 0], 7143);
		const sent = result.marks.find((m) => m.key === 1 && m.slip)!;
		expect(sent.order?.actual).toEqual([piece(0, 'X')]);
		expect(sent.slip?.complete).toBe(false);
		expect(result.marks.some((m) => m.key === 4 && m.slip)).toBe(false);
	});
	it('matches independent receipts for the same order across a restart', () => {
		const lost = run(3, [3, 0]).marks.filter((m) => m.slip && !m.slip.complete);
		expect(lost.map((m) => [m.key, m.order?.actual[0].part])).toEqual([
			[2, 4],
			[3, 5],
		]);
		expect(values(3, [0, 1])).toEqual([0, 4]);
		expect(values(3, [1, 1])).toEqual([3, 1]);
		expect(values(3, [2, 1])).toEqual([3, 1]);
		expect(values(3, [3, 1])).toEqual([4, 0]);
		const card = kitLine.cards[3];
		if (card.load.mode !== 'jobs') throw Error();
		const load = { ...card.load, restart: undefined };
		expect(kitLine.run({ ...card, load }, [3, 0], 7143).checks.map((c) => c.value)).toEqual([4, 0]);
		const damaged = { ...load, signals: load.signals!.map((s, i) => (i === 0 ? { ...s, item: piece(5, 2) } : s)) };
		expect(kitLine.run({ ...card, load: damaged }, [3, 1], 7143).checks.map((c) => c.value)).toEqual([3, 1]);
	});
	it('changes the read bottleneck and accepts partial preparation with a complete result', () => {
		expect(values(4, [63, 1, 0])).toEqual([100, 48, 0]);
		expect(values(4, [0, 0, 63])).toEqual([100, 0, 0]);
		expect(values(5, [0, 0, 63])).toEqual([37.5, 0, 0]);
		expect(values(5, [31, 1, 0])).toEqual([0, 330, 0]);
		expect(values(5, [31, 1, 32])).toEqual([100, 330, 0]);
		expect(values(5, [63, 1, 63])).toEqual([25, 330, 0]);
	});
	it('inspects the selected receipt, the surviving ledger and the shipped pair separately', () => {
		const base = kitShifts.find((s) => s.key === 'kits/fulfillment/3')!;
		const ram = new Playback(base, [3, 0]);
		const db = new Playback(base, [3, 1]);
		const cleared = ram.receipt.marks.find((m) => m.op === 'off')!;
		expect(cleared.input?.order.actual).toHaveLength(4);
		expect(cleared.order?.actual).toEqual([]);
		expect(db.receipt.marks.find((m) => m.op === 'off')?.order).toEqual(cleared.input?.order);
		const payment = db.receipt.marks.find((m) => m.stage === 'Incoming' && m.at === 2000)!;
		expect(payment.request?.order.actual).toEqual([piece(5, 2)]);
		for (const [at, part] of [
			[2000, 5],
			[6000, 4],
		]) {
			const atReceipt = ram.receipt.marks.findIndex((m) => m.stage === 'Ledger' && m.at === at);
			ram.seek(at, atReceipt);
			expect(ram.box?.request).toMatchObject({ operation: 'Create', object: 'Receipt', at });
			expect(ram.box?.order?.actual).toEqual([piece(part, 2)]);
			expect(ram.boxes).not.toContain(atReceipt);
		}
		const held = ram.receipt.marks[ram.resultBox];
		expect(held.stage).toBe('Held');
		expect(held.input?.order.actual).toEqual([piece(5, 2)]);
		expect(held.order?.actual).toEqual([piece(4, 2)]);
		const delivered = db.receipt.marks[db.resultBox];
		expect(delivered.op).toBe('reply');
		expect(delivered.at).toBe(7050);
		expect(delivered.input?.order.actual).toEqual(held.input?.order.actual);
		expect(delivered.order?.actual).toEqual([piece(5, 2), piece(4, 2)]);
		expect(db.inspect).toBe(db.resultBox);
		const partial = run(3, [1, 1]).marks.find((m) => m.slip && !m.slip.complete);
		expect(partial).toMatchObject({ key: 3, at: 4050 });
		expect(partial?.stage).toBeUndefined();
		const recorded = run(3, [1, 1]).marks.find((m) => m.stage === 'Ledger' && m.key === 3 && m.at === 7050);
		expect(recorded?.text).toContain('already released');
		expect(recorded?.order?.actual).toHaveLength(2);
		expect(partial?.order?.actual).toHaveLength(1);
	});
	it('measures how often the selected part actually changed in a transfer with the same readers', () => {
		const base = kitShifts.find((s) => s.key === 'kits/reading-list/2')!;
		const limited = extras.get(base)!;
		expect(urlFor(limited)).toBe('?chapter=reading-list&goal=2&extra=1&mode=kits');
		expect(limited.card.sockets).toBe(base.card.sockets);
		for (const seed of [4919, 7143]) {
			for (const part of [0, 1, 2, 3, 4, 5]) {
				const mask = 1 << part;
				const pins = [63 ^ mask, 1, mask];
				const normal = base.measure(pins, seed);
				const transfer = limited.measure(pins, seed);
				const changes = [0, 1, 4].includes(part);
				expect(normal.marks).toEqual(transfer.marks);
				expect(normal.checks.every(passes)).toBe(true);
				expect(transfer.checks.every(passes)).toBe(changes);
				expect(transfer.review?.note).toBe((changes ? 32 : 48) + ' box updates · 48 DB lookups');
				const last = transfer.review!.box;
				expect(last.at - last.request!.at).toBe(178);
				expect(last.input?.order.actual.map((p) => p.part)).not.toContain(part);
				expect(last.order?.actual.find((p) => p.part === part)?.via).toBe('primary');
				expect(last.order?.actual).toHaveLength(6);
			}
			expect(limited.measure([63, 1, 1], seed).review?.note).toContain('24 duplicates merged');
		}
	});
	it('charges for each piece and rejects an incomplete HD package even if it finishes earlier', () => {
		const card = kitLine.cards[6];
		if (card.load.mode !== 'jobs') throw Error();
		const load = {
			...card.load,
			work: card.load.work.map((j, i) =>
				i === 1 && j.box ? { ...j, box: { ...j.box, payload: j.box.payload.slice(1) } } : j,
			),
		};
		const bad = kitLine.run({ ...card, load }, [1, 1, 0, 0, 0], 7143);
		const rejected = bad.marks.find((m) => m.order && !m.slip?.complete);
		expect(rejected?.order?.actual).toHaveLength(3);
		const processing = bad.marks.find((m) => m.op === 'work' && m.text.startsWith('HD #1 '));
		expect([processing?.at, processing?.until, rejected?.at]).toEqual([4000, 7000, 7000]);
		expect(bad.checks.map((c) => c.value)).toEqual([8, 7, 16]);
	});
	it('allows vertical and horizontal scaling with the required private paths', () => {
		expect(values(6, [1, 1, 0, 0, 0])).toEqual([8, 8, 16]);
		expect(values(7, [1, 0, 1, 1, 0])).toEqual([2, 1, 16]);
		expect(values(7, [1, 1, 0, 1, 0])).toEqual([2, 2, 16]);
		const ready = run(7, [1, 0, 1, 1, 1]).marks;
		expect(ready.filter((m) => m.pad === 4 && m.order).map((m) => m.at)).toEqual([4004, 4004]);
		expect(ready.some((m) => m.pad === 0 && m.op === 'drop' && m.at === 3000)).toBe(true);
	});
});

it('fits the exact FFmpeg slots and holds an unfinished encode through close', () => {
	const local = run(6, [1, 1, 0, 0, 0]);
	expect(local.fitted?.slice(2, 4).map((f) => f.encoder)).toEqual([
		{ slots: 2, archive: false },
		{ slots: 0, archive: false },
	]);
	const single = run(7, [1, 0, 0, 1, 0]);
	const job = single.marks.filter((m) => m.key === 3);
	expect(job).toMatchObject([
		{ at: 0, until: 4000, pad: 1, op: 'wait' },
		{ at: 4000, until: 6000, pad: 2, op: 'work' },
		{ at: 6000, pad: 2, op: 'work', stage: 'Processing', completesService: true },
	]);
	expect(job[2].text).toContain('2000 ms left');
	expect(single.marks[single.checks[0].focus!]).toBe(job[2]);
});

it('distinguishes an interrupted upload, a local encode and the stored object on each host', () => {
	const partial = run(7, [1, 0, 1, 1, 0]);
	expect(partial.fitted?.slice(2, 4).map((f) => f.encoder?.slots)).toEqual([1, 1]);
	const blocked = partial.marks.find((m) => m.key === 2 && m.stage === 'Blocked')!;
	expect(blocked.at).toBe(3000);
	expect(blocked.request?.order.actual).toHaveLength(4);
	expect(blocked.order?.actual).toEqual([]);
	expect(blocked.slip).toBeUndefined();
	const local = partial.marks.find((m) => m.key === 3 && m.stage === 'Encoded')!;
	expect(local).toMatchObject({ at: 4000, op: 'reply', pad: 3 });
	const missed = partial.marks.find((m) => m.key === 3 && m.stage === 'Blocked')!;
	expect(missed.request).toEqual(local.request);
	expect(missed.input?.order).toEqual(local.order);
	expect(missed.input?.text).toContain('Encoder B');
	expect(missed.order?.actual).toEqual([]);
	const split = run(7, [1, 0, 1, 1, 1]);
	const vertical = run(7, [1, 1, 0, 1, 0]);
	expect(vertical.checks).toEqual(split.checks);
	for (const [run, from] of [
		[split, [2, 3]],
		[vertical, [2, 2]],
	] as const) {
		const stored = run.marks.filter((m) => m.stage === 'Stored');
		expect(stored.map((m) => m.from)).toEqual(from);
		expect(stored.map((m) => m.at)).toEqual([4004, 4004]);
		expect(run.review?.box).toBe(stored[1]);
		expect(stored[1].order?.actual).toEqual(local.order?.actual);
		expect(stored[1].input?.text).toContain('4000 ms');
	}
});
