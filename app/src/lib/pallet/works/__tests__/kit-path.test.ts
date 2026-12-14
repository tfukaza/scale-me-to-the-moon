import { expect, it } from 'vitest';
import { kitPath } from '../kit-path';
import { pathWins } from './kit-path-fixture';
import { passes } from '../playback';
function measure(key: string, pins: number[]) {
	const card = kitPath.cards.find((c) => c.id + '/' + c.goal === key)!;
	return kitPath.run(card, pins, 7143);
}
for (const card of kitPath.cards) {
	const key = card.id + '/' + card.goal;
	it(key + ' verifies the kit that was returned', () => {
		const win = pathWins[key];
		const r = measure(key, win);
		expect(r.checks.every(passes), JSON.stringify(r.checks)).toBe(true);
		expect(r.marks.filter((m) => m.order)).toHaveLength(card.load.requests.length);
		expect(kitPath.run(card, card.start, 7143).checks.every(passes)).toBe(false);
		expect(
			kitPath.run(
				{
					...card,
					id: 'test',
					title: 'new kit',
					sockets: card.sockets.map((s) => ({ ...s, title: 'test', options: s.options.map(() => '-') })),
					pads: card.pads.map((p) => ({ ...p, name: 'test' })),
				},
				win,
				7143,
			),
		).toEqual(r);
		expect(
			kitPath.run({ ...card, check: card.check.map((c) => ({ ...c, target: 99999 })) }, win, 7143).marks,
		).toEqual(r.marks);
	});
}
it('a save receipt proves a write, and readback tests the physical cargo independently of the revision', () => {
	const card = kitPath.cards[0];
	const requests = card.load.requests.map((d) => ({ ...d, parcel: { ...d.parcel!, load: d.parcel!.initial } }));
	const wrong = kitPath.run({ ...card, load: { ...card.load, requests } }, pathWins['first-server/1'], 7143);
	expect(wrong.checks[0].value).toBe(0);
	const returned = wrong.marks.filter((m) => m.order);
	expect(returned.every((m) => m.version === 2 && !m.slip!.complete)).toBe(true);
	expect(returned[2].order!.actual.map((p) => p.part)).toEqual([0, 1]);
	expect(returned[2].order!.wanted.map((p) => p.part)).toEqual([0, 2]);
});
it('neither an echo nor an unacknowledged commit completes a round trip', () => {
	const echo = measure('first-server/1', [1, 1, 0, 1, 1]);
	expect(echo.marks.filter((m) => m.order).map((m) => m.order!.actual.length)).toEqual([0, 2, 2]);
	expect(echo.checks[0].value).toBe(0);
	const blocked = measure('first-server/1', [1, 1, 1, 1, 0]);
	expect(blocked.marks.some((m) => m.text.includes('Committed'))).toBe(true);
	expect(blocked.checks[0].value).toBe(0);
});
it('the same capacity can produce missing, late or correct packages', () => {
	for (const pins of [
		[1, 10, 5],
		[1, 15, 15],
	])
		expect(measure('sharding/1', pins).checks[0].value).toBeLessThan(12);
	for (const mask of [5, 10]) expect(measure('sharding/1', [1, mask, mask]).checks[0].value).toBe(12);
});
it('the reader sees the actual CDN clone, including an obsolete part', () => {
	const stale = measure('edge-cdn/2', [1, 0, 0])
		.marks.filter((m) => m.order)
		.at(-1)!;
	expect(stale.order!.actual.map((p) => [p.part, p.via])).toEqual([
		[0, 'cache'],
		[1, 'cache'],
	]);
	expect(stale.order!.wanted.map((p) => p.part)).toEqual([0, 2]);
});
