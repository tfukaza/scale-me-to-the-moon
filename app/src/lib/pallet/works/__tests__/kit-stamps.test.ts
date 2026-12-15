import { expect, it } from 'vitest';
import { piece } from '../../../game/resources/order';
import { kitStamps } from '../kit-stamps';
import { passes } from '../playback';
import { stampWins } from './kit-stamps-fixture';

for (const card of kitStamps.cards) {
	const name = card.id + '/' + card.goal;
	it(name + ' grades the items delivered from each build and reproduces its receipts', () => {
		const winner = stampWins[name];
		const before = kitStamps.run(card, card.start, 7143),
			after = kitStamps.run(card, winner, 7143);
		expect(before.checks.every(passes)).toBe(false);
		expect(before.marks.some((m) => m.slip && (!m.slip.complete || m.slip.late))).toBe(true);
		expect(after.checks.every(passes), JSON.stringify(after.checks)).toBe(true);
		expect(after.marks.some((m) => m.order)).toBe(true);
		expect(after.marks.every((m) => !m.slip || (m.slip.complete && !m.slip.late))).toBe(true);
		const translated = {
			...card,
			id: '-',
			title: '-',
			sockets: card.sockets.map((s) => ({ ...s, title: '-', options: s.options.map(() => '?') })),
		};
		expect(kitStamps.run(translated, winner, 7143)).toEqual(after);
		const stricter = kitStamps.run({ ...card, goals: [['right', 'Higher', 10000]] }, winner, 7143);
		expect(stricter.marks).toEqual(after.marks);
		expect(stricter.checks.every(passes)).toBe(false);
	});
}

const play = (i: number, pins: number[]) => kitStamps.run(kitStamps.cards[i], pins, 7143);
const score = (i: number, pins: number[]) => play(i, pins).checks.map((c) => c.value);
const orders = (i: number, pins: number[]) => play(i, pins).marks.filter((m) => m.order);
it('allows protecting every connected route at the app or removing the bypass', () => {
	expect(score(0, [1, 1, 3, 0, 0])).toEqual([3, 1]);
	expect(orders(0, [1, 1, 3, 0, 0]).at(-1)?.order?.actual).toEqual([piece(4, 'T')]);
	expect(score(0, [1, 0, 3, 0, 0])).toEqual([4, 0]);
	expect(score(0, [3, 1, 1, 0, 0])).toEqual([4, 0]);
	expect(score(0, [0, 0, 0, 0, 0])).toEqual([2, 0]);
});
it('exposes the stale owner check in the subsequent guest clone even if Bo fixes the record later', () => {
	const early = orders(1, [1, 0, 3, 1, 0]);
	const late = orders(1, [1, 0, 3, 1, 1]);
	expect(early[5].order?.actual).toEqual([piece(0, 'C', 2)]);
	expect(late[5].order?.actual).toEqual([piece(0, 'C')]);
	expect(early[7].order?.actual).toEqual(late[7].order?.actual);
	expect(score(1, [1, 0, 3, 2, 1])).toEqual([6, 0]);
});
it('shows the difference between sending a wrong shape and leaving an empty tray', () => {
	const first = orders(2, [0, 1, 0, 0, 3])[1].order;
	const absent = orders(2, [2, 0, 0, 0, 3])[1].order;
	expect(first?.actual).toEqual([piece(0, 'C')]);
	expect(absent?.actual).toEqual([]);
	expect(first?.wanted).toEqual(absent?.wanted);
	expect(score(3, [2, 1, 0, 1, 3])).toEqual([8, 10]);
});
it('admits multiple intermediate rates and loses different cargo at the extremes', () => {
	const runs = [0, 1, 2, 3].map((rate) => score(4, [2, 1, 1, 1, rate]));
	expect(runs).toEqual([
		[8, 11, 20, 20],
		[8, 11, 40, 20],
		[8, 11, 60, 20],
		[8, 11, 90, 0],
	]);
	expect(score(4, [0, 1, 1, 1, 1])[0]).toBe(4);
	expect(score(4, [2, 1, 0, 1, 1])[1]).toBe(10);
});
it('requires an atomic reservation and tests buyer, hold and exact expiry separately', () => {
	for (let when = 0; when < 2; when++)
		for (let stamp = 0; stamp < 16; stamp++)
			expect(play(5, [when, stamp]).checks.every(passes)).toBe(when === 1 && stamp === 7);
	const firstIssue = (pins: number[]) => orders(5, pins).find((m) => !m.slip?.complete);
	expect(firstIssue([0, 7])?.text).toContain('H2');
	expect(firstIssue([1, 6])?.text).toContain('Ada · pickup A1 · H3');
	expect(firstIssue([1, 5])?.text).toContain('Bo · pickup A1 · H1');
	expect(firstIssue([1, 3])?.text).toContain('Shipped at 2040 ms');
	expect(firstIssue([1, 15])?.text).toContain('East → West · Refused');
	expect(orders(5, [1, 7]).at(-1)?.order?.actual).toEqual([piece(2, 'A1')]);
});
it('dispatches the part actually on the reserved shelf', () => {
	const card = kitStamps.cards[5];
	if (card.load.mode !== 'reservations') throw Error('Expected stock');
	const wrong = { ...card, load: { ...card.load, items: [piece(1, 'A1'), piece(4, 'B7')] } };
	const result = kitStamps.run(wrong, [1, 7], 7143);
	expect(result.marks.at(-1)?.order?.actual).toEqual([piece(1, 'A1')]);
	expect(result.checks.map((c) => c.value)).toEqual([7, 0]);
});

