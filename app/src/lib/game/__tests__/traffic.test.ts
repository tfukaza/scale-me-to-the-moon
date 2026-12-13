import { describe, expect, it } from 'vitest';
import { messageHopMs, MountedTraffic, Traffic, withMounted } from '../traffic';

const read = (id: number) => ({ id, kind: 'read' as const });

describe('Traffic', () => {
	it('records legs and stays with the times given', () => {
		const t = new Traffic();
		t.leg(read(1), 'app', 'db', 10, 14);
		const stay = t.stay(read(1), 'db', 14, 20, 37);
		expect(t.legs[0]).toMatchObject({ id: 1, cable: 'app>db', t0: 10, t1: 14, reply: false, lost: false });
		expect(stay).toMatchObject({ node: 'db', arrive: 14, start: 20, end: 37, rejected: false });
	});

	it('settles an open stay without letting it end before it began', () => {
		const t = new Traffic();
		const stay = t.stay(read(1), 'broker', 100, Infinity, Infinity);
		t.settle(stay, 50, 80);
		expect(stay).toMatchObject({ arrive: 100, start: 100, end: 100 });
		const later = t.stay(read(2), 'broker', 100, Infinity, Infinity);
		t.settle(later, 130, 150);
		expect(later).toMatchObject({ start: 130, end: 150 });
	});

	it('cuts a lost packet short at the moment it was lost', () => {
		const t = new Traffic();
		t.leg(read(1), 'app', 'db', 0, 4);
		t.stay(read(1), 'db', 4, 4, 40);
		t.end(1, 12, true);
		expect(t.stays[0]).toMatchObject({ end: 12, lost: true });
		expect(t.legs[0].lost).toBe(false);
	});

	it('keeps a queue membership open until the packet is dequeued, once per packet', () => {
		const t = new Traffic();
		t.enqueue(read(7), 'broker', 0);
		t.enqueue(read(7), 'broker', 50);
		expect(t.stays).toHaveLength(1);
		expect(t.isQueued(7)).toBe(true);
		t.dequeue(7, 300);
		expect(t.isQueued(7)).toBe(false);
		expect(t.stays[0]).toMatchObject({ arrive: 0, start: 300, end: 300 });
	});

	it('records a round trip out along a path, through each machine and back', () => {
		const t = new Traffic();
		const back = t.trip(read(1), ['client', 'app', 'db'], 0, 10);
		expect(t.legs.map(l => [l.cable, l.reply])).toEqual([
			['client>app', false], ['app>db', false], ['app>db', true], ['client>app', true]]);
		expect(back).toBe(4 * messageHopMs + 20);
		t.roll();
		expect(t.flow.get('app>db')).toBe(1);
		expect(t.replyFlow.get('client>app')).toBe(1);
	});

	it('records time at a machine between arriving and leaving again', () => {
		const t = new Traffic();
		t.leg(read(1), 'app', 'db', 0, 5);
		t.stayBefore(read(1), 'db', 30);
		t.leg(read(1), 'app', 'db', 30, 35, true);
		t.stayBefore(read(1), 'app', 60);
		expect(t.stays.map(s => [s.node, s.arrive, s.end])).toEqual([['db', 5, 30], ['app', 35, 60]]);
	});

	it('publishes meters only when rolled', () => {
		const t = new Traffic();
		t.count('a>b');
		expect(t.flow.size).toBe(0);
		t.roll();
		expect(t.flow.get('a>b')).toBe(1);
		t.roll();
		expect(t.flow.size).toBe(0);
	});

	it('gives background messages their own negative ids', () => {
		const t = new Traffic();
		const a = t.background(), b = t.background();
		expect(a.id).toBeLessThan(0);
		expect(b.id).toBeLessThan(a.id);
	});

	it('stays bounded over a long run', () => {
		const t = new Traffic(100);
		for (let ms = 0; ms < 200_000; ms++) {
			t.leg(read(ms), 'a', 'b', ms, ms + 4);
			t.advance(ms);
		}
		expect(t.legs.length).toBeLessThan(2000);
		expect(t.legs.at(-1)!.t0).toBe(199_999);
	});
});

