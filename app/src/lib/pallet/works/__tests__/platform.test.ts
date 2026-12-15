import { expect, it } from 'vitest';
import { geometry } from '../floor';
import { loom } from '../loom';
import { leadPath } from '../platform-floor';
import {
	platformMount,
	platformsFor,
	routePin,
	toolAt,
	leadMode,
	leadPin,
	swapTools,
	readFilter,
} from '../platform';
import { matchAndAssemble } from '../kit-platform';
import { gradKits, juniorKits } from '../catalog';

it('uses the same mount geometry for cloned pallets and two-stage queries', () => {
	const first = gradKits[0].card;
	const [dock] = platformsFor(first);
	expect(dock.gate).toBe(4);
	expect(dock.bays.map((bay) => toolAt(bay, 1))).toEqual(['store', 'clone']);
	const renamed = {
		...matchAndAssemble,
		pads: matchAndAssemble.pads.map((pad) => ({ ...pad, name: '?' })),
		sockets: matchAndAssemble.sockets.map((s) => ({ ...s, title: '?' })),
	};
	const hosts = platformsFor(renamed);
	expect(hosts.map(({ bays }) => bays.map((b) => b.patch))).toEqual([
		[-1, -1],
		[6, 7],
		[8, 9],
	]);
	expect(hosts.map(({ bays }) => bays.map((b) => toolAt(b, renamed.start[b.index])))).toEqual([
		['router', 'router'],
		['filter', 'assemble'],
		['assemble', 'empty'],
	]);
});

it('keeps leads on the same projected axes as the floor in either direction', () => {
	for (const side of [-1, 1])
		for (const chain of [true, false]) {
			const lead = leadPath(0, 0, side, chain);
			expect(lead[0]).toEqual({ x: side * platformMount.spacing, y: platformMount.output });
			expect(lead.at(-1)).toEqual(chain ? { x: -side * 24, y: -17 } : { x: side * 12, y: 18 });
			for (let j = 1; j < lead.length; j++) {
				const p = lead[j],
					q = lead[j - 1];
				expect(12 * Math.abs(p.y - q.y)).toBe(7 * Math.abs(p.x - q.x));
			}
		}
});

it('fits both full platforms and their controls after resizing on fractional grids', () => {
	for (const dpr of [1, 1.25, 1.5, 1.875, 2, 2.625, 3]) {
		for (const width of [312, 384, 580, 733, 758, 970, 1180, 1380, 1760]) {
			const { b, positions, unit } = geometry(width, 844, dpr, 4, false, true, false, 480, true);
			expect(unit * dpr).toBeCloseTo(Math.round(unit * dpr));
			for (const { x, y } of positions.slice(2)) {
				expect(Math.min(x, b.w - x)).toBeGreaterThanOrEqual(128);
				expect(y).toBeGreaterThanOrEqual(101);
				expect((b.h - y - platformMount.label) * unit).toBeGreaterThanOrEqual(48);
			}
			const runs = loom(
				b.w,
				b.h,
				positions,
				[
					[0, 1],
					[1, 2],
					[1, 3],
				],
				new Set([2, 3]),
			);
			for (const path of runs) {
				expect(path.every((p) => p.x >= 0 && p.x <= b.w && p.y >= 0 && p.y < b.h)).toBe(true);
			}
		}
	}
});

it('disconnects individual dispatch fibers without removing the mounted Router', () => {
	expect([0, 1, 2, 3, 4].map((pin) => routePin(pin, 0))).toEqual([4, 2, 1, 3, 0]);
	expect([0, 1, 2, 3, 4].map((pin) => routePin(pin, 1))).toEqual([2, 4, 0, 3, 1]);
});

