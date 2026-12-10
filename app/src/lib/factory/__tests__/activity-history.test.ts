import { describe, expect, it } from 'vitest';
import { ActivityLog, ActivityTrial, HistoryStore } from '../activity-history';
import { advanceSeconds } from '../clock';

describe('retained activity log', () => {
	it('tracks independent offsets, retains consumed events for replay, and reports expired offsets', () => {
		const log = new ActivityLog();
		for (let id = 1; id <= 8; id++) log.append({ id, user: id % 2, at: 0 });
		expect(log.consume('analytics', 8, () => true)).toBe(8);
		expect(log.snapshot().groups.map(group => group.lag)).toEqual([8, 0]);
		expect(log.snapshot().retained).toBe(8);
		log.consume('history', 4, () => true);
		log.replay('history');
		expect(log.snapshot().groups.map(group => group.lag)).toEqual([8, 0]);
		log.expire(20);
		expect(log.consume('history', 8, () => true)).toBe(0);
		expect(log.snapshot().groups[0]).toMatchObject({ skipped: 4, lag: 0 });
	});

	it('keeps acceptance and analytics moving while history waits, then deduplicates retained replay', () => {
		const trial = new ActivityTrial({ pipeline: 'log', read: 'ONE', write: 'QUORUM', workers: 4 });
		trial.pausedHistory = true;
		advanceSeconds(trial, 4);
		expect(trial.accepted).toBe(16);
		expect(trial.analytics.size).toBe(16);
		expect(trial.history.size).toBe(0);
		trial.pausedHistory = false;
		advanceSeconds(trial, 3);
		expect(trial.history.size).toBe(trial.accepted);
		trial.log.replay('history');
		advanceSeconds(trial, 8);
		expect(trial.replayed).toBeGreaterThan(0);
		expect(trial.history.size).toBe(trial.accepted);
	});
});

describe('replicated user history', () => {
	it('counts new writes on the replicas that applied them, including delayed copies', () => {
		const store = new HistoryStore();
		const writes = (now: number) => store.snapshot(now, 1).map(replica => replica.applied);
		store.write({ id: 1, user: 1, at: 0 }, 'ONE', 0);
		expect(writes(0)).toEqual([1, 0, 0]);
		store.tick(2);
		expect(writes(2)).toEqual([0, 0, 0]);
		store.tick(3);
		expect(writes(3)).toEqual([0, 1, 1]);
	});

	it('demonstrates a stale ONE read, quorum intersection, and partition availability', () => {
		const history = new HistoryStore();
		expect(history.write({ id: 1, user: 1, at: 0 }, 'ONE', 0)).toBe(true);
		expect(history.read(1, 'ONE', 1)).toMatchObject({ recent: [], stale: true });
		expect(history.read(1, 'QUORUM', 1)?.recent[0].id).toBe(1);
		history.isolate(1);
		expect(history.read(1, 'QUORUM', 2)).toBeNull();
		expect(history.read(1, 'ONE', 2)?.replicas).toEqual([1]);
		expect(history.write({ id: 2, user: 1, at: 2 }, 'QUORUM', 2)).toBe(false);
		expect(history.write({ id: 3, user: 1, at: 2 }, 'ONE', 2)).toBe(true);
		history.tick(11);
		expect(history.read(1, 'ONE', 11)?.stale).toBe(true);
		history.tick(13);
		expect(history.read(1, 'ONE', 13)?.recent.map(event => event.id)).toEqual([3, 1]);
		expect(history.read(2, 'ONE', 13)?.recent).toEqual([]);
	});
});

it('detects an incomplete recent page whose head is current', () => {
	const history = new HistoryStore();
	history.isolate(0);
	for (let id = 1; id <= 8; id++) history.write({ id, user: 1, at: 1 }, 'ONE', 1);
	history.write({ id: 9, user: 1, at: 10 }, 'QUORUM', 10);
	expect(history.read(1, 'ONE', 12)).toMatchObject({
		recent: [{ id: 9 }],
		stale: false,
		complete: false,
		missing: [8, 7, 6, 5, 4, 3, 2],
	});
});

it('rebuilds an empty history from the retention floor without disturbing analytics', () => {
	const sim = new ActivityTrial({ pipeline: 'log', read: 'ONE', write: 'QUORUM', workers: 4, consumers: 4 });
	advanceSeconds(sim, 12);
	const retained = sim.log.retainedIds();
	expect(sim.activeConsumers).toBe(2);
	sim.rebuild(true);
	expect(sim.history.size).toBe(0);
	expect(sim.analytics.size).toBe(retained.length);
	advanceSeconds(sim, 15);
	expect(sim.rebuilt).toBe(retained.length);
	expect(sim.log.snapshot().groups[0].skipped).toBe(0);
});
