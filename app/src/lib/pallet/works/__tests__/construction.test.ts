import { expect, it } from 'vitest';
import { campaign } from '../course';
import { dismantle, foundations, inventory, lots, nearest, sitePlan, validLayout, wireSlot } from '../construction';
import { geometry } from '../floor';
import { Playback } from '../playback';
import { resume, record } from '../progress';
import { builds } from './course-fixture';

const first = campaign.find((s) => s.key === 'kits/first-server/1')!;
const card = first.card;
const wired = builds['first-server/1'];
const home = { x: 0, y: 0 };

it('keeps the landing bare until placed and ports the pins from an earlier save', () => {
	expect(foundations(card, card.start)).toEqual([null, null, null]);
	expect(foundations(card, [1, 0, 1, 1, 1])).toEqual([home, home, null]);
	expect(foundations(card, wired)).toEqual([home, home, home]);
	expect(wireSlot(card, 2, 1)).toBe(wireSlot(card, 1, 2));
	expect(wireSlot(card, 0, 2)).toBe(-1);
	expect(dismantle(card, wired, 2)).toEqual([1, 0, 1, 1, 1]);
	expect(dismantle(card, wired, 1)).toEqual(card.start);
	expect(dismantle(card, wired, 0)).toEqual([0, 1, 1, 1, 1]);
	expect(new Playback(first, dismantle(card, wired, 2)).passed).toBe(false);
	expect(new Playback(first, wired).passed).toBe(true);
});

it('offers only hardware declared at a physical socket, including shared destinations', () => {
	const boards = campaign.filter((s) => inventory(s.card).size);
	expect(boards.length).toBeGreaterThan(15);
	for (const shift of boards) {
		const pins = builds[shift.card.id + '/' + shift.card.goal];
		const sites = foundations(shift.card, pins);
		for (const i of inventory(shift.card)) {
			const next = dismantle(shift.card, pins, i);
			for (const [n, socket] of shift.card.sockets.entries()) {
				if (socket.jack === undefined || (i !== socket.pad && i !== socket.jack)) continue;
				if (pins[n]) expect(sites[i]).toBeTruthy();
				expect(next[n]).toBe(0);
			}
			expect(foundations(shift.card, next, sites.with(i, null))[i]).toBeNull();
		}
	}
});

it('reprojects relative half tiles without changing a single workload measurement', () => {
	const layout = [home, { x: 3, y: -5 }, home];
	const play = new Playback(first, wired);
	const receipt = structuredClone(play.receipt);
	for (const dpr of [1, 1.25, 1.5, 2, 2.625]) {
		const base = geometry(1210, 880, dpr, 3, false, true, false, 620, true);
		const placed = sitePlan(base, layout);
		const p = placed.positions[1];
		const sites = lots(base, base, 1, false);
		expect(sites.length).toBeGreaterThan(8);
		expect(nearest(sites, p.x + 1, p.y + 1).by).toEqual(layout[1]);
		for (const { by, point } of sites) {
			expect(Number.isInteger((by.x + by.y) / 2)).toBe(true);
			expect(point.x).toBe(base.positions[1].x + 12 * by.x);
			expect(point.y).toBe(base.positions[1].y + 7 * by.y);
			expect(point.x).toBeGreaterThanOrEqual(128);
			expect(point.x).toBeLessThanOrEqual(base.b.w - 128);
			for (const i of [0, 2]) expect(Math.abs(point.x - base.positions[i].x)).toBeGreaterThanOrEqual(236);
		}
	}
	expect(play.receipt).toEqual(receipt);
});

it('allows a smaller task machine closer to a host without crowding its controls', () => {
	const floor = {
		...geometry(1400, 880, 1, 2, false, true),
		positions: [{ x: 320, y: 300 }, { x: 608, y: 300 }],
	};
	const layout = [home, { x: -8, y: 0 }];
	const task = { ...floor, tiles: [4, 2] };
	const host = { ...floor, tiles: [4, 4] };
	expect(sitePlan(task, layout).positions[1].x).toBe(512);
	expect(sitePlan(host, layout).positions[1].x).toBe(608);
	expect(sitePlan(task, [home, { x: -10, y: 0 }]).positions[1].x).toBe(608);
});