describe('MountedTraffic', () => {
	const read = (id: number) => ({ id, kind: 'read' as const, key: 'k' + id });
	/** A small floor: one request out to `db` and back, and one still waiting at `db`. */
	function bay() {
		const t = new Traffic();
		t.leg(read(1), 'app', 'db', 100, 104);
		t.stay(read(1), 'db', 104, 110, 140);
		t.leg(read(1), 'app', 'db', 140, 144, true);
		t.enqueue(read(2), 'db', 120);
		t.advance(200);
		return t;
	}

	it('copies a floor into its host: machines under a prefix, times on the host clock', () => {
		const mounted = new MountedTraffic();
		mounted.begin();
		mounted.add(bay(), 'bay/', 0, { since: 0, at: 5000, scale: 1 });
		expect(mounted.legs.map(leg => [leg.cable, leg.from, leg.to, leg.t0, leg.t1, leg.reply])).toEqual([
			['bay/app>bay/db', 'bay/app', 'bay/db', 5100, 5104, false],
			['bay/app>bay/db', 'bay/app', 'bay/db', 5140, 5144, true],
		]);
		expect(mounted.stays.map(stay => [stay.node, stay.arrive, stay.start, stay.end])).toEqual([
			['bay/db', 5104, 5110, 5140],
			['bay/db', 5120, Infinity, Infinity],
		]);
		expect(mounted.legs[0]).toMatchObject({ kind: 'read', key: 'k1', lost: false });
		expect(mounted.now).toBe(5200);
	});

	it('stretches a floor whose step covers less than its host\'s, and leaves out what ended before the step', () => {
		const mounted = new MountedTraffic();
		mounted.begin();
		// The floor's 100 ms from 100 on play over the host's second from 7000 on.
		mounted.add(bay(), 'bay/', 0, { since: 100, at: 7000, scale: 10 });
		expect(mounted.legs.map(leg => [leg.t0, leg.t1])).toEqual([[7000, 7040], [7400, 7440]]);
		mounted.begin();
		mounted.add(bay(), 'bay/', 0, { since: 141, at: 7000, scale: 10 });
		expect(mounted.legs.map(leg => leg.reply)).toEqual([true]);
		// The request that is still waiting stays; the one that left at 140 is gone.
		expect(mounted.stays.map(stay => stay.end)).toEqual([Infinity]);
	});

	it('keeps the packet ids of two floors apart, and apart from the host\'s own', () => {
		const mounted = new MountedTraffic();
		mounted.begin();
		mounted.add(bay(), 'a/', 0, { since: 0, at: 0, scale: 1 });
		mounted.add(bay(), 'b/', 1, { since: 0, at: 0, scale: 1 });
		const ids = new Set(mounted.legs.map(leg => leg.id));
		expect(ids.size).toBe(2);
		expect(ids.has(1)).toBe(false);
		// The same packet keeps one id across its legs and stays, and the low bits a painter hashes are unchanged.
		expect(mounted.stays[0].id).toBe(mounted.legs[0].id);
		expect(mounted.legs[0].id | 0).toBe(1);
	});

	it('reads a floor on a board that names and draws its machines differently', () => {
		const mounted = new MountedTraffic(), view = bay();
		view.stay(read(3), 'hidden', 150, 150, 160);
		mounted.begin();
		mounted.add(view, 'bay/', 0, { since: 0, at: 0, scale: 1 }, {
			node: id => id === 'hidden' ? undefined : id === 'db' ? 'writer' : id,
			between: () => ['pool'],
		});
		// A crossing through a machine the board draws in between is split evenly; a reply runs it backwards.
		expect(mounted.legs.map(leg => [leg.cable, leg.t0, leg.t1, leg.reply])).toEqual([
			['bay/app>bay/pool', 100, 102, false],
			['bay/pool>bay/writer', 102, 104, false],
			['bay/pool>bay/writer', 140, 142, true],
			['bay/app>bay/pool', 142, 144, true],
		]);
		expect(new Set(mounted.stays.map(stay => stay.node))).toEqual(new Set(['bay/writer']));
	});

	it('starts each assembly afresh and reuses its entries', () => {
		const mounted = new MountedTraffic();
		mounted.begin();
		mounted.add(bay(), 'bay/', 0, { since: 0, at: 0, scale: 1 });
		const first = mounted.legs[0];
		mounted.begin();
		expect([mounted.legs.length, mounted.stays.length, mounted.now]).toEqual([0, 0, 0]);
		mounted.add(bay(), 'other/', 0, { since: 0, at: 0, scale: 1 });
		expect(mounted.legs).toContain(first);
		expect(first.from).toBe('other/app');
	});

	it('rides along with its host\'s live record', () => {
		const host = new Traffic(), mounted = new MountedTraffic();
		const view = withMounted(host, [mounted]);
		host.leg(read(9), 'a', 'b', 0, 4);
		host.advance(50);
		expect([view.legs.length, view.now, view.mounted]).toEqual([1, 50, [mounted]]);
		expect(view.legs).toBe(host.legs);
	});
});