it('moves typed modules between opposite pin orders and leaves the lead anchored', () => {
	const mounted = gradKits.find((s) => s.card.sockets.some((p) => p.patch?.reversible))!;
	const [deck] = platformsFor(mounted.card);
	const [left, right] = deck.bays;
	expect(left.patch).toBe(right.patch);
	expect(deck.secondary).toBe(0);
	const built = [1, 9, 9, 1, 1, 1];
	const moved = swapTools(built, left, right)!;
	expect(moved).toEqual([1, 9, 9, 2, 2, 1]);
	expect([toolAt(left, moved[left.index]), toolAt(right, moved[right.index])]).toEqual(['router', 'filter']);
	expect(leadMode(left, moved[left.patch])).toBe('peer');
	expect(leadMode(right, moved[right.patch])).toBe('inbound');
	expect(leadPin(right, 1, left)).toBe(2);
	expect(leadPin(right, 2, left)).toBe(0);
	expect(leadPin(left, 1, right)).toBe(0);
	expect(leadPin(left, 2, right)).toBe(1);
	expect(leadPin(right, 2)).toBeUndefined();
	expect(leadPin(right, 2, right)).toBeUndefined();
	expect(swapTools(moved, right, left)).toEqual(built);
	expect(swapTools(mounted.card.start, left, right)).toEqual([0, 0, 0, 0, 2, 0]);
	expect(swapTools([1, 9, 9, 1, 2, 1], left, right)).toBeUndefined();
});

it('leaves both the stamp rack and the second fiber jack inside the phone floor', () => {
	for (const width of [312, 352, 382, 405, 580, 672])
		for (const dpr of [1, 1.25, 1.5, 1.875, 2, 2.625, 3]) {
			const { unit, b, positions } = geometry(width, 844, dpr, 4, false, true, false, undefined, 'stamps');
			const [, hub, , db] = positions;
			expect(unit * dpr).toBeCloseTo(Math.round(unit * dpr));
			expect(Math.min(hub.x, b.w - hub.x)).toBeGreaterThanOrEqual(128);
			expect((hub.y - 110) * unit).toBeGreaterThanOrEqual(84);
			expect((b.h - db.y - 37) * unit).toBeGreaterThanOrEqual(38);
			expect((b.w - db.x) * unit).toBeGreaterThanOrEqual(72);
		}
});

it('moves a read source without moving the cable or losing workshop choices', () => {
	const { card } = juniorKits.find((s) =>
		s.card.sockets.some((socket) => socket.module?.input === 'read-cpu'),
	)!;
	const [host] = platformsFor(card);
	const [a, b] = host.bays;
	const initial = [...card.start];
	expect(readFilter(host, initial)).toBe('ready');
	for (const socket of [a, b]) {
		expect(leadMode(socket, 0)).toBe('reply');
		expect(leadPin(socket, 0)).toBe(1);
		expect(leadMode(socket, 1)).toBe('open');
		expect(leadPin(socket, 1)).toBe(0);
		expect(leadPin(socket, 0, socket === a ? b : a)).toBe(2);
		expect(leadMode(socket, 2)).toBe('peer');
		expect(leadPin(socket, 2, socket === a ? b : a)).toBe(1);
	}
	initial[b.patch] = 1;
	expect(readFilter(host, initial)).toBe('unwired');
	const moved = swapTools(initial, b, a)!;
	expect([toolAt(a, moved[a.index]), toolAt(b, moved[b.index])]).toEqual(['filter', 'clone']);
	expect(moved[b.patch]).toBe(1);
	expect(readFilter(host, moved)).toBe('ready');
	expect(swapTools(moved, b, a)).toEqual(initial);
	moved[a.index] = 0;
	expect(readFilter(host, moved)).toBe('missing');
});

it('keeps the platform, three-key reach switches and fibers in frame on a six-machine board', () => {
	for (const width of [312, 352, 382, 405, 580, 734, 748, 1002, 1340, 1740]) {
		for (const dpr of [1, 1.25, 1.5, 1.875, 2, 2.625, 3]) {
			const { unit, positions, b } = geometry(width, 844, dpr, 6, false, true, true, 520, true);
			const [, hub, broker, , , cache] = positions;
			expect(unit * dpr).toBeCloseTo(Math.round(unit * dpr));
			expect(Math.min(hub.x, b.w - hub.x)).toBeGreaterThanOrEqual(128);
			for (const { x } of [hub, broker])
				expect(Math.min(x * unit, width - x * unit)).toBeGreaterThanOrEqual(71);
			expect((b.h - broker.y - 37) * unit).toBeGreaterThanOrEqual(92);
			expect(cache.y).toBeGreaterThanOrEqual(104);
			const paths = loom(
				b.w,
				b.h,
				positions,
				[
					[1, 4],
					[1, 2],
					[2, 3],
					[3, 4],
					[0, 1],
					[1, 5],
				],
				new Set([1]),
			);
			for (const path of paths)
				expect(path.every((p) => p.x >= 0 && p.x <= b.w && p.y >= 0 && p.y < b.h)).toBe(true);
		}
	}
});
