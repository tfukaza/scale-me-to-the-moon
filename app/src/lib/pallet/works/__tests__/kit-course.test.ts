import { expect, it } from 'vitest';
import { kitShifts, shifts, urlFor } from '../catalog';
import { Playback, passes } from '../playback';
import { pathWins } from './kit-path-fixture';
import { lineWins } from './kit-line-fixture';
import { recordWins } from './kit-records-fixture';
import { stampWins } from './kit-stamps-fixture';

const designs: Record<string, number[]> = { ...pathWins, ...lineWins, ...recordWins, ...stampWins };
it('offers one independent kit version per New Grad goal in course order', () => {
	const original = shifts.filter((s) => s.rank === 'New Grad');
	expect(kitShifts.map((s) => s.key)).toEqual(original.map((s) => 'kits/' + s.key));
	expect(new Set(kitShifts.map((s) => s.level)).size).toBe(19);
	expect(kitShifts).toHaveLength(36);
	expect(new Set([...shifts, ...kitShifts].map(urlFor)).size).toBe(124);
	expect(Object.keys(designs)).toHaveLength(36);
});
for (const s of kitShifts)
	it(s.key + ' has repeatable orders, a broken build and a successful build', () => {
		const win = designs[s.card.id + '/' + s.card.goal];
		for (const pins of [s.card.start, win]) {
			const p = new Playback(s, pins);
			expect(p.passed).toBe(pins === win);
			const r = p.receipt;
			expect(s.measure(pins, 7143)).toEqual(r);
			expect(s.measure(pins, 4919).checks.every(passes)).toBe(pins === win);
			expect(p.boxes.length).toBeGreaterThan(0);
			expect(
				r.marks.every(
					(m, i) =>
						m.at >= 0 &&
						m.at <= r.duration &&
						(!i || m.at >= r.marks[i - 1].at) &&
						s.card.pads[m.pad] &&
						(m.from === undefined || s.card.pads[m.from]),
				),
			).toBe(true);
			if (s.card.cargo === 'order') {
				for (const i of [...p.boxes].reverse()) {
					const event = r.marks[i];
					p.seek(event.at, i);
					expect(p.box).toBe(event);
					expect(event.order).toBeDefined();
					if (s.level && s.level <= 13) {
						expect(event.request).toBeDefined();
						expect(event.request!.at).toBeLessThanOrEqual(event.at);
						if (event.request!.operation === 'Read' && event.request!.object === 'Package')
							expect(event.request!.order.wells).toEqual([]);
					}
				}
			}
		}
	});
it('the result points to the offending box even when a later one is correct', () => {
	function view(key: string, pins?: number[]) {
		const s = kitShifts.find((s) => s.key === 'kits/' + key)!;
		const p = new Playback(s, pins ?? s.card.start);
		return p.receipt.marks[p.resultBox];
	}
	expect(view('morning-edition/2').text).toContain('Rae');
	expect(view('short-links/2').text).toContain('35 ms');
	expect(view('fulfillment/1', [1, 1]).slip?.late).toBe(true);
	expect(view('premiere/2', [1, 0, 0, 1, 0]).text).toContain('2000 ms left');
	expect(view('premiere/2', [1, 2, 1, 1, 1])).toBeUndefined();
	const split = view('sharding/1', [1, 3, 5]);
	expect(split.text).toContain('Fins stamp · Saved at Owner B v2 → Owner A');
	expect(split.input?.order.actual.map((p) => p.part)).toEqual([1, 4]);
	expect(split.order?.actual).toEqual([]);
});
it('keeps the same tools and presents any changed bench explicitly', () => {
	const related = kitShifts.flatMap((s, i) => (s.card.goal !== 1 ? [{ s, prev: kitShifts[i - 1] }] : []));
	expect(related).toHaveLength(17);
	expect(
		related
			.filter(
				({ s, prev }) =>
					s.card.sockets.length !== prev.card.sockets.length ||
					!s.card.sockets.every((socket, i) => socket === prev.card.sockets[i]),
			)
			.map(({ s }) => s.key),
	).toEqual(['kits/fulfillment/2', 'kits/fulfillment/3']);
});
