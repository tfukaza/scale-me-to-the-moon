import { expect, it } from 'vitest';
import { PacketLine, stockRoute } from '../../../game/resources/packet-line';
import { drawerLoad, drawerReach, waitingPickup, waitingRise } from '../../vault';
import { campaign } from '../course';
import { Playback, StationView } from '../playback';

const shift = (key: string) => campaign.find((s) => s.key === 'kits/' + key)!;

it('keeps the next queued tray above a pickup until the first load clears the rollers', () => {
	const single = new Playback(shift('catalog/1'), [0, 0]);
	const pg = single.stations[2];
	single.seek(44.99);
	expect(pg.waiting.map((m) => m.key)).toEqual([1, 2]);
	expect(waitingRise(pg.drives, 44.99, false)).toBe(0);
	for (const [now, rise] of [[45, 7], [47, 3], [49, 0], [45, 7]]) {
		single.seek(now);
		expect(pg.drives[0]?.key).toBe(1);
		expect(pg.waiting.map((m) => m.key)).toEqual([2]);
		expect(waitingRise(pg.drives, now, false)).toBe(rise);
		expect(waitingRise(pg.drives, now, true)).toBe(0);
	}
	const two = new Playback(shift('catalog/1'), [1, 0]);
	two.seek(44.99);
	expect(two.stations[2].waiting.map((m) => m.key)).toEqual([2]);
	expect(two.stations[2].drives.map((m) => m?.key)).toEqual([0, 1]);
	expect([single.passed, two.passed]).toEqual([false, true]);
});

it('keeps the same revision on the queued carton as it enters the hoist', () => {
	const shiftA = shift('sharding/1');
	const run = new Playback(shiftA, shiftA.card.start);
	const pg = run.stations[2];
	run.seek(26.5);
	expect(pg.waiting[0]).toMatchObject({ key: 1, version: 2, until: 42.5, waitingFor: 'write' });
	run.seek(42.5);
	expect(pg.drives[0]).toMatchObject({ key: 1, version: 2, at: 42.5 });
	expect(waitingRise(pg.drives, 42.5, false)).toBe(11);
});

it('shows independent shard drives, including immediate local index updates and queued reads', () => {
	const p = new Playback(shift('viral-link/2'), [1, 1, 0, 0, 0]);
	const pg = p.stations[2];
	p.seek(32);
	expect(pg.drives[2]).toMatchObject({ op: 'copy', from: undefined });
	expect(waitingPickup(pg.drives[2])).toBe(false);
	expect(pg.waiting[0]).toMatchObject({ key: 2, version: 1, waitingFor: 'write' });
	p.seek(40);
	expect(waitingPickup(pg.drives[1])).toBe(true);
	p.seek(62);
	expect(pg.drives.map((m) => m?.key)).toEqual([5, 4, 3, 2]);
	p.seek(861.9);
	expect(pg.waiting.slice(0, 3).map((m) => m.key)).toEqual([27, 28, 29]);
	p.seek(862);
	expect(pg.drives[0]).toMatchObject({ key: 27, stockKey: 61, until: 866 });
	expect(waitingPickup(pg.drives[0])).toBe(true);
});

it('carries a replicated edition into the spare drawer while a read holds the old one', () => {
	const line = new PacketLine(
		{ requests: [{ at: 0, key: 0, put: 2 }, { at: 40, key: 0 }], lag: 20, secondary: 3 },
		{ ...stockRoute, disks: 2, copy: true, publicCopy: true }, 7143,
	).finish();
	const view = new StationView('replica', 3, 12, line.marks, undefined, undefined, { diskLanes: 2 });
	for (const at of [69, 70, 71, 72, 70]) {
		view.seek(at);
		expect(view.drives[0]).toMatchObject({ op: 'read', version: 1 });
		expect(view.shelf[0].version).toBe(at < 72 ? 1 : 2);
		if (at < 72) expect(drawerLoad(view.drives[1]!, at)).toBe(at < 70.5 ? 2 : 0);
		else expect(view.drives[1]).toBeUndefined();
	}
});

