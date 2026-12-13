import { describe, expect, it } from 'vitest';
import { BrokerQueue, type BrokerRules, type Delivery } from '../broker';
import { fifo } from '../../work-queue';

const rules = (over: Partial<BrokerRules> = {}): BrokerRules => ({ capacity: 16, policy: fifo, ack: 'commit', deliveries: 3, ...over });
let nextId = 1;
const job = (kind = 'job', key: string | number = nextId, eligible = 0): Delivery =>
	({ id: nextId++, kind, key, eligible, attempts: 0, state: 'waiting' });

describe('BrokerQueue', () => {
	it('accepts work until its places are taken, and frees a place when a worker takes one', () => {
		const queue = new BrokerQueue(rules({ capacity: 2 }));
		expect(queue.admit(job())).toBe(true);
		expect(queue.admit(job())).toBe(true);
		expect(queue.admit(job())).toBe(false);
		expect(queue.depth).toBe(2);
		queue.take(0);
		expect(queue.depth).toBe(1);
		expect(queue.admit(job())).toBe(true);
	});

	it('hands work out in arrival order, and only once it is due', () => {
		const queue = new BrokerQueue(rules());
		const late = job('job', 'a', 500), early = job('job', 'b');
		queue.admit(late);
		queue.admit(early);
		expect(queue.take(0)).toBe(early);
		expect(queue.take(0)).toBeUndefined();
		expect(queue.take(500)).toBe(late);
		expect(late).toMatchObject({ attempts: 1, state: 'working' });
	});

	it('hands out only work the asking worker accepts', () => {
		const queue = new BrokerQueue(rules());
		const film = job('film'), scan = job('scan');
		queue.admit(film);
		queue.admit(scan);
		expect(queue.take(0, work => work.kind === 'scan')).toBe(scan);
		expect(queue.take(0, work => work.kind === 'scan')).toBeUndefined();
	});

	it('prefers one class under strict priority', () => {
		const queue = new BrokerQueue(rules({ policy: { ...fifo, discipline: 'strict', preferred: 'urgent' } }));
		const routine = job('routine'), urgent = job('urgent');
		queue.admit(routine);
		queue.admit(urgent);
		expect(queue.take(0)).toBe(urgent);
		expect(queue.take(0)).toBe(routine);
	});

	it('takes two of the preferred class for each one of the rest under a 2:1 weighting', () => {
		const queue = new BrokerQueue(rules({ policy: { ...fifo, discipline: 'weighted', preferred: 'urgent' } }));
		for (let i = 0; i < 4; i++) queue.admit(job('routine'));
		for (let i = 0; i < 4; i++) queue.admit(job('urgent'));
		const order = Array.from({ length: 6 }, () => queue.take(0)!.kind);
		expect(order).toEqual(['urgent', 'urgent', 'routine', 'urgent', 'urgent', 'routine']);
	});

	it('keeps work for one key in order when it orders by key', () => {
		const queue = new BrokerQueue(rules({ policy: { ...fifo, ordering: 'keyed' } }));
		const reserve = job('reserve', 'order-1'), ship = job('ship', 'order-1'), other = job('reserve', 'order-2');
		queue.admit(reserve);
		queue.admit(ship);
		queue.admit(other);
		expect(queue.take(0)).toBe(reserve);
		// The shipment waits for its own order's reservation; another order's work does not.
		expect(queue.take(0)).toBe(other);
		expect(queue.take(0)).toBeUndefined();
		queue.settle(reserve);
		expect(queue.take(0)).toBe(ship);
	});

	it('runs one piece of work at a time when it is serial', () => {
		const queue = new BrokerQueue(rules({ policy: { ...fifo, ordering: 'serial' } }));
		const first = job(), second = job();
		queue.admit(first);
		queue.admit(second);
		expect(queue.take(0)).toBe(first);
		expect(queue.take(0)).toBeUndefined();
		queue.settle(first);
		expect(queue.take(0)).toBe(second);
	});

	it('loses a failed delivery it let go of at handoff', () => {
		const queue = new BrokerQueue(rules({ ack: 'handoff' }));
		const work = job();
		queue.admit(work);
		queue.take(0);
		expect(queue.fail(work, 2000)).toBe('lost');
		expect(queue.take(5000)).toBeUndefined();
	});

	it('hands a failed delivery out again after its delay, until it is out of attempts', () => {
		const queue = new BrokerQueue(rules({ deliveries: 2 }));
		const work = job();
		queue.admit(work);
		queue.take(0);
		expect(queue.fail(work, 2000)).toBe('retry');
		// It waits in the queue again, holding a place.
		expect(queue.depth).toBe(1);
		expect(queue.take(1999)).toBeUndefined();
		expect(queue.take(2000)).toBe(work);
		expect(queue.fail(work, 4000)).toBe('dead');
		expect(work).toMatchObject({ attempts: 2, state: 'dead' });
		expect(queue.depth).toBe(0);
	});

	it('holds only the deliveries that have not ended', () => {
		const queue = new BrokerQueue(rules({ deliveries: 1 }));
		const kept = job(), confirmed = job(), dead = job();
		for (const work of [kept, confirmed, dead]) queue.admit(work);
		queue.take(0);
		queue.take(0);
		queue.take(0);
		queue.settle(confirmed);
		queue.fail(dead, 1000);
		expect(queue.jobs).toEqual([kept]);
	});

	it('pushes due work to the consumers it is told of, oldest first, and keeps what none can take', () => {
		const queue = new BrokerQueue(rules());
		const first = job(), second = job(), third = job('job', 'later', 900);
		for (const work of [first, second, third]) queue.admit(work);
		const free = ['consumer-1'];
		const delivered: string[] = [];
		queue.push(0, () => free.pop(), (work, consumer) => delivered.push(work.id + ' to ' + consumer + ' attempt ' + work.attempts));
		expect(delivered).toEqual([first.id + ' to consumer-1 attempt 1']);
		expect(second.state).toBe('waiting');
		expect(third.state).toBe('waiting');
	});

	it('follows new rules from the next handout when they are replaced while it runs', () => {
		const queue = new BrokerQueue(rules());
		const preview = job('Preview'), first = job('HD'), second = job('HD');
		for (const waiting of [first, preview, second]) queue.admit(waiting);
		expect(queue.take(0)).toBe(first);
		queue.rules = { ...queue.rules, policy: { ...fifo, discipline: 'strict', preferred: 'Preview' } };
		expect(queue.take(0)).toBe(preview);
		expect(queue.take(0)).toBe(second);
	});

	it('withdraws a delivery nobody waits for any more and keeps the rest in order', () => {
		const queue = new BrokerQueue(rules());
		const first = job(), gone = job(), last = job();
		for (const waiting of [first, gone, last]) queue.admit(waiting);
		queue.drop(gone);
		expect(gone.state).toBe('lost');
		expect(queue.depth).toBe(2);
		expect(queue.take(0)).toBe(first);
		expect(queue.take(0)).toBe(last);
	});
});
