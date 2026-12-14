import { expect, it } from 'vitest';
import { Yard, type Layout, type Level } from '../yard';
import { levels } from '../levels';
export const solutions: Partial<Layout>[] = [
	{ pads: ['primary', 'empty'], paths: { write: 0, read: 0 } },
	{ pads: ['primary', 'primary'], paths: { save0: 0, save1: 1, diamond: 0, orange: 1 } },
	{ pads: ['primary', 'replica'], paths: { write: 0, read: 1, editor: 0 }, track: 'copy' },
	{ pads: ['primary', 'edge'], paths: { write: 0, read: 1 }, track: 'purge' },
	{ policy: 'weighted', turns: [true, true, false] },
	{ pads: ['primary', 'edge'], paths: { write: 0, diamond: 1, orange: 0, editor: 0 }, track: 'copy' },
	{ delivery: { ack: 'commit', die: 'once' } },
];
function play(l: Level, edits: Partial<Layout>, step = 2000) {
	const y = new Yard(l, { ...l.start, ...edits });
	for (let t = step; t < l.duration; t += step) y.engine.advanceTo(t);
	y.engine.advanceTo(l.duration);
	return y;
}
levels.forEach((l, i) =>
	it(l.title + ' is repairable with the same workload', () => {
		const bad = play(l, {}),
			good = play(l, solutions[i]);
		expect(bad.won).toBe(false);
		expect(good.won, JSON.stringify(good.result)).toBe(true);
		expect(play({ ...l, title: 'X', intro: 'test' }, solutions[i], 3.25).result).toEqual(good.result);
		expect(
			play({ ...l, orders: l.orders.map((o) => ({ ...o, limit: 1 })) }, solutions[i]).trays.map((t) => t.end),
		).toEqual(good.trays.map((t) => t.end));
	}),
);
it('keeps older versions physically separate', () => {
	expect(play(levels[2], { ...solutions[2], paths: { write: 0, read: 1, editor: 1 } }).result.stale).toBe(1);
	for (const track of ['fetch', 'copy'] as const)
		expect(play(levels[3], { ...solutions[3], track }).result.stale).toBeGreaterThan(0);
	expect(play(levels[3], solutions[3]).result.hits).toBe(6);
	expect(play(levels[4], { policy: 'strict' }).won).toBe(false);
});
it('compares the editor on two shelves at identical latency after the write acknowledgement', () => {
	const current = play(levels[2], solutions[2]),
		old = play(levels[2], { ...solutions[2], paths: { write: 0, read: 1, editor: 1 } });
	const editor = old.trays.find((t) => t.order.editor)!;
	expect(editor.order.at).toBeGreaterThan(old.trays[0].end);
	expect(editor.end - editor.order.at).toBe(184);
	expect(editor.queued).toBe(0);
	expect(current.trays.find((t) => t.order.editor)?.end).toBe(editor.end);
	expect(editor.reason).toEqual('Old copy');
});
it('keeps a durable record while a returning tray carries a copy', () => {
	const y = play(levels[0], solutions[0]);
	expect(y.shelves[0]).toHaveLength(1);
	expect(y.trays.map((t) => t.actual)).toEqual([1, 1, 1]);
	const split = play(levels[1], { ...solutions[1], paths: { save0: 0, save1: 1, diamond: 0, orange: 0 } });
	expect(split.trays.some((t) => t.reason === 'Empty shelf')).toBe(true);
});
it('charges the same service on both identical disks regardless of visual position', () => {
	const layout = solutions[1];
	const flipped = { ...layout, paths: { save0: 1, save1: 0, diamond: 1, orange: 0 } } satisfies Partial<Layout>;
	const times = (g: Partial<Layout>) => play(levels[1], g, 1.75).trays.map((t) => [t.end, t.queued, t.reason]);
	expect(times(layout)).toEqual(times(flipped));
});
it('only advances the priority wheel on competing classes and preserves identities', () => {
	const wins: number[] = [];
	for (let bits = 0; bits < 8; bits++) {
		const y = play(levels[4], { policy: 'weighted', turns: [0, 1, 2].map((n) => Boolean(bits & (1 << n))) });
		if (y.won) wins.push(bits);
		expect(y.racks).toEqual([[], []]);
		expect(y.trays[0].turn).toEqual(-1);
		expect(new Set(y.trays.map((t) => t.dispatched)).size).toBe(8);
	}
	expect(wins).toEqual([3]);
	const other = { ...levels[4], orders: levels[4].orders.map((o) => ({ ...o, urgent: !o.urgent })) };
	const y = play(other, { policy: 'weighted', turns: [false, true] });
	expect(
		y.trays
			.filter((t) => t.turn >= 0)
			.sort((a, b) => a.dispatched - b.dispatched)
			.slice(0, 2)
			.map((t) => !!t.order.urgent),
	).toEqual([false, true]);
});
it('requires independent read and update paths when demand changes', () => {
	expect(play(levels[5], { ...solutions[5], track: 'purge' }).result.good).toBe(7);
	expect(
		play(levels[5], { ...solutions[5], paths: { write: 0, editor: 1, diamond: 1, orange: 0 } }).result.stale,
	).toBe(1);
	expect(
		play(levels[5], { ...solutions[5], paths: { write: 0, editor: 0, diamond: 1, orange: 1 } }).result.late,
	).toBe(1);
});
