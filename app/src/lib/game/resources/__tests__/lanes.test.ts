import { describe, expect, it } from 'vitest';
import { WorkLanes } from '../lanes';
import { messageHopMs, Traffic } from '../../traffic';

describe('WorkLanes', () => {
	it('reports first service once, even when a scan is interrupted by a quick lookup', () => {
		const lanes = new WorkLanes(['disk']);
		const events: string[] = [];
		function add(name: string, units: number, quick = false) {
			lanes.enqueue(0, units, quick, () => events.push(name + ' done'), undefined, () => events.push(name));
		}
		add('scan', 3);
		add('next', 1);
		lanes.step(0);
		expect(events).toEqual([]);
		lanes.step(1);
		add('lookup', 1, true);
		lanes.step(2);
		expect(events).toEqual(['scan', 'lookup', 'lookup done']);
		lanes.step(1);
		expect(events.at(-1)).toBe('scan done');
		lanes.step(1);
		expect(events).toEqual(['scan', 'lookup', 'lookup done', 'scan done', 'next', 'next done']);
	});

	it('spends a budget of units per lane each round and finishes work in the round that completes it', () => {
		const lanes = new WorkLanes(['p0', 'p1']);
		const done: string[] = [];
		lanes.enqueue(0, 7, false, () => done.push('write'));
		lanes.enqueue(0, 2, false, () => done.push('read'));
		lanes.enqueue(1, 4, false, () => done.push('other lane'));
		expect(lanes.depth(0)).toBe(2);
		lanes.step(5);
		// Lane 0 has spent 5 of the write's 7 units; lane 1 finished its 4.
		expect(done).toEqual(['other lane']);
		lanes.step(5);
		// 2 units finish the write and 2 more finish the read behind it, in one round.
		expect(done).toEqual(['other lane', 'write', 'read']);
		expect(lanes.depth(0)).toBe(0);
	});

	it('serves a lane’s quick line before its regular one', () => {
		const lanes = new WorkLanes(['p0']);
		const done: string[] = [];
		lanes.enqueue(0, 12, false, () => done.push('scan'));
		lanes.enqueue(0, 2, true, () => done.push('lookup'));
		lanes.step(5);
		expect(done).toEqual(['lookup']);
		lanes.step(5);
		lanes.step(5);
		expect(done).toEqual(['lookup', 'scan']);
	});

	it('records work with a packet crossing to its lane, waiting there and returning', () => {
		const traffic = new Traffic();
		let now = 100;
		const lanes = new WorkLanes(['p0', 'p1'], 'store', traffic, () => now);
		const packet = { id: 1, kind: 'read' as const };
		let finished = false;
		lanes.enqueue(1, 5, false, () => { finished = true; }, packet);
		expect(traffic.legs).toMatchObject([{ from: 'store', to: 'p1', t0: 100, t1: 100 + messageHopMs }]);
		expect(traffic.stays).toMatchObject([{ node: 'p1', arrive: 100 + messageHopMs }]);
		now = 110;
		lanes.step(5);
		expect(finished).toBe(true);
		expect(traffic.stays[0].end).toBe(110);
		expect(traffic.legs[1]).toMatchObject({ from: 'store', to: 'p1', t0: 110, reply: true });
	});
});
