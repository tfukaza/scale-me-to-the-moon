import { expect, it } from 'vitest';
import { animationFrameMs } from '../../../ui/animation-frames';
import { kitShifts } from '../catalog';
import { moveCores } from '../cores';
import { cargoPosition, inletRise, silhouette } from '../module-cargo';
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

it('lifts each arrival once and draws the oldest parcel out without dropping its follower', () => {
	const play = run('request-path/2', [2, 1, 2, 2]);
	const bay = play.stations[1].cores!.sockets[0];
	const screen = (at: number) => play.pace.screenAt(at);
	for (let pass = 0; pass < 2; pass++) {
		play.seek(34);
		expect(bay.parcels).toEqual([8, 7]);
		expect(inletRise(bay, 0, 0, screen(34))).toBe(0);
		expect(inletRise(bay, 1, 11, screen(34))).toBe(-silhouette(7));
		const follower = bay.stackLifts[1];
		const height = inletRise(bay, 1, 11, screen(36));
		expect(height).toBeGreaterThan(-silhouette(7));
		expect(height).toBeLessThan(11);
		play.seek(36);
		expect(bay.parcels).toEqual([7]);
		expect(bay.stackLifts[0]).toBe(follower);
		expect(inletRise(bay, 0, 11, screen(36))).toBe(height);
		const moving = bay.cargo!;
		expect(moving).toMatchObject({ column: 8, fromStack: true });
		expect(cargoPosition(moving, screen(36))).toBe(-0.5);
		expect(cargoPosition(moving, screen(62))).toBe(0.5);
		// At 1× the tall seal cannot dive down the entire exit shaft in
		// the last few frames. Measure travel on the rollers and the lift.
		let previous = 0;
		for (let t = moving.start; t <= moving.end; t += animationFrameMs) {
			const x = 48 * cargoPosition(moving, t);
			const d = x < 16 ? ((x + 24) * 45) / 40 : 45 + ((x - 16) * silhouette(8)) / 8;
			expect(d - previous).toBeGreaterThanOrEqual(0);
			expect(d - previous).toBeLessThan(2);
			previous = d;
		}
	}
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

it('shows twenty simultaneous reads across the four fixed chambers and sends both actual copies together', () => {
	const p = run('catalog/2', [1, 2]);
	const station = p.stations[1];
	const bank = station.cores!;
	expect(bank.bank).toMatchObject({ fixed: true, count: 4, tool: 'clone' });
	const [a, b] = bank.sockets;
	const bays = [a, b, a.lower!, b.lower!];
	for (let pass = 0; pass < 2; pass++) {
		p.seek(4);
		expect(bank.waiting).toBe(16);
		expect(bays.map(bay => bay.parcels.length)).toEqual([4, 4, 4, 4]);
		expect(bays.map(bay => bay.cargo?.column)).toEqual([0, 1, 2, 0]);
		const queued = bays.map(bay => bay.parcels.slice());
		p.seek(9);
		expect(bank.waiting).toBe(12);
		for (const [i, bay] of bays.entries()) {
			expect(bay.cargo).toMatchObject({ column: queued[i][0], fromStack: true });
			expect(bay.parcels).toEqual(queued[i].slice(1));
		}
		p.seek(24);
		expect(bank.waiting).toBe(0);
		p.seek(48.99);
		expect(bank.host.returning).toBe(false);
		p.seek(49);
		expect(bank.host.returns.map(r => r?.column)).toEqual([3, 4]);
		expect(bank.host.working).toBe(false);
		p.seek(53);
		expect(bank.host.returns).toEqual([undefined, undefined]);
		expect(p.receipt.checks[0].value).toBe(20);
	}
	expect(run('catalog/2', [1, 0]).receipt.checks[0].value).toBe(18);
});

it('shows a save receipt separately from a subsequent read on the same dual-purpose host', () => {
	const p = run('morning-edition/2', [1, 1, 0]);
	const bank = p.stations[1].cores!;
	expect(bank.bank.tool).toBe('both');
	p.seek(51);
	expect(bank.host.returns[0]?.column).toBe(0);
	p.seek(56);
	expect(bank.host.returns[0]?.column).toBe(3);
	expect(run('first-server/1', [1, 1, 1, 1, 1]).stations[1].cores).toBeUndefined();
	expect(run('guestbook/1', [1, 1]).stations[1].cores).toBeUndefined();
});