it('keeps a keyboard step available at tight desktop homes and restores the chosen site', () => {
	for (const [floor, pad, dx, dy] of [
		// S3 between the two FFmpeg rows and the right edge.
		[geometry(938, 720, 1, 5, false, true), 4, 0, 14],
		// Elasticsearch starts above the usual roof allowance.
		[geometry(1091, 810, 1.25, 6, false, true, false, 642, true), 5, 0, 14],
		// Kafka shares a row with the Redis controls.
		[geometry(790, 600, 1, 6, false, true, false, undefined, true), 4, 0, -14],
		// The two owners are stacked closer than the usual aisle.
		[geometry(1360, 1024, 1.25, 4, false, true, false, 856, 'stamps'), 3, -24, 0],
	] as const) {
		const start = floor.positions[pad];
		const sites = lots(floor, floor, pad, false);
		const target = { x: start.x + dx, y: start.y + dy };
		const chosen = nearest(sites, target.x, target.y);
		expect(chosen.point).toEqual(target);
		const saved = floor.positions.map((_, i) => i === pad ? chosen.by : home);
		expect(sitePlan(floor, saved).positions).toEqual(floor.positions.with(pad, target));
		for (const { point } of sites) {
			expect(point.y).toBeGreaterThanOrEqual(Math.min(145, start.y));
			expect(point.x).toBeLessThanOrEqual(Math.max(floor.b.w - 128, start.x));
			for (const [i, neighbor] of floor.positions.entries()) {
				if (i === pad) continue;
				const across = Math.abs(point.x - neighbor.x);
				const down = Math.abs(point.y - neighbor.y);
				if (across >= 236 || down >= 190) continue;
				expect(across).toBeGreaterThanOrEqual(Math.abs(start.x - neighbor.x));
				if (across < 180) expect(down).toBeGreaterThanOrEqual(Math.abs(start.y - neighbor.y));
			}
		}
	}
});

it('keeps unpowered installations separate from live wires and validates old save input', () => {
	const data = new Map<string, string>();
	const storage = {
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => data.set(key, value),
	};
	const sites = [null, { x: -2, y: 0 }, home];
	record(storage, first, card.start, [], [first], true, sites);
	expect(resume(storage, [first], true).layouts.get(first.key)).toEqual(sites);
	expect(resume(storage, [first]).layouts.size).toBe(0);
	expect(validLayout([null, { x: 1, y: 0 }, home], 3)).toBe(false);
	expect(validLayout([null, { x: 400, y: 0 }, home], 3)).toBe(false);
	expect(validLayout([null], 3)).toBe(false);
});

it('keeps a connected fiber removable when an unrelated input goes offline', () => {
	for (const [key, pins, a, b] of [
		['kits/knowledge-assistant/2', [1, 0, 2, 0, 0, 1, 0, 0, 0], 4, 5],
		['kits/premiere/1', [0, 0, 0, 0, 1], 3, 4],
	] as const) {
		const shift = campaign.find((s) => s.key === key)!;
		const idle = new Playback(shift, pins);
		expect(idle.wires).toContainEqual([a, b]);
		const cut = pins.with(wireSlot(shift.card, a, b), 0);
		expect(new Playback(shift, cut).wires).not.toContainEqual([a, b]);
	}
});

it('shares application routes on connected hosts while keeping each CPU and power lead independent', () => {
	const shift = campaign.find((s) => s.key === 'kits/video-site/5')!;
	const { card } = shift;
	const pins = builds['video-site/5'];
	const installed = new Playback(shift, pins);
	const { fitted } = installed.receipt;
	const detached = new Playback(shift, dismantle(card, pins, 6));
	expect(installed.pinsByPad[1]).toEqual([1]);
	expect(installed.pinsByPad[6]).toEqual([2]);
	expect(installed.bays[6]).toMatchObject({ slot: 6, host: 6, installed: false });
	expect(wireSlot(card, 6, 0, detached.receipt.fitted)).toBe(2);
	expect(detached.pins).toEqual(pins.with(2, 0));
	for (const peer of [3, 5]) {
		const slot = wireSlot(card, 1, peer, fitted);
		expect(slot).toBeGreaterThan(0);
		expect(wireSlot(card, 6, peer, fitted)).toBe(slot);
		expect(wireSlot(card, peer, 6, fitted)).toBe(slot);
		expect(wireSlot(card, 6, peer, detached.receipt.fitted)).toBe(-1);
		expect(installed.wires).toContainEqual([peer, 6]);
		expect(detached.wires).toContainEqual([1, peer]);
		expect(detached.wires).not.toContainEqual([peer, 6]);
	}
});

it('ends local leases on demolition, including those carried in from an earlier shift', () => {
	for (const goal of [4, 5, 6]) {
		const video = campaign.find((s) => s.key === 'kits/video-site/' + goal)!;
		const { card } = video;
		const connected = card.start.with(8, 1).with(9, 1);
		const detached = connected.with(8, 0);
		expect(foundations(card, detached)[5]).toEqual(home);
		const removed = dismantle(card, connected, 5);
		expect(removed).toEqual(card.start.with(8, 0).with(9, 0));
		expect(foundations(card, removed)[5]).toBeNull();
		if (goal === 4) {
			expect(new Playback(video, connected).passed).toBe(true);
			expect(new Playback(video, removed).receipt.checks).toEqual(new Playback(video, card.start).receipt.checks);
		}
	}
});
