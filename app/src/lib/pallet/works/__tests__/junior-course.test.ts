import { expect, it } from 'vitest';
import { menuChapters } from '../../../campaign/chapters';
import { extras, juniorKits, kitShifts, shifts, urlFor } from '../catalog';
import { Playback, passes } from '../playback';
import { juniorWins } from './junior-wins';

it('offers every listed Junior position in order alongside its earlier study', () => {
	const chapters = menuChapters('Junior');
	const ids = chapters.flatMap((c, i) => c.workloads.map((_, g) => [i + 1, 'kits/' + c.id + '/' + (g + 1)]));
	expect(chapters).toHaveLength(25);
	expect(ids).toHaveLength(52);
	expect(juniorKits.map((s) => [s.level, s.key])).toEqual(ids);
	expect(kitShifts.map((s) => s.key)).toEqual(shifts.map((s) => 'kits/' + s.key));
	expect(new Set([...shifts, ...kitShifts].map(urlFor)).size).toBe(176);
	expect(Object.keys(juniorWins).sort()).toEqual(juniorKits.map((s) => s.key.slice(5)).sort());
});
for (const [i, s] of juniorKits.entries()) {
	it(s.key + ' has a replayable failure and win on the same equipment', () => {
		const c = s.card;
		expect(c.cargo).toBe('order');
		if (c.goal > 1) {
			const prev = juniorKits[i - 1];
			expect(c.sockets).toHaveLength(prev.card.sockets.length);
			expect(c.sockets.every((slot, j) => slot === prev.card.sockets[j])).toBe(true);
		}
		const win = juniorWins[s.key.slice(5)];
		for (const pins of [c.start, win]) {
			const play = new Playback(s, pins);
			const r = play.receipt;
			expect(play.passed).toBe(pins === win);
			expect(s.measure(pins, 4919).checks.every(passes)).toBe(play.passed);
			expect(s.measure(pins, 7143)).toEqual(r);
			expect(play.boxes.length).toBeGreaterThan(0);
			expect(
				r.marks.every(
					(m, j) =>
						m.at >= 0 &&
						m.at <= r.duration &&
						(!j || m.at >= r.marks[j - 1].at) &&
						Number.isInteger(m.key) &&
						m.key >= 0 &&
						c.pads[m.pad] &&
						(m.from === undefined || c.pads[m.from]),
				),
			).toBe(true);
			for (const index of play.boxes) {
				const box = r.marks[index];
				expect(box.order).toBeDefined();
				expect(box.request).toBeDefined();
				expect(box.request!.at).toBeLessThanOrEqual(box.at);
			}
			for (const index of [play.boxes.at(-1)!, play.boxes[0]]) {
				const box = r.marks[index];
				play.seek(box.at, index);
				expect(play.box).toBe(box);
			}
		}
	});
}

it('offers four independent rematches without replacing the underlying goal or its settings', () => {
	const designs: Record<string, number[]> = {
		'request-path/3': [1, 2, 0, 2],
		'people/3': [2, 1, 0],
		'viral-link/1': [2, 0, 0, 0, 0],
		'celebrity/2': [2, 1, 2, 2, 1, 1],
	};
	const rematches = juniorKits.filter((s) => extras.get(s)?.card.sockets === s.card.sockets);
	expect(rematches).toHaveLength(4);
	for (const base of rematches) {
		const next = extras.get(base)!;
		const key = base.key.slice(5);
		expect(next.card.sockets).toBe(base.card.sockets);
		expect(urlFor(next)).toContain('&extra=1');
		expect(next.measure(juniorWins[key]).checks.every(passes)).toBe(false);
		expect(next.measure(designs[key]).checks.every(passes)).toBe(true);
	}
});

it('keeps repair and rush benches independent of the original Junior boards and saved layouts', () => {
	const benches = juniorKits.filter(s => extras.has(s) && extras.get(s)!.card.sockets !== s.card.sockets);
	expect(benches.map(s => s.key)).toEqual([
		'kits/render-farm/1', 'kits/render-farm/2', 'kits/upload-intake/1', 'kits/upload-intake/2',
		'kits/indexes/1', 'kits/indexes/2', 'kits/shared-machine/1', 'kits/shared-machine/2',
	]);
	for (const base of benches) {
		const lab = extras.get(base)!;
		expect(lab.key).toBe(base.key + '/extra');
		expect(urlFor(lab)).toContain('&extra=1');
		if (lab.card.sockets.some(s => s.local)) {
			expect(lab.card.sockets).toHaveLength(5);
			expect(lab.card.sockets[3].jack).toBe(1);
		} else {
			expect(lab.card.sockets).toHaveLength(5);
			expect(lab.card.sockets).toBe(extras.get(benches.find(b => b.card.id === 'indexes')!)!.card.sockets);
		}
		expect(lab.measure(lab.card.start).checks.every(passes)).toBe(false);
		expect(base.measure(juniorWins[base.key.slice(5)]).checks.every(passes)).toBe(true);
	}
});