it('keeps the first row on the lift through an overlapping read and hands off each lane independently', () => {
	const run = new Playback(shift('catalog/1'), [1, 0]);
	const pg = run.stations[2];
	const keys = (ms: number) => {
		run.seek(ms);
		expect(pg.work?.mark).toBe(pg.drives[0]);
		return pg.drives.map((m) => m?.stockKey);
	};
	expect(keys(0)).toEqual([undefined, undefined]);
	expect(keys(13)).toEqual([0, undefined]);
	expect(keys(28)).toEqual([0, 1]);
	const orange = pg.drives[1]!;
	expect(orange).toMatchObject({ at: 28, until: 60, diskLane: 1, op: 'read' });
	expect(waitingPickup(orange)).toBe(false);
	expect(drawerReach(orange, 28, false)).toBe(0);
	expect(drawerReach(orange, 35, false)).toBe(5);
	expect(drawerLoad(orange, 35)).toBe(0);
	expect(keys(44)).toEqual([0, 1]);
	expect(drawerReach(orange, 44, false)).toBe(0);
	expect(pg.waiting.map((m) => m.key)).toEqual([2]);
	expect(keys(45)).toEqual([2, 1]);
	expect(pg.waiting.length).toBe(0);
	expect(waitingPickup(pg.drives[0])).toBe(true);
	expect(drawerReach(pg.drives[1], 52, false)).toBe(5);
	expect(drawerLoad(pg.drives[1]!, 52)).toBe(1);
	expect(drawerReach(pg.drives[1], 59, false)).toBe(1);
	expect(drawerReach(pg.drives[1], 59.999, false)).toBe(0);
	expect(keys(60)).toEqual([2, 3]);
	expect(waitingPickup(pg.drives[1])).toBe(true);
	expect(drawerReach(pg.drives[1], 60, false)).toBe(0);
	expect(drawerReach(pg.drives[1], 64, false)).toBe(0);
	expect(drawerReach(pg.drives[1], 69, false)).toBe(5);
	expect(drawerLoad(pg.drives[1]!, 69)).toBe(0);
	expect(keys(run.receipt.duration)).toEqual([undefined, undefined]);
	expect(keys(28)).toEqual([0, 1]);
	expect(pg.drives[1]).toBe(orange);
	expect(run.passed).toBe(true);
});

it('shows installed lanes separately from the work that acquired them', () => {
	for (const [id, pins, lanes, peak, pass] of [
		['catalog/1', [0, 0], 1, 1, false],
		['catalog/1', [2, 0], 4, 3, false],
		['catalog/2', [1, 1], 2, 1, false],
		['catalog/2', [1, 2], 2, 2, true],
		['on-call/2', [0, 1], 2, 2, true],
		['midnight-drop/1', [1, 2, 2, 0, 0], 4, 4, true],
	] as const) {
		const p = new Playback(shift(id), pins);
		const pg = p.stations[2];
		expect(pg.drives).toHaveLength(lanes);
		let busiest = 0;
		for (const m of p.receipt.marks) {
			if (m.diskLane === undefined) continue;
			p.seek(m.at);
			expect(pg.drives[m.diskLane]).toBe(m);
			busiest = Math.max(busiest, pg.drives.filter(Boolean).length);
		}
		expect(busiest, id).toBe(peak);
		expect(p.passed, id).toBe(pass);
	}
});

it('unloads a write, keeps a miss empty and parks at the exact end in reduced motion', () => {
	const requests = [
		{ at: 0, key: 0 },
		{ at: 0, key: 2, put: 2 },
	];
	const run = new PacketLine({ requests }, { ...stockRoute, api: 2, disks: 2 }, 7143).finish();
	const pg = new StationView('store', 2, 32, run.marks);
	pg.seek(25);
	const write = pg.drives[1]!;
	expect(write).toMatchObject({ op: 'write', version: 2, stockKey: 2 });
	const miss = { ...write, op: 'read' as const, version: undefined, shelf: [] };
	for (const job of [write, miss]) {
		expect(drawerReach(job, job.at, true)).toBe(5);
		expect(drawerReach(job, job.until! - 1, true)).toBe(5);
	}
	expect(drawerLoad(write, write.at)).toBe(2);
	expect(drawerLoad(write, write.until! - 1)).toBe(0);
	expect(drawerLoad(miss, miss.at)).toBe(0);
	expect(drawerLoad(miss, miss.until! - 1)).toBe(0);
	expect(drawerReach(write, write.until!, true)).toBe(0);
	pg.seek(write.until!);
	expect(pg.drives[1]).toBeUndefined();
	expect(pg.shelf).toContainEqual({ key: 2, version: 2 });
});
