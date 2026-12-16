import { expect, it } from 'vitest';
import { geometry } from '../floor';
import { loom } from '../loom';
import { replyPath, chamberPoint } from '../platform-floor';
import { mounts, platformMount, platformsFor, routePin, toolAt, leadMode, readFilter } from '../platform';
import { placeTool } from '../placement';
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

it('keeps side-to-front handoffs aligned to the projected mounting grid', () => {
	for (const side of [-1, 1]) {
		const lead = replyPath(0, 0, side);
		expect(lead[0]).toEqual({ x: side * platformMount.spacing, y: platformMount.output });
		expect(lead[1]).toEqual({ x: side * 12, y: 18 });
		const { x, y } = mounts[side === 1 ? 1 : 0];
		const axisZ = side === 1;
		const front = mounts[2];
		for (let i = -24; i <= 48; i++) {
			const p = chamberPoint(x, y, axisZ, i);
			expect(p.x).toBe(x - side * i);
			expect(Math.abs(p.y - (y - 15 + (7 * i) / 12))).toBeLessThanOrEqual(0.50001);
			if (i >= 24) expect(p).toEqual(chamberPoint(front.x, front.y, axisZ, i - 48));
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

it('uses typed tools in both directions when swapping positions on adjoining mounts', () => {
	const mounted = gradKits.find((s) => s.card.sockets.some((p) => p.patch?.reversible))!;
	const [deck] = platformsFor(mounted.card);
	const [left, right] = deck.bays;
	expect(left.patch).toBe(right.patch);
	expect(deck.secondary).toBe(0);
	const built = [1, 9, 9, 1, 1, 1];
	const moved = placeTool(built, deck, 2, { host: deck, tile: 0 })!;
	expect(moved).toEqual([1, 9, 9, 2, 2, 1]);
	expect([toolAt(left, moved[left.index]), toolAt(right, moved[right.index])]).toEqual(['router', 'filter']);
	expect(leadMode(left, moved[left.patch])).toBe('peer');
	expect(leadMode(right, moved[right.patch])).toBe('inbound');
	expect(placeTool(moved, deck, 0, { host: deck, tile: 2 })).toEqual(built);
	expect(placeTool(mounted.card.start, deck, 1, { host: deck, tile: 0 })).toEqual([0, 0, 0, 0, 2, 0]);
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

it('retains an old disconnected reader until a physical placement rebuilds the pair', () => {
	const { card } = juniorKits.find((s) =>
		s.card.sockets.some((socket) => socket.module?.input === 'read-cpu'),
	)!;
	const [host] = platformsFor(card);
	const [a, b] = host.bays;
	const initial = [...card.start];
	expect(readFilter(host, initial)).toBe('ready');
	for (const socket of [a, b]) {
		expect(leadMode(socket, 0)).toBe('reply');
		expect(leadMode(socket, 1)).toBe('open');
		expect(leadMode(socket, 2)).toBe('peer');
	}
	initial[b.patch] = 1;
	expect(readFilter(host, initial)).toBe('unwired');
	const moved = placeTool(initial, host, 0, { host, tile: 1 })!;
	expect([toolAt(a, moved[a.index]), toolAt(b, moved[b.index])]).toEqual(['filter', 'clone']);
	expect(moved[b.patch]).toBe(0);
	expect(readFilter(host, moved)).toBe('ready');
	expect(placeTool(moved, host, 1, { host, tile: 0 })).toEqual(card.start);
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

it('leaves both bottom jacks above the dock when a portrait reader pauses for a receipt', () => {
	const { b, positions, unit } = geometry(390, 844, 2.625, 6, false, true, false, undefined, true);
	expect(b.compact).toBe(true);
	for (const pad of [3, 4]) {
		const bottom = (positions[pad].y + 37) * unit + 26 + 38;
		expect(bottom + 130).toBeLessThan(844 - 133);
	}
});
