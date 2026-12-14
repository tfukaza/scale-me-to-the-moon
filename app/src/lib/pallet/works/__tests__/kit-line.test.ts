import { describe, expect, it } from 'vitest';
import { kitLine } from '../kit-line';
import { lineWins } from './kit-line-fixture';
import { passes } from '../playback';
import { piece } from '../../../game/resources/order';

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
				.filter((m) => m.order)
				.map((m) => m.key)
				.sort(),
		).toEqual([2, 3]);
	});
	it('distinguishes stale copies from globally serialized late copies', () => {
		expect(run(2, [0]).marks.filter((m) => m.stale?.length)).toHaveLength(3);
		expect(values(2, [1])).toEqual([2, 0]);
		expect(run(2, [1]).marks.filter((m) => m.slip?.late)).toHaveLength(1);
		expect(values(2, [2])).toEqual([3, 0]);
	});
	it('matches independent receipts for the same order across a restart', () => {
		const lost = run(3, [3, 0]).marks.filter((m) => m.order && !m.slip?.complete);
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
