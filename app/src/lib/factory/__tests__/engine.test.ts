import { describe, it, expect } from 'vitest';
import { Factory } from '../engine';
import { offers, starter, place, type Board } from '../topology';
function trial(b: Board, offer: (typeof offers)[number] = offers[0]) {
	const f = new Factory(b, offer, true);
	while (f.active) f.tick();
	return f;
}
describe('publishing contracts', () => {
	it('can be fulfilled by distinct designs', () => {
		const base = trial(starter());
		expect(base.result().passed).toBe(false);
		const cache = starter();
		place(cache, 'cache', 700, 100);
		expect(trial(cache).result().passed).toBe(true);
		const bigger = starter();
		bigger.nodes[4].level = 2;
		expect(trial(bigger).result().passed).toBe(true);
		const replica = starter();
		place(replica, 'replica', 800, 80);
		expect(trial(replica).result().passed).toBe(true);
		expect(trial(cache, offers[1]).result().passed).toBe(false);
	});
	it('exposes stale author reads and keeps retries deterministic', () => {
		const b = starter();
		place(b, 'replica', 700, 50)!.level = 2;
		b.replicaShare = 100;
		b.authorPrimary = false;
		const a = trial(b);
		expect(a.stale).toBeGreaterThan(0);
		expect(a.result()).toEqual(trial(b).result());
	});
	it('counts broken routes as missed deadlines', () => {
		const b = starter();
		b.links = [];
		const f = trial(b);
		expect(f.result().score).toBe(0);
		expect(f.failed).toBe(f.arrivals);
	});
});
it('lets a reader inspect a stale cached headline after publishing an edit', () => {
	const board = starter();
	place(board, 'cache', 300, 100);
	const f = new Factory(board, offers[0]);
	f.customer('read');
	f.tick();
	const first = f.lastCustomer?.headline;
	f.customer('edit', 'A new edition');
	f.tick();
	expect(f.lastCustomer?.headline).toBe('A new edition');
	f.customer('read');
	f.tick();
	expect(f.lastCustomer?.headline).toBe(first);
});
