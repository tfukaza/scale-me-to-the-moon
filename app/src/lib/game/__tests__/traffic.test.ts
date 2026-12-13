import { describe, expect, it } from 'vitest';
import { MergedTraffic, messageHopMs, Traffic } from '../traffic';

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

	it('merges several records into one view', () => {
		const a = new Traffic(), b = new Traffic(), merged = new MergedTraffic();
		a.leg(read(1), 'x', 'y', 0, 4);
		b.stay(read(2), 'z', 0, 0, 10);
		a.advance(50);
		b.advance(30);
		merged.collect([a, b, undefined]);
		expect(merged.legs).toHaveLength(1);
		expect(merged.stays).toHaveLength(1);
		expect(merged.now).toBe(30);
	});
});