it('keeps guest queries and loaded edits separate from permissions and a later save', () => {
	const guest = orders(0, [1, 1, 3, 0, 0]).at(-1)!;
	const guarded = orders(0, [1, 1, 1, 0, 0]).at(-1)!;
	expect(guest.request).toEqual(guarded.request);
	expect(guarded.request).toMatchObject({ operation: 'Read', address: 'Fuel tank T · Jo', order: { actual: [] } });
	expect(guest.order?.actual).toEqual([piece(4, 'T')]);
	expect(guarded.stage).toBe('Refused');
	expect(guarded.order?.actual).toEqual([]);
	const early = play(1, [1, 0, 3, 1, 0]).review!.box;
	const late = play(1, [1, 0, 3, 1, 1]).review!.box;
	expect(early.request).toEqual(late.request);
	expect(late.request).toMatchObject({
		at: 200,
		operation: 'Update',
		address: 'Nose cone C · Ada',
		order: { actual: [piece(0, 'C', 2)] },
	});
	expect(late.input?.text).toContain('Ada at 208 ms · Owner Bo at 240 ms');
	expect(late.input?.order.actual).toEqual([piece(0, 'C')]);
	expect(late.stage).toBe('Refused');
	expect(early.order?.actual).toEqual([piece(0, 'C', 2)]);
});

it('uses the same counter and its own stock on opening and under load', () => {
	const opening = (pins: number[]) => orders(4, pins)[0];
	const busy = (pins: number[]) => play(4, pins).review!.box;
	for (const connected of [0, 1]) {
		const pins = [3, connected, 1, 1, 1];
		expect(score(4, pins)).toEqual([connected ? 4 : 0, 11, 40, 0]);
		expect(opening(pins).order?.actual).toEqual(connected ? [piece(2, 'N')] : []);
		expect(busy(pins).order?.actual).toEqual(opening(pins).order?.actual);
		expect(busy(pins).text).toContain(connected ? 'Ordered C · B sent N' : 'B is unplugged');
		expect(busy(pins).request?.address).toBe(opening(pins).request?.address);
	}
	const correct = [2, 1, 1, 1, 1];
	expect(opening(correct).order?.actual).toEqual([piece(0, 'C')]);
	expect(busy(correct).order?.actual).toEqual([piece(0, 'C', 4)]);
	expect(busy(correct).text).toContain('136 ms · 100 ms in line');
});

it('locates the first refused address instead of a successful cone when intake is too strict', () => {
	const run = play(4, [2, 1, 1, 1, 0]);
	const refused = run.marks[run.checks[2].focus!];
	expect(refused).toMatchObject({
		at: 1008,
		stage: 'Refused',
		request: { operation: 'Read', at: 1000, address: 'Capsule URL' },
	});
	expect(refused.slip).toBeUndefined();
	expect(refused.order?.actual).toEqual([]);
	expect(run.review?.note).toContain('2 redirects admitted · 39 refused');
	expect(run.review?.box.slip).toMatchObject({ complete: true, late: false });
	expect(play(4, [2, 1, 1, 1, 3]).checks[2].focus).toBeUndefined();
});

it('distinguishes the presented claim from the database row and any shipment', () => {
	const race = orders(5, [0, 7]).find((m) => m.text.includes('hold A1 · H2'))!;
	expect(race.request).toMatchObject({ operation: 'Create', object: 'Receipt', order: { actual: [] } });
	expect(race.input?.order.actual).toEqual([piece(3, 'H1')]);
	expect(race.order?.actual).toEqual([piece(3, 'H2')]);
	const results = orders(5, [1, 7]);
	const old = results.find((m) => m.text.includes('Bo · pickup A1 · H1'))!;
	expect(old.request?.order.actual).toEqual([piece(3, 'H1')]);
	expect(old.input?.order.actual).toEqual([piece(3, 'H3')]);
	expect(old.stage).toBe('Refused');
	const valid = results.at(-1)!;
	const strict = orders(5, [1, 15]).at(-1)!;
	expect(strict.request).toEqual(valid.request);
	expect(strict.request).toMatchObject({
		at: 3300,
		operation: 'Update',
		address: 'A1 · Bo · West · pickup',
		order: { actual: [piece(3, 'H3')] },
	});
	expect(strict.input?.text).toContain('Bo H3 until 4500 ms · East');
	expect(strict.order?.actual).toEqual([]);
	expect(valid.order?.actual).toEqual([piece(2, 'A1')]);
	expect(score(5, [1, 5])).toEqual([6, 0]);
});
