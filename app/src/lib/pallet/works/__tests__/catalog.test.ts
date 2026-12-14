import { it, expect } from 'vitest';
import { shifts, syllabus } from '../catalog';
import { fleet } from '../fleet';
import { line } from '../line';
import { records } from '../records';
import { path } from '../path';
import { pathWins } from './path-wins';
import { lineWins } from './line-wins';
import { recordWins } from './records-wins';
import { fleetWins } from './fleet-wins';
import { Playback } from '../playback';
import type { OrderCard } from '../types';
const pair = (cards: readonly OrderCard[], examples: readonly (readonly number[])[]) =>
	cards.map((c, i) => [c, examples[i]] as const);
const designs = new Map([
	...pair(path.cards, pathWins),
	...pair(records.cards, recordWins),
	...pair(line.cards, lineWins),
	...pair(fleet.cards, fleetWins),
]);
it('every visible early goal, in curriculum order, exactly once', () => {
	expect(syllabus.filter((s) => s.tier === 'New Grad')).toHaveLength(19);
	expect(syllabus.filter((s) => s.tier === 'Junior')).toHaveLength(25);
	expect(shifts.map((s) => s.key)).toEqual(
		syllabus.flatMap((c) => c.workloads.map((_, i) => c.id + '/' + (i + 1))),
	);
	expect(designs.size).toBe(88);
	expect(shifts).toHaveLength(designs.size);
});
for (const shift of shifts)
	it(shift.key + ' has reachable, repeatable evidence', () => {
		const { card: c } = shift;
		const win = designs.get(c)!;
		for (const pins of [c.start, win]) {
			expect(pins).toHaveLength(c.sockets.length);
			c.sockets.forEach((s, i) => {
				expect(c.pads[s.pad]).toBeDefined();
				expect(s.options[pins[i]]).toBeTruthy();
			});
			const p = new Playback(shift, pins);
			expect(p.passed).toBe(pins === win);
			const r = p.receipt;
			expect(r.marks.length).toBeGreaterThan(0);
			expect(
				r.marks.every(
					(m, i) =>
						m.at >= 0 &&
						m.at <= r.duration &&
						m.key >= 0 &&
						Number.isInteger(m.key) &&
						(!i || m.at >= r.marks[i - 1].at) &&
						!!c.pads[m.pad] &&
						(m.from === undefined || !!c.pads[m.from]),
				),
			).toBe(true);
			for (const m of r.marks) {
				p.seek(m.at);
				for (const s of p.stations) {
					if (s.kind === 'store' && s.work?.tray.order.write && s.shelf.length === 2)
						expect(s.shelf.some((t) => t.key === s.work?.tray.order.key)).toBe(true);
				}
			}
			const sample = () =>
				p.stations.map((s) => [s.last, s.shelf.slice(), s.line.depth, s.work?.mark, s.loss, s.reject]);
			p.seek(r.duration);
			const after = sample();
			p.seek(0);
			p.seek(r.duration);
			expect(sample()).toEqual(after);
		}
	});
