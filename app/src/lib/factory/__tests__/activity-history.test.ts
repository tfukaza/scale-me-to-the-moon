import { describe, expect, it } from 'vitest';
import { ActivityTrial, HistoryStore } from '../activity-history';
import { advanceSeconds } from '../clock';

describe('retained activity log', () => {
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

it('plays one round a second and stops after its minute', () => {
	const sim = new ActivityTrial({ pipeline: 'log', read: 'ONE', write: 'QUORUM', workers: 4 });
	sim.tick();
	// Four events a second at the start: produced into the log, saved and counted in the same round.
	expect(sim.time).toBe(1);
	expect(sim.last).toEqual({ produced: 4, saved: 4, counted: 4 });
	advanceSeconds(sim, 100);
	expect(sim.done).toBe(true);
	expect(sim.time).toBe(60);
	// 8 s at 4, 14 s at 12, 20 s at 4, then the stream stops at 42 s.
	expect(sim.offered).toBe(8 * 4 + 14 * 12 + 20 * 4);
});

describe('the activity history\'s packets', () => {
	/** Counts what one tick writes into the record: crossings per cable and messages taken per machine. */
	function watched(trial: ActivityTrial) {
		const traffic = trial.traffic, leg = traffic.leg.bind(traffic), stay = traffic.stay.bind(traffic);
		let sent = new Map<string, number>(), taken = new Map<string, number>();
		traffic.leg = (packet, from, to, t0, t1, reply = false) => {
			if (!reply) sent.set(from + '>' + to, (sent.get(from + '>' + to) ?? 0) + 1);
			return leg(packet, from, to, t0, t1, reply);
		};
		traffic.stay = (packet, node, arrive, start, end, options) => {
			if (!options?.rejected && packet.kind !== 'edit') taken.set(node, (taken.get(node) ?? 0) + 1);
			return stay(packet, node, arrive, start, end, options);
		};
		return () => {
			sent = new Map();
			taken = new Map();
			trial.tick();
			return { sent, taken };
		};
	}

	it('records every event, delivery and copy the model counts, second by second', () => {
		for (const policy of [
			{ pipeline: 'log', read: 'ONE', write: 'QUORUM', workers: 2 },
			{ pipeline: 'log', read: 'ONE', write: 'ONE', workers: 1, consumers: 1 },
			{ pipeline: 'direct', read: 'QUORUM', write: 'QUORUM', workers: 2 },
		] as const) {
			const trial = new ActivityTrial({ ...policy }), tick = watched(trial);
			const log = policy.pipeline === 'log';
			while (!trial.done) {
				const second = trial.time, before = trial.offered;
				if (second === 12) trial.store.isolate(second);
				if (second === 30) trial.rebuild(true);
				const { sent, taken } = tick();
				expect(sent.get('clients>api') ?? 0, 'offered at ' + second).toBe(trial.offered - before);
				expect(sent.get(log ? 'api>kafka' : 'api>history') ?? 0).toBe(trial.offered - before);
				expect(taken.get('history') ?? 0, 'saved at ' + second).toBe(log ? trial.last.saved : 0);
				expect(taken.get('analytics') ?? 0, 'counted at ' + second).toBe(trial.last.counted);
				for (const [i, replica] of trial.store.snapshot(trial.time, trial.user).entries())
					expect(taken.get('cassandra-' + (i + 1)) ?? 0, 'replica ' + (i + 1) + ' at ' + second).toBe(replica.applied);
			}
			expect(trial.offered).toBeGreaterThan(200);
		}
	});

	it('spreads a second\'s events over the second and delivers each after it reached the log', () => {
		const trial = new ActivityTrial({ pipeline: 'log', read: 'ONE', write: 'QUORUM', workers: 4 });
		trial.tick();
		const { legs, stays } = trial.traffic;
		expect(legs.filter(leg => leg.cable === 'clients>api' && !leg.reply).map(leg => leg.t0)).toEqual([0, 250, 500, 750]);
		expect(legs.filter(leg => leg.cable === 'clients>api' && leg.reply)).toHaveLength(4);
		for (const delivery of legs.filter(leg => leg.cable === 'kafka>history')) {
			const logged = stays.find(stay => stay.node === 'kafka' && stay.id === delivery.key)!;
			expect(delivery.kind).toBe('job');
			expect(delivery.t0).toBeGreaterThanOrEqual(logged.end);
			// Its copies leave the writer after the delivery has arrived.
			for (const copy of legs.filter(leg => leg.from === 'history' && leg.key === delivery.key)) expect(copy.t0).toBeGreaterThan(delivery.t1);
		}
		expect(legs.every(leg => leg.t0 < 1100)).toBe(true);
	});

	it('loses a visitor\'s write at the writer when too few replicas answer', () => {
		const trial = new ActivityTrial({ pipeline: 'direct', read: 'ONE', write: 'QUORUM', workers: 2 });
		trial.store.isolate(0);
		trial.tick();
		expect(trial.accepted).toBe(0);
		const refused = trial.traffic.stays.filter(stay => stay.node === 'history');
		expect(refused).toHaveLength(4);
		expect(refused.every(stay => stay.lost)).toBe(true);
		expect(trial.traffic.legs.some(leg => leg.reply || leg.from === 'history')).toBe(false);
	});
});

