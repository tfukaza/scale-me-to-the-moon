import { wiredMachine } from './wired-machine';
import { describe, it, expect } from 'vitest';
import { Factory, forecastFactory } from '../engine';
import { link, offers, place, publishingStarter, starter, type Board } from '../topology';
import { Records, newStorage } from '../records';
import type { Trace } from '../workload';
function firstSurge(b: Board, offer: (typeof offers)[number] = offers[0]) {
	const f = new Factory(b, offer);
	for (let i = 0; i < 65; i++) f.tick();
	return f;
}
describe('publishing contracts', () => {
	it('rejects fast blog replies from an unrelated cache origin', () => {
		const board = publishingStarter(true);
		const db = board.nodes.find(node => node.kind === 'primary')!;
		const cache = board.nodes.find(node => node.kind === 'cache')!;
		const unrelated = place(board, 'primary', 850, 310)!;
		board.links = board.links.filter(([from, to]) => from !== cache.id || to !== db.id);
		expect(link(board, cache, unrelated)).toBe(true);
		cache.writerId = unrelated.id;
		const forecast = forecastFactory(board, offers[0], 7143);
		expect(forecast.result.deadlineScore).toBe(100);
		expect(forecast.result).toMatchObject({ passed: false, score: 0, metrics: { authors: 2, wrongDataset: 3111 } });
		expect(forecast.staleRead).toMatchObject({ dataset: unrelated.id, expectedDataset: db.id });
	});

	it('isolates the cache and capacity lessons using the New Grad starter boards', () => {
		const blog = publishingStarter(false);
		const catalog = publishingStarter(true);
		const baseline = forecastFactory(blog, offers[0], 7143);
		expect(baseline.result.goals?.read).toBe(false);
		expect(baseline.database?.waiting).toBeGreaterThan(0);
		wiredMachine(blog, 'cache', 550, 50);
		expect(forecastFactory(blog, offers[0], 7143).result).toMatchObject({ passed: true, score: 100 });

		const wideReads = forecastFactory(catalog, offers[1], 7143);
		expect(wideReads.result.goals?.read).toBe(false);
		catalog.nodes.find(node => node.kind === 'primary')!.level = 2;
		const upgraded = forecastFactory(catalog, offers[1], 7143);
		expect(upgraded.result).toMatchObject({ passed: true, score: 100 });
		expect(upgraded.cost).toBe(45);
		expect(blog.nodes.find(node => node.kind === 'primary')?.level).toBe(1);
	});
	it('forecasts the same surge and only rewards a cache once it is wired', () => {
		const board = starter('connected');
		const offer = offers[0];
		const baseline = forecastFactory(board, offer, 7143);
		expect(baseline.result.passed).toBe(false);
		expect(baseline.database?.waiting).toBeGreaterThan(0);
		expect(baseline.slowest?.steps.some((step) => step.name === 'Primary database' && step.wait > 0)).toBe(true);

		place(board, 'cache', 700, 100);
		expect(forecastFactory(board, offer, 7143).result.score).toBe(baseline.result.score);

		const wired = starter('connected');
		wiredMachine(wired, 'cache', 700, 100);
		const replay = forecastFactory(wired, offer, 7143);
		expect(replay.result.passed).toBe(true);
		expect(replay.result.score).toBe(100);
		expect(replay.cost - baseline.cost).toBe(5);
		expect(replay.cacheHit?.steps.at(-1)?.name).toBe('Cache 01');
		expect(replay.author?.steps.at(-1)?.name).toBe('Primary database');
		expect(forecastFactory(wired, offer, 7143)).toEqual(replay);
	});
	it('can be fulfilled by distinct designs', () => {
		const base = firstSurge(starter('connected'));
		expect(base.surges.last?.passed).toBe(false);
		const cache = starter('connected');
		wiredMachine(cache, 'cache', 700, 100);
		expect(firstSurge(cache).surges.last?.passed).toBe(true);
		const bigger = starter('connected');
		bigger.nodes[4].level = 2;
		expect(firstSurge(bigger).surges.last?.passed).toBe(true);
		const replica = starter('connected');
		wiredMachine(replica, 'replica', 800, 80);
		expect(firstSurge(replica).surges.last?.passed).toBe(true);
		expect(firstSurge(cache, offers[1]).surges.last?.passed).toBe(false);
	});
	it('exposes stale author reads and keeps retries deterministic', () => {
		const b = starter('connected');
		wiredMachine(b, 'replica', 700, 50)!.level = 2;
		b.replicaShare = 100;
		b.authorPrimary = false;
		const a = firstSurge(b);
		expect(a.stale).toBeGreaterThan(0);
		expect(a.surges.last).toEqual(firstSurge(b).surges.last);
	});
	it('counts broken routes as missed deadlines', () => {
		const b = starter('connected');
		b.links = [];
		const f = firstSurge(b);
		expect(f.surges.last).toBeNull();
		expect(f.failed).toBe(f.arrivals);
	});
	it('leaves a response-time gap when requests fail fast', () => {
		const b = starter('connected');
		const f = new Factory(b, offers[0]);
		f.tick();
		expect(f.p95).toBeGreaterThan(0);
		b.links.length = 0;
		f.tick();
		expect(f.served).toBe(0);
		expect(f.p95).toBeNull();
		expect(f.history.at(-1)?.latency).toBeNull();
		expect(f.monitorSnapshot().metrics.find(m => m.id === 'latency')?.value).toBe('—');
	});
});
it('lets a reader inspect a stale cached headline after publishing an edit', () => {
	const board = starter('connected');
	wiredMachine(board, 'cache', 300, 100);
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
	expect(f.lastCustomer).toMatchObject({ stale: true, expected: 2, version: 1 });
});

it('compares a public reply with the acknowledged version at admission, including after a lost write acknowledgement', () => {
	const records = new Records(newStorage());
	const sample = (kind: Trace['kind'], version: number, ok = true): Trace => ({
		id: version, kind, key: 0, start: 0, steps: [], ok, version, dataset: 'db1', expected: 1, ms: 40,
	});
	const alreadyStarted = sample('read', 1);
	records.trackRead(alreadyStarted);
	records.observeReply({ ...sample('edit', 2), committed: true });
	const afterAcknowledgement = sample('read', 1);
	records.trackRead(afterAcknowledgement);
	records.observeReply({ ...sample('edit', 3, false), committed: true });
	const afterLostReply = sample('read', 2);
	records.trackRead(afterLostReply);
	for (const read of [alreadyStarted, afterAcknowledgement, afterLostReply]) records.observeReply(read);
	expect(alreadyStarted).toMatchObject({ stale: false, expected: 1 });
	expect(afterAcknowledgement).toMatchObject({ stale: true, expected: 2 });
	expect(afterLostReply).toMatchObject({ stale: false, expected: 2 });
});
