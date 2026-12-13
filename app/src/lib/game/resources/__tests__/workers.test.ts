import { describe, expect, it } from 'vitest';
import { BrokerQueue, type Delivery } from '../broker';
import { WorkerSlots } from '../workers';
import { fifo } from '../../work-queue';

interface Work extends Delivery { ms: number }
let nextId = 1;
const work = (kind: string, ms: number): Work => ({ id: nextId++, kind, key: nextId, eligible: 0, attempts: 0, state: 'waiting', ms });
const queue = () => new BrokerQueue<Work>({ capacity: 99, policy: fifo, ack: 'commit', deliveries: 3 });

describe('WorkerSlots', () => {
	it('gives each free slot the next piece of work, and frees a slot when its work is due', () => {
		const jobs = queue(), slots = new WorkerSlots<Work, BrokerQueue<Work>>();
		slots.add('worker', [jobs], 2);
		const a = work('a', 1000), b = work('b', 3000), c = work('c', 1000);
		for (const job of [a, b, c]) jobs.admit(job);
		slots.dispatch(0, () => true, job => job.ms);
		expect(slots.slots.map(slot => slot.job?.kind)).toEqual(['a', 'b']);
		const done: string[] = [];
		slots.finish(999, job => done.push(job.kind));
		expect(done).toEqual([]);
		slots.finish(1000, (job, slot) => done.push(job.kind + ' on slot ' + slot.index));
		expect(done).toEqual(['a on slot 0']);
		slots.dispatch(1000, () => true, job => job.ms);
		expect(slots.slots.map(slot => slot.job?.kind)).toEqual(['c', 'b']);
	});

	it('leaves work a slot cannot do for a slot that can', () => {
		const jobs = queue(), slots = new WorkerSlots<Work, BrokerQueue<Work>>();
		slots.add('encoder', [jobs]);
		slots.add('worker', [jobs]);
		const scan = work('scan', 1000), film = work('film', 1000);
		jobs.admit(scan);
		jobs.admit(film);
		slots.dispatch(0, (slot, job) => (slot.node === 'encoder') === (job.kind === 'film'), job => job.ms);
		expect(slots.slots.map(slot => slot.job?.kind)).toEqual(['film', 'scan']);
	});

	it('keeps a reserved slot for its own queue and lends it only when it lists a second', () => {
		const films = queue(), readers = queue();
		const reserved = new WorkerSlots<Work, BrokerQueue<Work>>(), lending = new WorkerSlots<Work, BrokerQueue<Work>>();
		reserved.add('pool', [films]);
		lending.add('pool', [films, readers]);
		readers.admit(work('reader', 100));
		reserved.dispatch(0, () => true, job => job.ms);
		expect(reserved.slots[0].job).toBeUndefined();
		lending.dispatch(0, () => true, job => job.ms);
		expect(lending.slots[0].job?.kind).toBe('reader');
		expect(lending.slots[0].owner).toBe(readers);
	});

	it('finishes work that is due at one moment in slot order, not in the order it was started', () => {
		const jobs = queue(), slots = new WorkerSlots<Work, BrokerQueue<Work>>();
		slots.add('worker', [jobs], 2);
		jobs.admit(work('first', 3000));
		jobs.admit(work('long', 4000));
		slots.dispatch(0, () => true, job => job.ms);
		slots.finish(3000, () => {});
		jobs.admit(work('short', 1000));
		slots.dispatch(3000, () => true, job => job.ms);
		// Slot 0 now runs the short work and slot 1 the long work started before it; both are due at 4 s.
		const order: string[] = [];
		slots.finish(4000, job => order.push(job.kind));
		expect(order).toEqual(['short', 'long']);
	});

	it('counts the work done exactly, including the work under way', () => {
		const jobs = queue(), slots = new WorkerSlots<Work, BrokerQueue<Work>>();
		slots.add('worker', [jobs], 2);
		jobs.admit(work('a', 1000));
		jobs.admit(work('b', 4000));
		slots.dispatch(0, () => true, job => job.ms);
		expect(slots.workedBy(500)).toBe(1000);
		slots.finish(1000, () => {});
		expect(slots.workedBy(2500)).toBe(1000 + 2500);
		slots.finish(4000, () => {});
		expect(slots.workedBy(9000)).toBe(5000);
	});

	it('places pushed work on the first free slot in turn from a starting position', () => {
		const jobs = queue(), slots = new WorkerSlots<Work, BrokerQueue<Work>>();
		slots.add('worker', [jobs], 3);
		const a = work('a', 1000), b = work('b', 1000);
		expect(slots.place(slots.slots, 1, a, jobs, 0, 1000)?.index).toBe(1);
		// Position 4 wraps to slot 1, which is busy, so the work goes to the next one.
		expect(slots.place(slots.slots, 4, b, jobs, 0, 1000)?.index).toBe(2);
		expect(slots.place(slots.slots.slice(1), 0, work('c', 1000), jobs, 0, 1000)).toBeUndefined();
	});

	it('takes slots away from the end, hands back the work under way and keeps what was worked', () => {
		const jobs = queue(), slots = new WorkerSlots<Work, BrokerQueue<Work>>();
		slots.add('worker', [jobs], 3);
		const a = work('a', 4000), b = work('b', 4000);
		jobs.admit(a);
		jobs.admit(b);
		slots.dispatch(0, () => true, job => job.ms);
		const back: string[] = [];
		// The third slot is idle and the second is 1.5 s into b.
		slots.remove(2, 1500, (job, slot, owner) => {
			back.push(job.kind + ' with ' + (slot.due - 1500) + ' ms left');
			owner.fail(job, 1500);
		});
		expect(back).toEqual(['b with 2500 ms left']);
		expect(slots.slots.map(slot => slot.job?.kind)).toEqual(['a']);
		expect(b.state).toBe('waiting');
		expect(slots.workedBy(1500)).toBe(1500 + 1500);
	});

	it('takes one named slot away, wherever it stands, and hands back the work under way on it', () => {
		const jobs = queue(), slots = new WorkerSlots<Work, BrokerQueue<Work>>();
		slots.add('first', [jobs]);
		slots.add('second', [jobs]);
		slots.add('third', [jobs]);
		for (const kind of ['a', 'b', 'c']) jobs.admit(work(kind, 1000));
		slots.dispatch(0, () => true, job => job.ms);
		const [, middle] = slots.slots;
		const back: string[] = [];
		slots.release(middle, 400, (job, slot, owner) => {
			back.push(job.kind + ' from ' + slot.node);
			owner.fail(job, 400);
		});
		expect(back).toEqual(['b from second']);
		expect(slots.slots.map(slot => slot.node)).toEqual(['first', 'third']);
		// The work goes back in line and the 400 ms spent on it still count as worked.
		expect(jobs.depth).toBe(1);
		expect(slots.workedBy(400)).toBe(1200);
		slots.release(middle, 500, () => back.push('again'));
		expect(back).toHaveLength(1);
		// A free slot leaves without anything to hand back.
		slots.finish(1000, (job, _slot, owner) => owner.settle(job));
		slots.release(slots.slots[0], 1000, () => back.push('free'));
		expect(back).toHaveLength(1);
		expect(slots.slots.map(slot => slot.node)).toEqual(['third']);
	});

	it('numbers added slots on from the ones a machine has', () => {
		const jobs = queue(), slots = new WorkerSlots<Work, BrokerQueue<Work>>();
		slots.add('worker', [jobs], 2);
		slots.add('encoder', [jobs]);
		slots.add('worker', [jobs], 2);
		expect(slots.slots.map(slot => slot.node + ' ' + slot.index)).toEqual(['worker 0', 'worker 1', 'encoder 0', 'worker 2', 'worker 3']);
	});

	it('stops the work a caller names, frees those slots at once and leaves the others working', () => {
		const jobs = queue(), slots = new WorkerSlots<Work, BrokerQueue<Work>>();
		slots.add('worker', [jobs], 3);
		const a = work('primary', 1000), b = work('mirror', 1000), c = work('primary', 1000), d = work('mirror', 1000);
		for (const job of [a, b, c, d]) jobs.admit(job);
		slots.dispatch(0, () => true, job => job.ms);
		// The primary store goes away 400 ms in: its writes wait again, the write to the mirror carries on.
		slots.interrupt(400, (job, _slot, owner) => {
			if (job.kind !== 'primary') return false;
			owner.fail(job, 400);
			return true;
		});
		expect(slots.slots.map(slot => slot.job?.kind)).toEqual([undefined, 'mirror', undefined]);
		expect([a.state, b.state, c.state]).toEqual(['waiting', 'working', 'waiting']);
		expect(slots.workedBy(400)).toBe(3 * 400);
		const done: string[] = [];
		slots.finish(1000, job => done.push(job.kind));
		expect(done).toEqual(['mirror']);
		expect(slots.workedBy(1000)).toBe(400 + 1000 + 400);
	});
});
