import { expect, it } from 'vitest';
import { kitShifts } from '../catalog';
import { moveCores } from '../cores';
import { Playback } from '../playback';

const run = (key: string, pins: number[]) =>
	new Playback(
		kitShifts.find((s) => s.key === 'kits/' + key)!,
		pins,
	);

it('moves a machine to another fault domain at the same price, with either spare host', () => {
	const packed = run('app-outages/1', [2, 0, 0, 0]);
	const { sockets } = packed.shift.card;
	expect(packed.receipt.checks.map((c) => c.value)).toEqual([0, 7]);
	expect(packed.receipt.marks[packed.problem].diagnosis?.pad).toBe(1);
	for (const to of [1, 2]) {
		const next = moveCores(sockets, packed.pins, 0, to)!;
		const split = run('app-outages/1', next);
		expect(split.passed).toBe(true);
		expect(split.receipt.checks.map((c) => c.value)).toEqual([5, 7]);
	}
	expect(packed.pins).toEqual([2, 0, 0, 0]);
	expect(moveCores(sockets, packed.pins, 0, 3)).toBeUndefined();
	expect(moveCores(sockets, packed.pins, 1, 2)).toBeUndefined();
});

it('duplicates whole floors and restores a host before the next wave dispatches', () => {
	const play = run('app-outages/2', [3, 3, 0, 2]);
	const { sockets } = play.shift.card;
	expect(moveCores(sockets, play.pins, 0, 2)).toEqual([2, 3, 2, 2]);
	expect(moveCores(sockets, [3, 3, 1, 2], 0, 2)).toBeUndefined();
	expect(run('app-outages/2', [3, 3, 0, 0]).receipt.checks[0].value).toBe(2);
	expect(play.receipt.checks.map((c) => c.value)).toEqual([12, 28]);
	const a = play.stations[1].cores!,
		b = play.stations[3].cores!;
	const [first, next] = play.receipt.marks.filter((m) => m.op === 'off');
	expect(first.until).toBe(next.at);
	for (let repeat = 0; repeat < 2; repeat++) {
		play.seek(29);
		expect(a.host.offline).toBe(true);
		expect(b.host.offline).toBe(false);
		expect(b.sockets[0].cargo?.column).toBe(0);
		expect(b.sockets[0].lower?.cargo?.column).toBe(2);
		expect(b.sockets[0].motor).toBe(b.sockets[0].cargo);
		expect(b.sockets[0].lower?.motor).toBe(b.sockets[0].lower?.cargo);
		play.seek(next.at);
		expect(a.host.offline).toBe(false);
		expect(b.host.offline).toBe(true);
		expect(b.sockets[0].lower?.cargo).toBeUndefined();
		expect(b.sockets[0].cargo).toBeUndefined();
		expect(b.sockets[0].lower?.motor).toBeUndefined();
		expect(b.sockets[0].motor).toBeUndefined();
	}
});

it('keeps a waiting write with its reserved machine across the exact handoff', () => {
	const play = run('request-path/2', [2, 2, 2, 2]);
	const bank = play.stations[1].cores!;
	expect(bank.bank.tool).toBe('store');
	play.seek(35);
	expect(bank.sockets.map((b) => [b.cargo?.column, b.lower?.cargo?.column])).toEqual([
		[6, 8],
		[7, 6],
	]);
	expect(bank.sockets[0].parcels).toEqual([7]);
	const active = bank.sockets[0].motor;
	expect(active?.end).toBeCloseTo(play.pace.screenAt(36));
	play.seek(36);
	expect(bank.sockets[0].motor?.start).toBe(active?.end);
	expect(bank.sockets[0].cargo).toMatchObject({ column: 7, fromStack: true });
	expect(bank.sockets[0].parcels).toEqual([]);
	play.seek(35);
	expect(bank.sockets[0].motor).toBe(active);
	expect(bank.sockets[0].parcels).toEqual([7]);
});

it('puts two reads in parallel chambers when the player adds capacity', () => {
	const single = run('on-call/1', [0, 0]);
	const pair = run('on-call/1', [1, 0]);
	single.seek(23);
	pair.seek(23);
	expect(single.stations[1].cores!.sockets[0].parcels).toEqual([1]);
	expect(pair.stations[1].cores!.sockets.map((b) => b.cargo?.column)).toEqual([0, 1]);
	expect([single, pair].map((p) => p.receipt.checks[0].value)).toEqual([3, 10]);
	expect(single.stations[1].cores!.bank.rack).toBeUndefined();
});

it('shows actual rack occupancy, independent of working CPUs and sender drops', () => {
	for (const [pin, capacity] of [0, 2, 6].entries()) {
		const play = run('request-path/2', [2, 1, pin, 2]);
		const bank = play.stations[1].cores!;
		expect(bank.bank.rack).toBe(capacity);
		const refused = play.receipt.marks.filter((m) => m.bufferFull === 'intake');
		expect(refused).toHaveLength([4, 2, 0][pin]);
		expect(play.passed).toBe(pin === 2);
		for (const at of [0, 10, 16, 22, 28, 34, 35, 36, 52, 94, 35, 0]) {
			play.seek(at);
			const waiting = play.stations[1].waiting;
			expect(bank.waiting).toBe(waiting.length);
			expect(bank.waiting).toBeLessThanOrEqual(capacity);
			expect(bank.host.refused).toBe(false);
			if (at === 35) expect(bank.waiting).toBe(Math.min(capacity, 3));
			if (at === 36) expect(bank.waiting).toBe(Math.max(0, Math.min(capacity, 3) - 1));
			if (!at || at === 94) expect(bank.spills).toEqual([]);
		}
		for (const m of refused) {
			play.seek(m.at, play.receipt.marks.indexOf(m));
			expect(bank.spills).toContain(m);
			expect(bank.spillAge(m)).toBe(0);
			expect(bank.waiting).toBe(capacity);
			expect(bank.sockets.every((b) => b.cargo)).toBe(true);
		}
	}
	const sender = run('request-path/2', [2, 1, 1, 0]);
	sender.seek(3);
	expect(sender.dock!.sender!.spills).toHaveLength(6);
	expect(sender.stations[1].cores!.spills).toEqual([]);
});
