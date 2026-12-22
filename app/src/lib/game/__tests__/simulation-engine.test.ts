import { waitingAt } from '../traffic';
import { fill } from '../resources/cache';
import type { RouteRules } from '../resources/route-rules';
import { describe, expect, it } from 'vitest';
import { AIWorkload } from '../../campaign/ai-workload';
import { lineAt, lineTotals, nextReady, runLine, type LineHost } from '../infrastructure/service-line';
import { host, workload, type Demand } from '../infrastructure/plan';
import { InfrastructureRun } from '../infrastructure/runtime';
import { copyAt, findRead, findTrip, lineTrip, saveTrip } from '../infrastructure/line-trip';
import { Engine } from '../engine/engine';
import { LiveWorld, type JournalEntry, type LiveSetup } from '../live/world';
import { Schedule } from '../live/timeline';
import { Streak } from '../live/streak';
import { LiveFloor, type FloorJournalEntry, type LiveFloorSetup } from '../live/live-floor';
import { hourly, starter } from '../service/topology';
import { Floor } from '../placeables/floor';
import { Platform } from '../placeables/entities';
import { buildings } from '../placeables/catalog';
import type { FloorRecord, PartConfig } from '../placeables/defs';
import { holds, valueColumns, type Statement } from '../resources/statement';
import { tileOwners, type Grid } from '../resources/module-grid';
import { Reservations } from '../resources/reservations';
import { ClientAgent, clientsAt } from '../resources/client';
import { building, endpointRouter, servingLayout } from '../placeables/layouts';
import { portOf } from '../placeables/ports';
import type { ModuleType } from '../placeables/catalog';

it('samples directed link loss independently and resumes its next draw from a checkpoint', () => {
	const profile = [{ from: 'a', to: 'b', probability: 0.5 }, { from: 'b', to: 'a', probability: 1 }];
	const create = (seed: number) => new Engine({ open() {}, close() {}, handle() {} }, seed, { linkLoss: profile });
	const engine = create(7143);
	engine.linkLoss.drops('a', 'b');
	const resumed = create(7143);
	resumed.restore(structuredClone(engine.checkpoint()), new Map());
	const draws = (run: ReturnType<typeof create>) => Array.from({ length: 20 }, () => run.linkLoss.drops('a', 'b'));
	for (let i = 0; i < 20; i++) {
		expect(resumed.linkLoss.drops('b', 'a')).toBe(true);
		expect(resumed.linkLoss.drops('a', 'elsewhere')).toBe(false);
	}
	const mixed = draws(engine);
	expect(new Set(mixed).size).toBe(2);
	expect(draws(resumed)).toEqual(mixed);
	expect(draws(create(17))).not.toEqual(mixed);
});

it('drops an infrastructure read before admission on the same logical link after moving its host', () => {
	const demand: Demand = { duration: 2, requests: [{ at: 1, until: 2, rate: 1, deadline: 100, service: 'api' }],
		linkLoss: [{ from: 'fiber-West', to: 'desk', probability: 1 }] };
	const hosts = (x: number): LineHost[] => [{ id: 'desk', x, y: 0, role: 'api', zone: 'A', lease: 'warm' }];
	const near = runLine(hosts(1), demand, 7143), far = runLine(hosts(12), demand, 7143);
	expect(lineTrip(far, 1)).toEqual(lineTrip(near, 1));
	expect(near.legs.filter(leg => leg.lost)).toHaveLength(1);
	expect(lineTotals(far, 2000)).toEqual(lineTotals(near, 2000));
});

describe('Simulation clock', () => {
	it('ends exhausted work exactly once even when the same Pod takes the next job', () => {
		const worker = workload('press', 'west', 'ffmpeg');
		const run = new InfrastructureRun({
			regions: [{ id: 'west', weight: 100, managed: 0, control: { x: 3, y: 3 } }],
			hosts: [host('rack', 'west', { x: 6, y: 3, width: 1, height: 1 })],
			workloads: [worker], links: [], routing: 'weighted', ttl: 1,
		}, {
			duration: 18,
			jobs: [{ at: 1, count: 2, service: worker.service, workMs: 2400 }],
			faults: [2, 4, 6, 8, 10].map(at => ({ at, until: at + 1, kind: 'crash', target: worker.id })),
		});
		const admitted: number[] = [];
		const outcomes: [string, number, number][] = [];
		run.onJob = (event, id, at) => {
			if (event === 'queued') admitted.push(id);
			if (event === 'discarded' || event === 'done') outcomes.push([event, id, at]);
		};
		run.advanceTo(10001);
		expect(run.waiting).toBe(1);
		run.advanceTo(18000);
		expect(run.snapshot()).toMatchObject({ completed: 1, retries: 4 });
		expect(outcomes).toEqual([['discarded', admitted[0], 10000], ['done', admitted[1], 13404]]);
	});

	it('keeps local transit fixed when endpoints move and charges each real service crossing', () => {
		const pair: LineHost[] = [
			{ id: 'intake', x: 1, y: 1, role: 'api', zone: 'A', lease: 'warm' },
			{ id: 'worker', x: 2, y: 1, role: 'render', zone: 'A', lease: 'warm' },
		];
		const demand = { duration: 4, requests: [{ at: 2, until: 3, rate: 2, service: 'api', deadline: 160 }] };
		const near = runLine(pair, demand, 7);
		const far = runLine([pair[0], { ...pair[1], x: 13, y: 9 }], demand, 7);
		expect(far.legs).toEqual(near.legs);
		expect(far.frames).toEqual(near.frames);
		expect(far.served).toEqual(near.served);
		expect(far.legs).toHaveLength(8);
		expect(far.legs.map(leg => leg.end - leg.start)).toEqual(Array(8).fill(4));
		expect(far.served[0] - far.sent[0]).toBeGreaterThan(4 * 4);
	});

	it('can serve a stale rendering after the stored edition changes, but cannot invent a missing edition', () => {
		const hosts: LineHost[] = [
			{ id: 'desk', x: 1, y: 0, role: 'api', zone: 'A', lease: 'warm' },
			{ id: 'printer', x: 2, y: 0, role: 'render', zone: 'B', lease: 'warm' },
			{ id: 'shelf', x: 3, y: 0, role: 'db', zone: 'A', lease: 'warm' },
		];
		const query = (at: number, via: string, version: number) => ({
			at, until: at + 1, rate: 1, service: 'api', key: 'Almanac', via, version, deadline: 200,
		});
		const records = [1.2, 3.2].map((at, i) => ({
			at, via: 'api', service: 'db', action: 'write' as const, key: 'Almanac', version: i + 1,
		}));
		const demand = { duration: 6, records, requests: [query(2, 'render', 1), query(4, 'render', 2), query(4, 'db', 2)] };
		const totals = (maxAgeMs: number, saves = records) => runLine(hosts, { ...demand, records: saves }, 32, {
			api: { first: 'db' }, render: { first: 'db', maxAgeMs },
		}).frames.at(-1);
		expect(totals(5000)).toMatchObject({ writes: 2, hits: 1, stale: 1, served: 2 });
		expect(totals(500)).toMatchObject({ writes: 2, hits: 0, stale: 0, served: 3 });
		expect(totals(500, [])).toMatchObject({ writes: 0, served: 0, missed: 3 });
	});

	it('fills only the Pod that requested the row and loses its copy on replacement', () => {
		const hosts: LineHost[] = (['api', 'render', 'db'] as const).map((role, x) =>
			({ role, id: role + '-host', x, y: 0, lease: 'warm', zone: 'A' }));
		const requests = ['render', 'db', 'db', 'db'].map((via, i) => {
			const at = [2, 3, 4, 6][i];
			return { at, until: at + 1, rate: 1, deadline: 200, key: 'Harbor', service: 'api', via, version: 7 };
		});
		const line = runLine(hosts, {
			duration: 7, requests, faults: [{ at: 5, until: 6, kind: 'delete', target: 'api' }],
			records: [{ at: 1.2, via: 'api', service: 'db', action: 'write', key: 'Harbor', version: 7 }],
		}, 71, { api: { first: 'db', maxAgeMs: 5000 }, render: { first: 'db', maxAgeMs: 0 } });
		const [preview, open, hit, fresh] = requests.map((_, i) => lineTrip(line, i + 1)!);
		expect(preview.lookup).toMatchObject({ role: 'render', source: 'db' });
		expect(open.lookup).toMatchObject({ role: 'api', source: 'db' });
		const filledAt = open.stages.find(s => s.role === 'db' && s.leg?.reply)!.end;
		expect(hit.lookup).toMatchObject({ source: 'memory', pod: open.lookup!.pod, host: 'api-host',
			version: 7, filledAt, expiresAt: filledAt + 5000 });
		expect(fresh.lookup).toMatchObject({ source: 'db', host: 'api-host' });
		expect(fresh.lookup!.pod).not.toBe(hit.lookup!.pod);
		expect(line.frames.at(-1)).toMatchObject({ served: 4, hits: 1, reads: 3, writes: 1 });
	});

	it('seeks only returned copies in the current Pod lifetime, even after rewinding past a restart', () => {
		const hosts: LineHost[] = (['api', 'db'] as const).map((role, x) =>
			({ role, id: role, x, y: 0, lease: 'warm', zone: 'A' }));
		const line = runLine(hosts, {
			duration: 8, faults: [{ at: 5, until: 6, kind: 'crash', target: 'api' }],
			records: [{ at: 1.2, via: 'api', service: 'db', action: 'write', key: 'Gale', version: 3 }],
			requests: [2, 3, 6].map(at => ({ at, until: at + 1, rate: 1, key: 'Gale',
				service: 'api', via: 'db', version: 3, deadline: 200 })),
		}, 9, { api: { first: 'db', maxAgeMs: 1500 }, render: { first: 'db' } });
		const hit = findRead(line, 'api', 0, 'hit')!.lookup!;
		const at = hit.filledAt!;
		expect(lineAt(line, 0, at - 0.01)).toMatchObject({ memory: 'cold', fetching: 1 });
		expect(lineAt(line, 0, at)).toMatchObject({ memory: 'warm', fetching: 0, copy: { key: 'Gale', version: 3 } });
		expect(lineAt(line, 0, hit.expiresAt!)).toMatchObject({ memory: 'expired', copy: undefined });
		expect(lineAt(line, 0, 5000)).toMatchObject({ pod: hit.pod, memory: 'cold' });
		expect(nextReady(line, 0, 5000)).toBe(6000);
		expect(findTrip(line, 6000, { host: 'api' })).toBeUndefined();
		expect(findTrip(line, 6000, { host: 'api', forward: true })?.ordinal).toBe(3);
		expect(findRead(line, 'api', 5000, 'hit')).toBeUndefined();
		expect(findRead(line, 'api', 5000, 'first')?.ordinal).toBe(3);
		expect(findRead(line, 'api', at, 'first')?.ordinal).toBe(1);
	});

	it('shares one in-flight read while each visitor keeps their own deadline, expected revision and reply', () => {
		const hosts: LineHost[] = (['api', 'db'] as const).map((role, x) =>
			({ role, id: role, x, y: 0, lease: 'warm', zone: 'A' }));
		const read = { at: 2, until: 3, rate: 1, key: 'Atlas', service: 'api', via: 'db', version: 1, deadline: 160 };
		const line = runLine(hosts, {
			duration: 4, records: [{ at: 1.2, via: 'api', service: 'db', action: 'write', key: 'Atlas', version: 1 }],
			requests: [read, { ...read, deadline: 36 }, { ...read, version: 2 }, read],
		}, 9, { api: { first: 'db', coalesce: true }, render: { first: 'db' } });
		expect(line.frames.at(-1)).toMatchObject({ shared: 3, hits: 0, reads: 1, lookups: 1, served: 2, missed: 2, stale: 1 });
		const early = findRead(line, 'api', 2000, 'shared')!;
		expect(early.lookup).toMatchObject({ source: 'shared', leader: 1 });
		expect(early.stages.find(s => s.kind === 'wait')?.end).toBe(early.due);
		const stale = lineTrip(line, 3)!;
		expect(stale.stages.at(-1)?.kind).toBe('incorrect');
		expect(stale.lookup?.leader).toBe(1);
		const last = lineTrip(line, 4)!;
		const end = last.stages.find(s => s.kind === 'wait')!.end;
		expect(lineAt(line, 0, end - 0.01)).toMatchObject({ fetching: 1, fetchSource: 'db', waiting: 2 });
		expect(lineAt(line, 0, end)).toMatchObject({ fetching: 0, waiting: 0 });
		expect(last.stages.filter(s => s.leg)).toHaveLength(2);
	});

	it('takes a reader turn only for a dispatched lookup and starts a fresh sequence on Pod restart', () => {
		const hosts: LineHost[] = (['api', 'db', 'replica'] as const).map((role, x) =>
			({ role, id: role, x, y: 0, lease: 'warm', zone: 'A' }));
		const line = runLine(hosts, {
			duration: 9, faults: [{ at: 7, until: 8, kind: 'crash', target: 'api' }],
			records: [{ at: 1.2, via: 'api', service: 'db', action: 'write', key: 'Atlas', version: 1 }],
			requests: [2, 2, 4, 5, 6, 8].map(at => ({ at, until: at + 1, rate: 1, key: 'Atlas',
				service: 'api', via: 'db', version: 1, deadline: 160 })),
		}, 9, {
			api: { first: 'db', fallback: 'replica', balance: true, coalesce: true, maxAgeMs: 1500 },
			render: { first: 'db' },
		});
		expect([1, 2, 3, 4, 5, 6].map(n => lineTrip(line, n)?.lookup?.source))
			.toEqual(['db', 'shared', 'replica', 'memory', 'db', 'db']);
		expect(lineAt(line, 1, 9000).tableReads).toBe(3);
		expect(lineAt(line, 2, 9000).tableReads).toBe(1);
	});

	it('keeps asynchronous copies tied to their own receipts even for simultaneous identical writes', () => {
		const hosts: LineHost[] = [
			{ id: 'desk', x: 1, y: 0, role: 'api', zone: 'A', lease: 'warm' },
			{ id: 'primary', x: 2, y: 0, role: 'db', zone: 'A', lease: 'warm' },
		];
		const write = { at: 1.2, via: 'api', service: 'db', action: 'write' as const, key: 'Almanac', version: 6 };
		const demand = { duration: 4, records: [write, { ...write }], requests: [] };
		const local = runLine(hosts, demand, 32);
		const mirrored = runLine([...hosts, {
			id: 'standby', x: 3, y: 0, role: 'replica', zone: 'B', lease: 'warm',
		}], demand, 32);
		expect(mirrored.copies).toHaveLength(2);
		for (const [i, receipt] of local.saves.entries()) {
			const trip = saveTrip(mirrored, i)!;
			expect(trip.end).toBe(receipt.end);
			expect(trip.copy?.owner).toBe(trip.id);
			expect(copyAt(trip, trip.end)?.kind).toBe('cpu');
			expect(copyAt(trip, trip.copy!.end)?.kind).toBe('apply');
		}
	});

	it('falls back on unavailable readers, never on the contents of a reachable row', () => {
		const hosts: LineHost[] = (['api', 'api', 'render', 'db', 'replica'] as const).map((role, x) =>
			({ role, id: 'node-' + x, x, y: 0, lease: 'warm', zone: role === 'db' ? 'A' : 'B' }));
		const save = (at: number, version: number) =>
			({ at, version, key: 'Tide chart', via: 'api', service: 'db', action: 'write' as const });
		const requests = ['db', 'render'].map(via => ({
			at: 2, until: 3, rate: 1, key: 'Tide chart', service: 'api', via, version: 14, deadline: 200,
		}));
		const test = (installed: LineHost[], records: ReturnType<typeof save>[]) =>
			runLine(installed, { duration: 4, requests, records }, 432,
				{ api: { first: 'replica', fallback: 'db' }, render: { first: 'db' } });
		// The direct lookup completes after the primary commit but before the copy applies.
		const update = save(1.98, 14);
		const lag = test(hosts, [save(1.1, 8), update]);
		expect(lineTrip(lag, 1)).toMatchObject({ revision: 8, result: 'missed', limit: 'replica' });
		expect(lineTrip(lag, 2)).toMatchObject({ revision: 14, result: 'served' });
		expect(lineTrip(test(hosts, [update]), 1)?.stages.at(-1)).toMatchObject({ kind: 'empty', role: 'replica' });
		expect(test(hosts.slice(0, -1), [update]).frames.at(-1)).toMatchObject({ writes: 1, served: 2 });
	});

	it('closes a window before the next command and settles deliveries before deadlines, at any playback pace', () => {
		function play(stops: number[]) {
			const log: string[] = [];
			const engine = new Engine<{ name: string }, number>({
				open(i) { log.push('open ' + i); return i; },
				close(_, window) { log.push('close ' + window); },
				handle(at, { name }) {
					log.push(name);
					if (name === 'first') engine.schedule(at, { name: 'reply' });
				},
			}, 1, { intervalMs: 10, durationMs: 20, commands: [{ at: 10, event: { name: 'fault' } }] });
			engine.schedule(10, { name: 'sample' }, 'sample');
			engine.schedule(10, { name: 'deadline' }, 'deadline');
			engine.schedule(10, { name: 'first' });
			engine.schedule(10, { name: 'second' });
			for (const t of stops) {
				engine.advanceTo(t);
				if (t === 10) expect(log).toEqual(['open 0', 'close 0']);
			}
			expect(engine.now).toBe(20);
			return log;
		}
		const whole = play([100]);
		expect(whole).toEqual([
			'open 0', 'close 0', 'fault', 'open 1', 'first', 'second', 'reply', 'deadline', 'sample', 'close 1',
		]);
		expect(play([3, 10, 11, 19, 20])).toEqual(whole);
	});

	it('resumes queued work, IDs and independent seeded streams from a mid-window checkpoint', () => {
		function start() {
			const results: number[][] = [];
			const engine = new Engine<{ job: number }>({
				open() {}, close() {},
				handle(at, { job }) {
					results.push([at, job, engine.allocateId(), engine.random(), engine.stream('service')()]);
				},
			}, 37);
			return { engine, results };
		}
		const live = start();
		live.engine.schedule(2, { job: 1 });
		live.engine.schedule(9, { job: 2 });
		live.engine.advanceTo(5);
		const resumed = start();
		resumed.engine.restore(live.engine.checkpoint(), new Map());
		resumed.engine.stream('unrelated')();
		resumed.engine.advanceTo(10);
		live.engine.advanceTo(10);
		expect(resumed.results).toEqual([live.results[1]]);
		expect(resumed.results[0].slice(0, 3)).toEqual([9, 2, 2]);
	});

	it('restores interleaved arrivals in time order with new work behind existing ties', () => {
		const delivered: number[] = [];
		const engine = new Engine<{ id: number }>({
			open() {}, close() {},
			handle(_, event) { delivered.push(event.id); },
		}, 17);
		for (const [id, at] of [9, 6, 9, 4, 8, 6, 9].entries()) engine.schedule(at, { id });
		engine.advanceTo(2);
		const pending: number[] = [];
		engine.eachPending(event => pending.push(event.id));
		expect(pending).toEqual([3, 1, 5, 4, 0, 2, 6]);
		engine.restore(structuredClone(engine.checkpoint()), new Map());
		engine.schedule(6, { id: 7 });
		engine.advanceTo(10);
		expect(delivered).toEqual([3, 1, 5, 7, 4, 0, 2, 6]);
	});
});

describe('Module grid', () => {
	it('reserves both returns clockwise from each edge inlet and rejects overlaps', () => {
		const grid: Grid = Array(16).fill(null);
		for (const [index, direction, near, far] of [[0, 3, 1, 2], [3, 0, 7, 11], [15, 1, 14, 13], [12, 2, 8, 4]] as const) {
			const installed = grid.with(index, { kind: 'query', direction });
			const owners = tileOwners(installed, 4)!;
			expect([owners[index], owners[near], owners[far]]).toEqual([index, index, index]);
			expect(tileOwners(installed.with(far, { kind: 'ethernet', direction }), 4)).toBeUndefined();
		}
		expect(tileOwners(grid.with(5, { kind: 'ethernet', direction: 0 }), 4)).toBeUndefined();
		expect(tileOwners(grid.with(5, { kind: 'query', direction: 0 }), 4)).toBeUndefined();
	});

});

describe('Client observations', () => {
	it('agrees on inclusive deadlines after fractional service without rounding away real delays', () => {
		for (const [at, late] of [[0.1 + 0.2, false], [0.3 + 1e-10, true]] as const) {
			const visit = new ClientAgent('reader').begin(0, { due: 0.3 });
			visit.finish(at, true);
			expect(visit.reading('Reader', 'Sample')).toMatchObject({ end: at, issue: late ? 'late' : undefined });
		}
	});

	it('keeps one outcome across polls, out-of-order replies and different personal limits', () => {
		const people = [10, 11].map(ms => new ClientAgent(String(ms), { maxGapMs: ms }));
		for (const person of people) {
			const visit = person.begin(0);
			visit.accept(15, 2);
			expect(visit.check(2, 5)).toBe(true);
			expect(visit.check(7, 5)).toBe(true);
			visit.receive(7, 8, 'active', 2);
			visit.receive(2, 9, 'queued', 1);
			expect(visit.last).toBe('active');
			expect(visit.check(12, 5)).toBe(true);
			visit.receive(12, 19, 'done', 3);
			visit.finish(19, true);
			visit.close(30);
			expect(visit.nextCheck).toBeUndefined();
		}
		expect(people.map(person => person.record)).toEqual([{ met: 0, ended: 1 }, { met: 1, ended: 1 }]);
	});

	it('replays one entry per person without revealing future requests, misses or replies', () => {
		const person = new ClientAgent('1');
		const first = person.begin(2);
		const next = person.begin(4, { due: 7 });
		first.finish(5, true);
		next.close(10);
		const visits = [first.reading('A', 'Save'), next.reading('A', 'Find')];
		const at = (time: number) => clientsAt(visits, time);
		expect(at(10)).toMatchObject([{ mood: 'disappointed', record: { met: 1, ended: 2 } }]);
		expect(at(8)).toMatchObject([{ mood: 'concerned', expectation: 'Find' }]);
		expect(at(7)).toMatchObject([{ mood: 'waiting', record: { met: 1, ended: 1 } }]);
		expect(at(4)).toMatchObject([{ open: 2, expectation: 'Find' }]);
		expect(at(3)).toMatchObject([{ mood: 'waiting', expectation: 'Save', record: { met: 0, ended: 0 } }]);
		expect(at(1)).toEqual([]);

		// Two simultaneous requests can have different outcomes. Linking
		// back to one must expose just its identity, even on a rewind.
		const pair = visits.map((v, submission) => ({ ...v, start: 2, submission }));
		const selected = { id: person.id, start: 2, submission: 0 };
		expect(clientsAt(pair, 3)[0].sourceVisit).toEqual({ ...selected, submission: 1 });
		const [pinned] = clientsAt(pair, 3, selected);
		expect(pinned.sourceVisit).toEqual(selected);
		expect(pinned.mood).toBe('waiting');
		expect(clientsAt(pair, 10, pinned.sourceVisit)).toMatchObject([
			{ mood: 'satisfied', expectation: 'Save', record: { met: 1, ended: 2 } },
		]);
	});
});

describe('Applications on the shared engine', () => {
	it('counts a streamed reply at the receiver while the sender can already serve the next job', () => {
		const run = new AIWorkload({
			kind: 'inference', route: ['desk', 'app', 'line'], slots: ['reader'],
			sources: [{ id: 'line', lane: 'All jobs', workers: ['reader'] }],
			requests: [3, 1].map((output, key) => ({ at: key, key, label: 'Proof', archive: false, output })),
			duration: 1000, read: 'open', ttl: 0, resume: false, checkHits: false, invalidate: false,
			jitter: 0, loseSlot: false, lease: 0,
		}, 7);
		run.advanceTo(2);
		const [first, last, single] = run.traffic.legs.filter(leg => leg.reply);
		expect(single.id).not.toBe(first.id);
		expect(run.traffic.legs.find(leg => !leg.reply && leg.id === single.id && leg.to === 'reader')?.t0).toBe(last.t0);
		run.advanceTo(first.t1);
		expect(run.liveMetrics()['First token p95 (ms)']).toBeUndefined();
		run.advanceTo(last.t1);
		expect(run.liveMetrics()).toMatchObject({ 'First token p95 (ms)': first.t1, 'Correct outcomes': 0 });
		run.advanceTo(last.t1 + 1);
		expect(run.liveMetrics()).toMatchObject({ 'Latency p95 (ms)': last.t1, 'Correct outcomes': 1 });
	});

});

describe('Placeable floor', () => {
	it('places by footprint, cables by protocol, mounts modules on a server platform and replays its record', () => {
		const floor = new Floor();
		const app = floor.place('nodejs', { u: 0, v: 0, z: 0 }, { id: 'app' });
		expect(floor.place('postgresql', { u: 6, v: 0, z: 0 }, { id: 'db' })).toBeDefined();
		if (!(app instanceof Platform)) throw new Error('Node.js is a platform');
		// Footprints may come in half tiles. Two buildings' centers must be half their widths apart.
		const apart = (type: keyof typeof buildings) => (app.footprint().tiles + buildings[type].footprint.tiles) / 2;
		expect(buildings.nginx.footprint.tiles % 1).toBe(0.5);
		expect(floor.place('nginx', { u: 0, v: apart('nginx') - 0.25, z: 0 })).toBeUndefined();
		expect(floor.place('nginx', { u: 0, v: apart('nginx'), z: 0 }, { id: 'lb' })).toBeDefined();
		expect(floor.remove('lb')).toBe(true);
		expect(floor.move('db', { u: apart('postgresql') - 0.5, v: 0, z: 0 })).toBe(false);
		expect(floor.move('db', { u: apart('postgresql'), v: 0, z: 0 })).toBe(true);

		// Cables join an output to a matching input, once, in one direction. On a server platform a cable plugs into a
		// connector module, and names it: out of the platform, a Query.
		expect(floor.connect('app', 'db')).toMatch(/Query/);
		floor.mount('app', 'query', { col: 3, row: 1 }, 'right', 'send');
		const laid = floor.connect('app', 'db');
		expect(typeof laid !== 'string' && laid.ports).toEqual({ from: 'send' });
		expect(typeof floor.connect('app', 'db')).toBe('string');
		expect(typeof floor.connect('db', 'app')).toBe('string');

		// A module sits on its host's deck and moves with it.
		const intake = floor.mount('app', 'ethernet', { col: 0, row: 0 }, 'right', 'intake');
		const grid = buildings.nodejs.deck;
		if (!grid) throw new Error("A server platform carries a module deck");
		// The corner cell's center is half a cell in from the platform's corner.
		const half = app.footprint().tiles / 2;
		const corner = { u: -half + half / grid.cols, v: -half + half / grid.rows };
		expect(intake?.worldPosition()).toEqual({ ...corner, z: grid.rise });
		expect(floor.mount('app', 'turn', { col: 0, row: 0 })).toBeUndefined();
		expect(floor.mount('db', 'turn', { col: 0, row: 0 })).toBeUndefined();
		expect(floor.move('app', { u: -10, v: 2, z: 0 })).toBe(true);
		expect(intake?.worldPosition().u).toBeCloseTo(-10 + corner.u);
		// A module moves to a free cell with its id, so the cable plugged into it follows.
		expect(app.move('send', { col: 0, row: 0 }, 'left')).toBe(false);
		expect(app.move('send', { col: 3, row: 2 }, 'right')).toBe(true);
		expect(portOf(floor.cables()[0], app)?.cell).toEqual({ col: 3, row: 2 });

		// One building can differ from its type's footprint, such as a resized
		// platform; collisions use its own size, and a gap keeps an aisle.
		const wide = floor.place('nodejs', { u: 20, v: 0, z: 0 }, { id: 'wide', size: { tiles: 8, depth: 4 } });
		expect(wide?.footprint()).toEqual({ tiles: 8, depth: 4 });
		// A resized platform can carry one cell per tile.
		const deck = new Platform('deck', 'nodejs', { u: 0, v: 0, z: 0 }, undefined, { tiles: 3, depth: 2 }, { cols: 3, rows: 2 });
		expect(deck.cellPosition({ col: 2, row: 1 })).toEqual({ u: 1, v: 0.5, z: grid.rise });
		expect(floor.occupied({ u: 26, v: 0, z: 0 }, { tiles: 3 })).toBeUndefined();
		expect(floor.occupied({ u: 26, v: 0, z: 0 }, { tiles: 3 }, undefined, 1)?.id).toBe('wide');

		const record = floor.toRecord();
		expect(Floor.fromRecord(JSON.parse(JSON.stringify(record))).toRecord()).toEqual(record);
		// Lifting a connector unplugs its cables; removing a building takes the cables that end on it.
		expect(Floor.fromRecord(record).unmount('app', 'send')?.map(c => c.id)).toEqual([typeof laid === 'string' ? laid : laid.id]);
		expect(floor.remove('db')).toBe(true);
		expect(floor.cables()).toHaveLength(0);
	});
});

describe('live service', () => {
	const setup = (goals: LiveSetup['goals'] = [{ meter: 'uptime', atLeast: 95 }, { meter: 'satisfaction', atLeast: 60 }]): LiveSetup => ({
		board: starter('connected'),
		classes: [{ id: 'page', label: 'Pages', op: 'page', perSecond: 30, sizeMB: 0.1, hot: 0.5, keys: 20, promiseMs: 200 }],
		timeline: {
			loopMs: 2000,
			events: [{ at: 900, event: { kind: 'burst', factor: 3, forMs: 400 } }],
			random: { meanGapMs: 1200, table: [{ weight: 1, event: { kind: 'outage', target: 'app1', forMs: 150 } },
				{ weight: 2, event: { kind: 'hotKey', cls: 'page', share: 1, forMs: 300 } }] },
		},
		goals, holdMs: 600, seed: 11,
		economy: { startCash: 100, pricePerReply: 0.1, rentScale: 0.2, buildScale: 1 },
	});
	const storeFixture = (type: 'postgresql' | 'redis' | 'mongodb' | 'dynamodb' | 'elasticsearch' | 'cassandra' | 'neo4j',
		statement: Statement, store?: PartConfig['store'], write = true): LiveFloorSetup => {
		const { board: _, ...rest } = setup([]);
		return {
			...rest, economy: undefined, timeline: { events: [] },
			start: {
				buildings: [
					building('modem', 'modem', 0, 0), building('app', 'nodejs', 7, 0, 2, statement),
					{ ...building('db', type, 14, 0, 3), ...(store ? { config: { store } } : {}) },
				],
				cables: [{ id: 'in', type: 'cable', from: 'modem', to: 'app' },
					{ id: 'out', type: 'cable', from: 'app', to: 'db', ports: { from: 'app/0,0' } }],
			},
			classes: [{ id: 'request', label: 'Order', endpoint: 'GET /part', table: 'parts',
				op: 'page', perSecond: write ? 1 : 48, hot: 1, keys: 3, sizeMB: 0.1, promiseMs: 200, write,
				...(write ? { writeFields: ['price'] } : {}) }],
			tables: [{ name: 'parts', key: 'id', rows: 3, columns: [valueColumns.part, valueColumns.day],
				seed: { 0: { part: 'engine', day: 1 }, 1: { part: 'fin', day: 2 }, 2: { part: 'hatch', day: 2 } } }],
			users: { count: 3, slots: 1 },
		};
	};
	it('maps writes by field name and inspects committed rows without changing execution', () => {
		const profile = storeFixture('postgresql', { verb: 'insert', table: 'parts' });
		const run = LiveFloor.open(profile);
		run.advanceTo(650);
		expect(run.world.engine.dataPage('db', 0).rows[0].values).not.toHaveProperty('price');
		expect(run.configure(undefined, 'db', { store: { columns: ['price'] } })).toBeUndefined();
		expect(run.world.engine.dataPage('db', 0).rows[0].values).not.toHaveProperty('price');
		const checkpoint = run.checkpoint();
		const restored = LiveFloor.restore(profile, checkpoint);
		for (let at = 700; at <= 2700; at += 100) {
			run.advanceTo(at);
			run.world.engine.dataPage('db', 0);
		}
		restored.advanceTo(2700);
		const view = run.world.engine.dataPage('db', 0);
		expect(view.rows[0].values?.price).toEqual(expect.any(Number));
		expect(run.configure(undefined, 'db', {})).toBe('That column is in use.');
		expect(run.checkpoint()).toEqual(restored.checkpoint());
		expect(LiveFloor.replay(profile, run.journal, 2700).checkpoint()).toEqual(run.checkpoint());
	});
	it('shares each PostgreSQL pool across decks and queues before dispatch through reply delivery', () => {
		const profile = storeFixture('postgresql', { verb: 'select', table: 'parts' }, undefined, false);
		const run = LiveFloor.open(profile);
		run.set('app', 'storeys', 3);
		run.set('app', 'level', 4);
		const pool = () => run.world.engine.connectionReading('app')!.pools![0];
		expect(pool()).toMatchObject({ opened: 0, limit: 10 });
		expect(run.set('app', 'poolSize', 0)).toBeTruthy();
		run.set('app', 'poolSize', 1);
		run.set('db', 'level', 1);
		run.advanceTo(260);
		const traffic = run.world.traffic;
		const pending = traffic.stays.filter(s => s.query && waitingAt(s, run.now));
		expect(pending.length).toBeGreaterThan(2);
		expect(pool()).toMatchObject({ opened: 1, limit: 1, busy: 1, waiting: pending.length });
		const sent = traffic.legs.filter(l => l.to === 'db' && !l.reply);
		expect(sent.length).toBeGreaterThan(2);
		for (let i = 1; i < sent.length; i++) {
			const returned = traffic.legs.find(l => l.to === 'db' && l.reply && l.id === sent[i - 1].id)!;
			expect(sent[i].t0).toBe(returned.t1);
		}
		expect(pending.some(s => sent.some(l => l.id === s.id))).toBe(false);
		const restored = LiveFloor.restore(profile, JSON.parse(JSON.stringify(run.checkpoint())));
		for (const floor of [run, restored]) {
			floor.set('app', 'poolSize', 3);
			const launched = floor.world.traffic.legs.filter(l => l.to === 'db' && !l.reply && l.t0 === 260);
			expect(launched.map(l => l.id)).toEqual(pending.slice(0, 2).map(s => s.id));
			floor.set('app', 'poolSize', 1);
			expect(floor.world.engine.connectionReading('app')).toMatchObject({ opened: 3, busy: 3, limit: 1 });
			floor.advanceTo(450);
		}
		expect(pool().opened).toBe(1);
		expect(JSON.parse(JSON.stringify(restored.checkpoint()))).toEqual(JSON.parse(JSON.stringify(run.checkpoint())));
		run.disconnect('out');
		expect(run.world.engine.connectionReading('db')).toMatchObject({ opened: 0, busy: 0 });
		expect(traffic.stays.some(s => s.query && waitingAt(s, run.now))).toBe(false);
		restored.advanceTo(5000);
		expect(restored.world.engine.connectionReading('app')!.timeouts).toBeGreaterThan(0);
		expect(restored.world.traffic.legs.some(l => l.to === 'db' && l.reply && l.t0 > 4900)).toBe(true);
	});
	it('overlaps PostgreSQL CPU work and queues packages while the lift is occupied', () => {
		const base = storeFixture('postgresql', { verb: 'select', table: 'parts' }, undefined, false);
		const profile = { ...base, classes: [{ ...base.classes[0], perSecond: 180 }] };
		const run = LiveFloor.open(profile);
		run.set('app', 'storeys', 3);
		run.set('db', 'level', 1);
		run.advanceTo(150);
		const db = () => run.world.engine.connectionReading('db')!;
		expect(db().postgres!.disk).toBeGreaterThan(0);
		expect(db().busy).toBe(10);
		const restored = LiveFloor.restore(profile, JSON.parse(JSON.stringify(run.checkpoint())));
		for (const floor of [run, restored]) floor.advanceTo(430);
		expect(restored.world.engine.connectionReading('db')).toEqual(db());
		const { stays, legs } = run.world.traffic;
		const strokes = stays.filter(s => s.sql && s.store).sort((a, b) => a.start - b.start);
		expect(strokes.length).toBeGreaterThan(12);
		expect(strokes[1].sql!.cpu!).toBeLessThan(strokes[0].sql!.processed!);
		expect(strokes.some(s => s.arrive < s.start && waitingAt(s, s.arrive) === 'db')).toBe(true);
		for (let i = 1; i < strokes.length; i++) {
			const last = strokes[i - 1];
			expect(strokes[i].start).toBeGreaterThanOrEqual(last.end);
			expect(legs.find(l => l.id === last.id && l.to === 'db' && l.reply)?.t0).toBe(last.end);
		}
		const capped = LiveFloor.open(profile);
		capped.set('db', 'maxConnections', 2);
		capped.advanceTo(240);
		expect(capped.world.engine.connectionReading('db')).toMatchObject({ opened: 2, limit: 2 });
		expect(capped.world.engine.connectionReading('db')!.refused).toBeGreaterThan(0);
	});
	it('clears PostgreSQL sessions and work on power loss and lets a fresh pool recover', () => {
		const base = storeFixture('postgresql', { verb: 'select', table: 'parts' }, undefined, false);
		const profile: LiveFloorSetup = { ...base, timeline: { events: [{ at: 157, event: { kind: 'outage', target: 'db', forMs: 120 } }] } };
		const run = LiveFloor.open(profile);
		run.set('db', 'level', 1);
		run.set('app', 'poolSize', 1);
		run.advanceTo(155);
		const pool = () => run.world.engine.connectionReading('app')!.pools![0];
		expect(pool().waiting).toBeGreaterThan(0);
		run.advanceTo(175);
		expect(pool()).toMatchObject({ opened: 0, busy: 0, waiting: 0 });
		expect(run.world.traffic.stays.filter(s => s.sql && s.arrive < 157).every(s => s.end <= 157)).toBe(true);
		run.advanceTo(600);
		expect(pool().opened).toBe(1);
		expect(run.world.traffic.legs.some(l => l.to === 'db' && l.reply && l.t0 > 277)).toBe(true);
	});
	it('resumes PostgreSQL pickup and holds the same payload until the lift docks', () => {
		const profile = storeFixture('postgresql', { verb: 'select', table: 'parts' }, undefined, false);
		const run = LiveFloor.open(profile);
		for (let at = 0; at < 500 && !run.world.traffic.stays.some(stay =>
			stay.store && stay.start <= at && stay.end > at); at += 0.25) run.advanceTo(at);
		const active = run.world.traffic.stays.find(stay => stay.store && stay.end > run.now)!;
		expect(active.store?.result).toBeUndefined();
		const restored = LiveFloor.restore(profile, run.checkpoint());
		const visit = restored.world.traffic.stays.find(stay => stay.id === active.id && stay.node === 'db');
		expect(visit).toEqual(active);
		const incoming = run.world.traffic.legs.find(leg => leg.id === active.id && !leg.reply && leg.to === 'db');
		expect(active.start).toBe(incoming?.t1);
		const transit = active.store!.transit!;
		const pickup = active.end - transit;
		expect(pickup - (active.start + transit)).toBeGreaterThan(0);
		run.advanceTo(pickup - 0.01);
		expect(active.store?.result).toBeUndefined();
		run.advanceTo(pickup + 0.01);
		restored.advanceTo(pickup + 0.01);
		expect(visit?.store?.result).toEqual(active.store?.result);
		expect(active.store?.result?.part).toBe('engine');
		expect(active.store?.level).toBe(3);
		const returning = LiveFloor.restore(profile, run.checkpoint());
		for (const floor of [run, restored, returning]) {
			const reply = () => floor.world.traffic.legs.find(leg => leg.id === active.id && leg.reply && leg.to === 'db');
			floor.advanceTo(active.end - 0.01);
			expect(reply()).toBeUndefined();
			floor.advanceTo(active.end + 0.01);
			expect(reply()).toMatchObject({ t0: active.end, cargo: 'engine' });
		}
	});
	it('keeps a cached value and TTL observable without touching the cache', () => {
		const profile = storeFixture('redis', { verb: 'insert', table: 'parts' });
		const run = LiveFloor.open(profile);
		run.advanceTo(700);
		const save = run.checkpoint();
		const [entry] = run.world.engine.dataPage('db', 0).rows;
		expect(entry.key).toBe('parts/0');
		expect(entry.expiresIn).toBeGreaterThan(0);
		expect(entry.values?.price).toEqual(expect.any(Number));
		expect(run.checkpoint()).toEqual(save);
		const restored = LiveFloor.restore(profile, save);
		expect(restored.world.engine.dataPage('db', 0)).toEqual(run.world.engine.dataPage('db', 0));
	});
	it.each(['dynamodb', 'elasticsearch'] as const)('resumes %s index visibility independently of the base write', type => {
		const model = type === 'dynamodb' ? { secondary: 'part' } : { mapping: { part: 'text' as const } };
		const profile = storeFixture(type, { verb: 'insert', table: 'parts' }, model);
		const run = LiveFloor.open(profile);
		let pending = false;
		for (let at = 0; at < 900 && !pending; at += 5) {
			run.advanceTo(at);
			const entry = run.world.engine.dataPage('db', 0).rows[0];
			pending = entry.version > 1 && entry.visibleVersion === 1;
		}
		expect(pending).toBe(true);
		const restored = LiveFloor.restore(profile, run.checkpoint());
		const baseVersion = run.world.engine.dataPage('db', 0).rows[0].version;
		expect(run.world.engine.dataPage('db', 0, true).rows[0].version).toBe(1);
		for (const sim of [run, restored]) sim.advanceTo(1100);
		expect(restored.world.engine.dataPage('db', 0, true).rows[0].version).toBe(baseVersion);
		expect(run.checkpoint()).toEqual(restored.checkpoint());
	});
	it('applies a MongoDB required field to the write while leaving seed documents intact', () => {
		const profile = storeFixture('mongodb', { verb: 'insert', table: 'parts' }, { required: ['stock'] });
		const run = LiveFloor.open(profile);
		run.advanceTo(529);
		const restored = LiveFloor.restore(profile, run.checkpoint());
		for (const sim of [run, restored]) sim.advanceTo(1100);
		expect(run.world.engine.traces.some(trace => trace.failure?.includes('Write needs stock'))).toBe(true);
		expect(run.world.engine.dataPage('db', 0).rows[0].version).toBe(1);
		expect(run.checkpoint()).toEqual(restored.checkpoint());
	});
	it('requires Cassandra partition bindings and preserves a clustering read across restore', () => {
		const base = storeFixture('cassandra', { verb: 'select', access: 'query', table: 'parts', limit: 1 },
			{ partition: 'day', sort: 'id', descending: true }, false);
		const run = LiveFloor.open(base);
		run.advanceTo(750);
		expect(run.world.engine.traces.some(t => t.failure?.includes('partition key'))).toBe(true);
		expect(run.configure('app', 'app/0,0', { statement: {
			verb: 'select', access: 'query', table: 'parts', limit: 1, where: [{ field: 'day', op: '=', value: 2 }],
		} })).toBeUndefined();
		run.advanceTo(1520);
		const restored = LiveFloor.restore(base, run.checkpoint());
		for (const sim of [run, restored]) sim.advanceTo(3200);
		expect(run.world.engine.traces.find(t => t.start > 750 && t.ok)?.result?.id, JSON.stringify(run.world.engine.traces.map(t => [t.start, t.ok, t.failure, t.result]))).toBe(2);
		expect(run.checkpoint()).toEqual(restored.checkpoint());
	});
	it('returns actual nodes after a bounded graph traversal, including on replay', () => {
		const base = storeFixture('neo4j', { verb: 'select', access: 'traverse', table: 'parts', limit: 1 },
			{ depth: 1, targetLabel: 'Part' }, false);
		const profile: LiveFloorSetup = { ...base, tables: [{
			name: 'parts', key: 'id', rows: 5,
			columns: [valueColumns.part, valueColumns.label, valueColumns.from, valueColumns.to, valueColumns.relation],
			seed: {
				0: { part: 'fuel tank', label: 'Assembly' }, 1: { part: 'nose cone', label: 'Assembly' },
				2: { part: 'engine', label: 'Part' },
				3: { from: 0, to: 1, relation: 'USES' }, 4: { from: 1, to: 2, relation: 'USES' },
			},
		}] };
		const run = LiveFloor.open(profile);
		run.advanceTo(750);
		expect(run.world.engine.traces.some(t => t.ok)).toBe(false);
		expect(run.configure(undefined, 'db', { store: { depth: 2, targetLabel: 'Part' } })).toBeUndefined();
		run.advanceTo(1520);
		const restored = LiveFloor.restore(profile, run.checkpoint());
		for (const sim of [run, restored]) sim.advanceTo(1850);
		expect(run.world.engine.traces.find(t => t.start > 1000)?.results).toEqual([{ id: 2, part: 'engine', label: 'Part' }]);
		expect(run.checkpoint()).toEqual(restored.checkpoint());
		expect(LiveFloor.replay(profile, run.journal, 1850).checkpoint()).toEqual(run.checkpoint());
	});
	const journal: JournalEntry[] = [
		{ at: 700, edit: { kind: 'place', type: 'app', x: 570, y: 400 } },
		{ at: 700, edit: { kind: 'connect', from: 'lb1', to: 'app3' } },
		{ at: 1650.5, edit: { kind: 'connect', from: 'app3', to: 'db1' } },
		{ at: 2400, edit: { kind: 'disconnect', from: 'lb1', to: 'app1' } },
	];
	const outcome = (w: LiveWorld) => ({ meters: w.meters.save(), streak: w.streak.save(), log: w.log, board: w.board, journal: w.journal });

	it('plays the same attempt the same at any step, with edits made while it runs', () => {
		const fine = new LiveWorld(setup());
		let next = 0;
		for (let t = 0.5; t <= 4000; t += 0.5) {
			while (next < journal.length && journal[next].at <= t) {
				fine.advanceTo(journal[next].at);
				expect(fine.edit(journal[next].edit)).toBeUndefined();
				next++;
			}
			fine.advanceTo(t);
		}
		const coarse = LiveWorld.replay(setup(), journal, 4000);
		expect(outcome(coarse)).toEqual(outcome(fine));
		// The timeline happened to the service: its events are logged where they began.
		const starts = new Schedule(setup().timeline, 11).starting(0, 4000).map(o => o.start);
		expect(starts.length).toBeGreaterThan(2);
		expect(coarse.log.filter(e => e.kind === 'start').map(e => e.at)).toEqual(starts);
	});

	it('resumes a saved attempt exactly, inside a sample and inside an event', () => {
		const whole = LiveWorld.replay(setup(), journal, 4000);
		const first = LiveWorld.replay(setup(), journal.slice(0, 2), 1003.25);
		const resumed = LiveWorld.restore(setup(), JSON.parse(JSON.stringify(first.checkpoint())));
		for (const entry of journal.slice(2)) {
			resumed.advanceTo(entry.at);
			expect(resumed.edit(entry.edit)).toBeUndefined();
		}
		resumed.advanceTo(4000);
		expect(outcome(resumed)).toEqual(outcome(whole));
	});

	it('repeats loop events and draws random ones from the seed alone', () => {
		const timeline = setup().timeline;
		const all = new Schedule(timeline, 11).overlapping(0, 9000);
		const pieces = new Schedule(timeline, 11);
		for (let t = 0; t < 9000; t += 1700) pieces.overlapping(t, t + 1700);
		expect(pieces.overlapping(0, 9000)).toEqual(all);
		expect(all.filter(o => o.event.kind === 'burst').map(o => o.start)).toEqual([900, 2900, 4900, 6900, 8900]);
		const random = (seed: number) => new Schedule(timeline, seed).overlapping(0, 9000).filter(o => o.event.kind !== 'burst');
		expect(random(11).length).toBeGreaterThan(2);
		expect(random(12)).not.toEqual(random(11));
	});

	it('judges promises from the meters only, and breaks the streak on any miss', () => {
		const easy = LiveWorld.replay(setup(), journal, 4000);
		const strict = LiveWorld.replay(setup([{ meter: 'uptime', atLeast: 100.5 }]), journal, 4000);
		// Moving a threshold changes the verdict, never the service.
		expect(strict.meters.save()).toEqual(easy.meters.save());
		expect(strict.won).toBe(false);
		expect(strict.streak.best).toBe(0);

		const streak = new Streak([{ meter: 'uptime', atLeast: 90 }, { meter: 'balance', atLeast: 50, once: true }], 30);
		const readings: Record<string, number | null> = { uptime: 95, balance: 10 };
		const sample = (at: number) => streak.sample(at, 10, m => readings[m] ?? null);
		sample(10); sample(20);
		expect(streak.held).toBe(20);
		readings.uptime = 80;
		sample(30);
		expect(streak.held).toBe(0);
		readings.uptime = 99;
		sample(40); sample(50); sample(60);
		// Held long enough, but the milestone is not reached yet.
		expect(streak.wonAt).toBeNull();
		readings.balance = 60;
		sample(70);
		readings.balance = 0;
		sample(80);
		expect(streak.reachedGoal(1)).toBe(true);
		expect(streak.wonAt).toBe(70);
	});

	it('scales a machine with its demand and takes a whole zone down, and both replay exactly', () => {
		const start: FloorRecord = {
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'nodejs', type: 'nodejs', at: { u: 6, v: 0 }, settings: { level: 1, autoscale: 4 }, modules: servingLayout('nodejs', 4, 4) },
				{ id: 'postgresql', type: 'postgresql', at: { u: 12, v: 0 }, settings: { level: 4 } },
			],
			cables: [{ id: 'c1', type: 'cable', from: 'modem', to: 'nodejs' }, { id: 'c2', type: 'cable', from: 'nodejs', to: 'postgresql' }],
		};
		const { board: _board, ...rest } = setup();
		const floorSetup: LiveFloorSetup = {
			...rest, start, scaleWarmMs: 200, zones: [{ id: 'east', label: 'East', from: { u: 10, v: -3 }, to: { u: 14, v: 3 } }],
			classes: [{ id: 'page', label: 'Pages', op: 'page', perSecond: 40, sizeMB: 0.1, hot: 0.5, keys: 20, promiseMs: 200 }],
			timeline: { events: [{ at: 1000, event: { kind: 'burst', factor: 5, forMs: 1500 } }, { at: 4500, event: { kind: 'outage', target: 'east', forMs: 300 } }] },
		};
		const live = LiveFloor.open(floorSetup);
		const tier = () => live.world.board.nodes.find(n => n.id === 'nodejs')!.level;
		live.advanceTo(900);
		expect(tier()).toBe(1);
		live.advanceTo(2400);
		// Five times the demand: the scaler added tiers, each after its warm-up, and rents them at a premium.
		expect(tier()).toBeGreaterThan(1);
		expect(live.world.lease()).toBeGreaterThan(hourly(live.world.board));
		live.advanceTo(4400);
		expect(tier()).toBe(1);
		// The zone's outage switches off the machine standing in it, and only that one.
		expect([...live.world.downAt(4600)].sort()).toEqual(['east', 'postgresql']);
		const half = LiveFloor.replay(floorSetup, [], 2000);
		const resumed = LiveFloor.restore(floorSetup, JSON.parse(JSON.stringify(half.checkpoint())));
		resumed.advanceTo(5000);
		live.advanceTo(5000);
		expect(outcome(resumed.world)).toEqual(outcome(live.world));
	});

	it('runs a floor of placeables live, with every change checked by the floor', () => {
		const start: FloorRecord = {
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'nginx', type: 'nginx', at: { u: 5, v: 0 } },
				{ id: 'nodejs', type: 'nodejs', at: { u: 10, v: -3 }, modules: servingLayout('nodejs', 4, 4) },
				{ id: 'nodejs-2', type: 'nodejs', at: { u: 10, v: 3 }, modules: servingLayout('nodejs-2', 4, 4) },
				{ id: 'postgresql', type: 'postgresql', at: { u: 16, v: 0 } },
			],
			cables: [
				{ id: 'c1', type: 'cable', from: 'modem', to: 'nginx' },
				{ id: 'c2', type: 'cable', from: 'nginx', to: 'nodejs' },
				{ id: 'c3', type: 'cable', from: 'nginx', to: 'nodejs-2' },
				{ id: 'c4', type: 'cable', from: 'nodejs', to: 'postgresql' },
				{ id: 'c5', type: 'cable', from: 'nodejs-2', to: 'postgresql' },
			],
		};
		const { board: _board, ...rest } = setup();
		const floorSetup: LiveFloorSetup = { ...rest, start, timeline: { events: [{ at: 900, event: { kind: 'outage', target: 'nodejs', forMs: 300 } }] } };
		const journal: FloorJournalEntry[] = [
			{ at: 400, command: { kind: 'place', id: 'nodejs-3', type: 'nodejs', at: { u: 10, v: 9 } } },
			...servingLayout('nodejs-3', 4, 4).map(m => ({ at: 400, command: { kind: 'mount', id: m.id, host: 'nodejs-3', type: m.type as ModuleType, cell: m.cell, direction: m.direction } as const })),
			{ at: 650.5, command: { kind: 'connect', id: 'c6', from: 'nginx', to: 'nodejs-3' } },
			{ at: 650.5, command: { kind: 'connect', id: 'c7', from: 'nodejs-3', to: 'postgresql' } },
			{ at: 1500, command: { kind: 'disconnect', id: 'c2' } },
		];
		const fine = LiveFloor.open(floorSetup);
		let next = 0;
		for (let t = 0.5; t <= 2500; t += 0.5) {
			while (next < journal.length && journal[next].at <= t) {
				fine.advanceTo(journal[next].at);
				expect(fine.run(journal[next].command)).toBeUndefined();
				next++;
			}
			fine.advanceTo(t);
		}
		const coarse = LiveFloor.replay(floorSetup, journal, 2500);
		const result = (l: LiveFloor) => ({ floor: l.floor.toRecord(), world: outcome(l.world) });
		expect(result(coarse)).toEqual(result(fine));
		// The floor decided the service: its buildings are the machines, its cables the routes, its modules the program.
		const third = coarse.world.board.nodes.find(n => n.id === 'nodejs-3');
		expect(third?.kind).toBe('app');
		expect(third?.program?.grid.filter(Boolean).map(b => b!.kind).sort()).toEqual(['ethernet', 'query', 'reply', 'turn', 'turn', 'turn']);
		// Every request crossed a platform's modules, In to Call and on from the Call to the Reply.
		const walk = coarse.world.traffic.walks!.find(w => w.trace.end < 2400)!.trace;
		expect(walk.steps.map(s => third!.program!.grid[s.index]!.kind)).toEqual(['ethernet', 'turn', 'turn', 'query', 'turn', 'reply']);
		expect(coarse.world.board.links.map(([a, b]) => a + '>' + b)).toEqual(
			['modem>nginx', 'nginx>nodejs-2', 'nodejs>postgresql', 'nodejs-2>postgresql', 'nginx>nodejs-3', 'nodejs-3>postgresql']);
		expect(coarse.world.meters.value('uptime')).toBeGreaterThan(90);
		// The floor refuses what it would refuse anywhere: a taken spot, ports that do not match.
		expect(coarse.place('postgresql', { u: 16, v: 0 })).toBe('That spot is taken');
		expect(coarse.connect('postgresql', 'modem')).toBe('Those ports do not fit');
		// A saved attempt resumes exactly.
		const half = LiveFloor.replay(floorSetup, journal.slice(0, 7), 600.25);
		const resumed = LiveFloor.restore(floorSetup, JSON.parse(JSON.stringify(half.checkpoint())));
		for (const { at, command } of journal.slice(7)) {
			resumed.advanceTo(at);
			expect(resumed.run(command)).toBeUndefined();
		}
		resumed.advanceTo(2500);
		expect(result(resumed)).toEqual(result(coarse));
	});

	it('moves a fitted module with its id: the cable plugged into a Query follows it, and the move replays exactly', () => {
		const start: FloorRecord = {
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 6, v: 0 }, modules: servingLayout('app', 4, 4) },
				{ id: 'db', type: 'postgresql', at: { u: 12, v: 0 } },
			],
			cables: [{ id: 'c1', type: 'cable', from: 'modem', to: 'app' }, { id: 'c2', type: 'cable', from: 'app', to: 'db' }],
		};
		const { board: _board, ...rest } = setup();
		const moving: LiveFloorSetup = { ...rest, start, timeline: { events: [] } };
		const live = LiveFloor.open(moving);
		live.advanceTo(800);
		const served = live.world.meters.value('uptime')!;
		expect(served).toBeGreaterThan(90);
		// The Query slides along the back wall. Its cable plugs in where it now stands and still reaches the database,
		// but the belt no longer leads to it, so trays stop short of storage.
		const query = 'app/0,0';
		expect(live.run({ kind: 'move', id: query, host: 'app', cell: { col: 0, row: 1 }, direction: 'up' })).toBe('That module cell is taken');
		expect(live.run({ kind: 'move', id: query, host: 'app', cell: { col: 2, row: 0 }, direction: 'up' })).toBeUndefined();
		const app = live.floor.get('app');
		if (!(app instanceof Platform)) throw new Error('Node.js is a platform');
		expect(portOf(live.floor.cables().find(c => c.id === 'c2')!, app)?.cell).toEqual({ col: 2, row: 0 });
		expect(live.world.board.links.map(([a, b]) => a + '>' + b)).toEqual(['modem>app', 'app>db']);
		live.advanceTo(1600);
		expect(live.world.meters.value('uptime')!).toBeLessThan(served);
		// Moved back, it serves again.
		expect(live.run({ kind: 'move', id: query, host: 'app', cell: { col: 0, row: 0 }, direction: 'up' })).toBeUndefined();
		live.advanceTo(3200);
		expect(live.world.meters.value('uptime')!).toBeGreaterThan(90);
		// Saved between the two moves, the attempt resumes exactly.
		const half = LiveFloor.replay(moving, live.journal, 1203.5);
		const resumed = LiveFloor.restore(moving, JSON.parse(JSON.stringify(half.checkpoint())));
		resumed.advanceTo(3200);
		expect(outcome(resumed.world)).toEqual(outcome(live.world));
		expect(resumed.floor.toRecord()).toEqual(live.floor.toRecord());
	});

	it('serves through a platform only while its modules connect the In to a Call and the Call to a Reply', () => {
		const start: FloorRecord = {
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 6, v: 0 }, modules: servingLayout('app', 4, 4) },
				{ id: 'db', type: 'postgresql', at: { u: 12, v: 0 } },
			],
			cables: [{ id: 'c1', type: 'cable', from: 'modem', to: 'app' }, { id: 'c2', type: 'cable', from: 'app', to: 'db' }],
		};
		const { board: _board, ...rest } = setup();
		const floorSetup: LiveFloorSetup = { ...rest, start, timeline: { events: [] } };
		const served = LiveFloor.open(floorSetup);
		served.advanceTo(1500);
		expect(served.world.meters.value('uptime')).toBeGreaterThan(90);
		// One record with no gap between a fiber and the deck: a tray stands on the In the moment its request's
		// light lands, and each Call sends as its fiber lights and takes the answer as the reply lands.
		const record = served.world.traffic;
		let joined = 0;
		for (const { node, trace } of record.walks!) {
			if (trace.end > 1400) continue;
			const legs = record.legs.filter(l => l.id === trace.id);
			if (!legs.length) continue;
			expect(legs.some(l => l.to === node && !l.reply && l.t1 === trace.steps[0].arrive)).toBe(true);
			for (const { call } of trace.steps) if (call) {
				expect(legs.some(l => l.from === node && !l.reply && Math.abs(l.t0 - call.depart) < 1e-6)).toBe(true);
				expect(legs.some(l => l.from === node && l.reply && Math.abs(l.t1 - call.returned) < 1e-6)).toBe(true);
				joined++;
			}
		}
		expect(joined).toBeGreaterThan(10);
		// Lifting the Query unplugs the database cable with it: the service stops reaching storage.
		const call = served.floor.toRecord().buildings.find(b => b.id === 'app')!.modules!.find(m => m.type === 'query')!;
		expect(served.run({ kind: 'unmount', id: call.id, host: 'app' })).toBeUndefined();
		expect(served.floor.cables().map(c => c.id)).toEqual(['c1']);
		expect(served.world.board.links.map(([a, b]) => a + '>' + b)).toEqual(['modem>app']);
		// A cable may only name a Query the platform has; refitting the Query and cabling it reaches storage again.
		expect(served.run({ kind: 'mount', ...call, host: 'app', type: 'query' })).toBeUndefined();
		expect(served.run({ kind: 'connect', id: 'c3', from: 'app', to: 'db', ports: { from: 'app/3,2' } })).toMatch(/Query/);
		expect(served.run({ kind: 'connect', id: 'c3', from: 'app', to: 'db', ports: { from: call.id } })).toBeUndefined();
		expect(served.world.board.links.map(([a, b]) => a + '>' + b)).toEqual(['modem>app', 'app>db']);
		// A broken belt stops the tray where the path breaks, and every request fails with the reason.
		const broken: FloorRecord = { ...start, buildings: start.buildings.map(b => b.id === 'app' ? { ...b, modules: b.modules!.filter(m => m.type !== 'reply') } : b) };
		const stalled = LiveFloor.open({ ...floorSetup, start: broken });
		stalled.advanceTo(1500);
		expect(stalled.world.meters.value('uptime')).toBe(0);
	});
	it('saves the jobs in a queue, the work on each slot, the views an event log holds and the row locks', () => {
		const start: FloorRecord = {
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 6, v: 0 }, settings: { level: 4 }, modules: servingLayout('app', 4, 4) },
				{ id: 'db', type: 'postgresql', at: { u: 12, v: -6 }, settings: { level: 4 } },
				{ id: 's3', type: 's3', at: { u: 20, v: -6 } },
				{ id: 'queue', type: 'rabbitmq', at: { u: 12, v: 0 } },
				{ id: 'worker', type: 'ffmpeg', at: { u: 18, v: 0 } },
				{ id: 'log', type: 'kafka', at: { u: 12, v: 6 } },
				{ id: 'counts', type: 'clickhouse', at: { u: 18, v: 6 } },
			],
			cables: [['modem', 'app'], ['app', 'db'], ['app', 's3'], ['app', 'queue'], ['app', 'log'], ['queue', 'worker'], ['worker', 's3'], ['log', 'counts']]
				.map(([from, to], i) => ({ id: 'c' + i, type: 'cable' as const, from, to })),
		};
		const { board: _board, ...rest } = setup();
		const media: LiveFloorSetup = {
			...rest, start, timeline: { events: [] },
			classes: [
				{ id: 'view', label: 'Views', op: 'view', perSecond: 60, sizeMB: 0, hot: 0.8, keys: 40, promiseMs: 200 },
				{ id: 'upload', label: 'Uploads', op: 'upload', perSecond: 6, sizeMB: 120, hot: 0, keys: 100, promiseMs: 1000 },
			],
		};
		const whole = LiveFloor.open(media);
		whole.advanceTo(6000);
		expect(whole.world.meters.value('uptime')).toBeGreaterThan(50);
		// Saved with uploads queued and transcoding and a batch of views waiting for its second to end.
		const half = LiveFloor.replay(media, [], 2345.5);
		expect(half.world.meters.value('backlog')).toBeGreaterThan(0);
		const resumed = LiveFloor.restore(media, JSON.parse(JSON.stringify(half.checkpoint())));
		resumed.advanceTo(6000);
		expect(outcome(resumed.world)).toEqual(outcome(whole.world));
		// The same views straight to the database line up for their video's row, and that waiting is saved too.
		const locked: LiveFloorSetup = { ...media, start: { ...start, cables: start.cables.filter(c => c.to !== 'log') } };
		const direct = LiveFloor.open(locked);
		direct.advanceTo(6000);
		const paused = LiveFloor.replay(locked, [], 2345.5);
		const went = LiveFloor.restore(locked, JSON.parse(JSON.stringify(paused.checkpoint())));
		went.advanceTo(6000);
		expect(outcome(went.world)).toEqual(outcome(direct.world));
		expect(direct.world.meters.value('p95') ?? Infinity).toBeGreaterThan(whole.world.meters.value('p95') ?? Infinity);
	});
	it('loses packets on a cable, takes back spot capacity, redelivers or gives up on a job, and scales workers on their load', () => {
		const wire = (pairs: string[][]) => pairs.map(([from, to], i) => ({ id: 'c' + i, type: 'cable' as const, from, to }));
		const { board: _board, ...rest } = setup();
		const web = (settings: Record<string, number> = { level: 4 }): FloorRecord => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 6, v: 0 }, settings, modules: servingLayout('app', 4, 4) },
				{ id: 'db', type: 'postgresql', at: { u: 12, v: 0 }, settings: { level: 4 } },
			],
			cables: wire([['modem', 'app'], ['app', 'db']]),
		});
		const watch = (live: LiveFloor, until: number, meter: 'uptime' | 'deadLetters' | 'lag') => {
			let low = Infinity, high = -Infinity;
			for (let t = live.now + 50; t <= until; t += 50) {
				live.advanceTo(t);
				const value = live.world.meters.value(meter);
				if (value !== null) { low = Math.min(low, value); high = Math.max(high, value); }
			}
			return { low, high };
		};

		// A cable that loses half of what crosses it fails about half the requests, shows them lost on that cable, and heals.
		const lossy: LiveFloorSetup = { ...rest, start: web(), timeline: { events: [{ at: 1000, event: { kind: 'loss', from: 'modem', to: 'app', share: 0.5, forMs: 1000 } }] } };
		const line = LiveFloor.open(lossy);
		line.advanceTo(900);
		expect(line.world.meters.value('uptime')).toBeGreaterThan(95);
		const during = watch(line, 2000, 'uptime');
		expect(during.low).toBeLessThan(80);
		expect(line.world.traffic.legs.some(l => l.lost && l.cable === 'modem>app')).toBe(true);
		line.advanceTo(6000);
		expect(line.world.meters.value('uptime')).toBeGreaterThan(95);
		const saved = LiveFloor.restore(lossy, JSON.parse(JSON.stringify(LiveFloor.replay(lossy, [], 1500.5).checkpoint())));
		saved.advanceTo(6000);
		expect(outcome(saved.world)).toEqual(outcome(line.world));

		// Spot capacity rents for less, and a reclaim takes all of it at once.
		const spot: LiveFloorSetup = { ...rest, start: web({ level: 4, spot: 1 }), timeline: { events: [{ at: 1000, event: { kind: 'reclaim', forMs: 400 } }] } };
		const cheap = LiveFloor.open(spot), owned = LiveFloor.open({ ...spot, start: web() });
		expect(cheap.world.lease()).toBeLessThan(owned.world.lease());
		cheap.advanceTo(1200);
		expect([...cheap.world.downAt(1200)]).toEqual(['app']);
		expect(watch(cheap, 1500, 'uptime').low).toBeLessThan(50);
		owned.advanceTo(1500);
		expect(owned.world.meters.value('uptime')).toBeGreaterThan(95);

		// A worker that loses power never confirms its jobs. The queue hands each out again, or with one delivery gives up.
		const media = (queue: Record<string, number>, worker: Record<string, number>): FloorRecord => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 6, v: 0 }, settings: { level: 4 }, modules: servingLayout('app', 4, 4) },
				{ id: 's3', type: 's3', at: { u: 20, v: -6 } },
				{ id: 'queue', type: 'rabbitmq', at: { u: 12, v: 0 }, settings: queue },
				{ id: 'worker', type: 'ffmpeg', at: { u: 18, v: 0 }, settings: worker },
			],
			cables: wire([['modem', 'app'], ['app', 's3'], ['app', 'queue'], ['queue', 'worker'], ['worker', 's3']]),
		});
		const uploads = (perSecond: number): LiveFloorSetup['classes'] =>
			[{ id: 'upload', label: 'Uploads', op: 'upload', perSecond, sizeMB: 120, hot: 0, keys: 100, promiseMs: 1000 }];
		const cut = { events: [{ at: 1000, event: { kind: 'outage' as const, target: 'worker', forMs: 300 } }] };
		const once = LiveFloor.open({ ...rest, classes: uploads(2), timeline: cut, start: media({ deliveries: 1 }, { level: 2 }) });
		expect(watch(once, 3000, 'deadLetters').high).toBeGreaterThan(0);
		const again = LiveFloor.open({ ...rest, classes: uploads(2), timeline: cut, start: media({ retryMs: 50 }, { level: 2 }) });
		expect(watch(again, 3000, 'deadLetters').high).toBe(0);
		expect(again.world.meters.value('backlog')).toBe(0);

		// A worker with too few slots lets work age. Scaled on its load it adds tiers, and work under way keeps its slot.
		const slow: LiveFloorSetup = { ...rest, classes: uploads(8), timeline: { events: [] }, start: media({ deliveries: 1 }, { level: 1 }) };
		const behind = LiveFloor.open(slow);
		behind.advanceTo(4000);
		expect(behind.world.meters.value('lag')).toBeGreaterThan(1000);
		const scaling: LiveFloorSetup = { ...slow, start: media({ deliveries: 1 }, { level: 1, autoscale: 4 }) };
		const scaled = LiveFloor.open(scaling);
		expect(watch(scaled, 4000, 'deadLetters').high).toBe(0);
		expect(scaled.world.board.nodes.find(n => n.id === 'worker')!.level).toBe(4);
		expect(scaled.world.meters.value('lag')).toBeLessThan(behind.world.meters.value('lag')!);
		const resumed = LiveFloor.restore(scaling, JSON.parse(JSON.stringify(LiveFloor.replay(scaling, [], 1777.5).checkpoint())));
		resumed.advanceTo(4000);
		expect(outcome(resumed.world)).toEqual(outcome(scaled.world));
	});
	it('saves records: one row lock is taken in turn, an index trades write work for a seek, and shards split the keys', () => {
		const wire = (pairs: string[][]) => pairs.map(([from, to], i) => ({ id: 'c' + i, type: 'cable' as const, from, to }));
		const { board: _board, ...rest } = setup();
		const quiet = { ...rest, timeline: { events: [] }, goals: [{ meter: 'uptime' as const, atLeast: 95 }] };
		const page = { sizeMB: 0.1, hot: 0, keys: 20, promiseMs: 400 };
		const floor = (db: Record<string, number>, extra: FloorRecord['buildings'] = [], cables: string[][] = []): FloorRecord => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 6, v: 0 }, settings: { level: 4 }, modules: servingLayout('app', 4, 4) },
				{ id: 'db', type: 'postgresql', at: { u: 14, v: 0 }, settings: db },
				...extra,
			],
			cables: wire([['modem', 'app'], ['app', 'db'], ...cables]),
		});
		const run = (live: LiveFloor, until: number) => { live.advanceTo(until); return live.world.meters; };
		const resumes = (config: LiveFloorSetup, at: number, until: number, whole: LiveFloor) => {
			const again = LiveFloor.restore(config, JSON.parse(JSON.stringify(LiveFloor.replay(config, [], at).checkpoint())));
			again.advanceTo(until);
			expect(outcome(again.world)).toEqual(outcome(whole.world));
		};

		// Every save of one record holds its row for 40 ms: twenty a second can take turns, forty cannot.
		const order = (perSecond: number): LiveFloorSetup => ({ ...quiet, start: floor({ level: 4 }),
			classes: [{ id: 'save', label: 'Saves', op: 'page', perSecond, write: true, lockMs: 40, ...page, hot: 1, promiseMs: 1000 }] });
		const turns = LiveFloor.open(order(20)), jam = LiveFloor.open(order(40));
		expect(run(turns, 5000).value('uptime')).toBeGreaterThan(95);
		jam.advanceTo(200);
		expect(jam.world.engine.connectionReading('db')!.postgres!.locks).toBeGreaterThan(0);
		expect(run(jam, 5000).value('uptime')).toBeLessThan(80);
		expect(jam.world.engine.traces.some(t => /row lock on key 0/.test(t.failure ?? ''))).toBe(true);
		resumes(order(40), 2345.5, 5000, jam);

		// A read by a column with no index reads the table; the index makes it a seek and costs every write.
		const lookups = (index: number, saves = 0): LiveFloorSetup => ({ ...quiet, start: floor({ level: 1, 'index:customer': index }),
			classes: [{ id: 'orders', label: 'Orders by customer', op: 'page', perSecond: 30, column: 'customer', ...page, keys: 400 },
				...(saves ? [{ id: 'save', label: 'Saves', op: 'page' as const, perSecond: saves, write: true, ...page, keys: 400 }] : [])] });
		const scan = LiveFloor.open(lookups(0)), seek = LiveFloor.open(lookups(1));
		expect(run(scan, 4000).value('uptime')).toBeLessThan(60);
		expect(run(seek, 4000).value('uptime')).toBeGreaterThan(95);
		expect(scan.world.engine.traces.some(t => /Scan of 400 rows: no index on customer/.test(t.failure ?? ''))).toBe(true);
		// Each index a database keeps is more work on every write: saves one bare database carries overload one with three.
		const saving = (settings: Record<string, number>): LiveFloorSetup => ({ ...quiet, start: floor(settings),
			classes: [{ id: 'save', label: 'Saves', op: 'page', perSecond: 20, write: true, ...page, keys: 400 }] });
		const bare = LiveFloor.open(saving({ level: 1 }));
		const indexed = LiveFloor.open(saving({ level: 1, 'index:customer': 1, 'index:day': 1, 'index:status': 1 }));
		expect(run(bare, 4000).value('uptime')).toBeGreaterThan(95);
		expect(run(indexed, 4000).value('uptime')).toBeLessThan(80);

		// Two shards each own about half the keys, and a key's saves and reads meet on the shard that owns it.
		const shards = (count: number): LiveFloorSetup => ({ ...quiet, classes: [
			{ id: 'read', label: 'Reads', op: 'page', perSecond: 60, ...page, keys: 200 },
			{ id: 'save', label: 'Saves', op: 'page', perSecond: 20, write: true, ...page, keys: 200 }],
			start: floor({ level: 1, shard: 1 }, count > 1 ? [{ id: 'db-2', type: 'postgresql', at: { u: 14, v: 8 }, settings: { level: 1, shard: 1 } }] : [],
				count > 1 ? [['app', 'db-2']] : []) });
		const split = LiveFloor.open(shards(2));
		run(split, 4000);
		const served = (id: string) => split.world.traffic.stays.filter(stay => stay.node === id).length;
		expect(served('db') / (served('db') + served('db-2'))).toBeGreaterThan(0.3);
		expect(served('db') / (served('db') + served('db-2'))).toBeLessThan(0.7);
		expect(split.world.meters.value('stale')).toBe(0);
		expect(split.world.engine.connectionReading('app')!.pools?.map(p => [p.id, p.limit])).toEqual([['db', 10], ['db-2', 10]]);
		resumes(shards(2), 1500.5, 4000, split);
		// A database made a shard while the service runs takes keys whose rows it never got: their readers see old records.
		const grown = LiveFloor.open({ ...shards(2), start: floor({ level: 4, shard: 1 },
			[{ id: 'db-2', type: 'postgresql', at: { u: 14, v: 8 }, settings: { level: 4 } }], [['app', 'db-2']]) });
		run(grown, 2000);
		expect(grown.world.traffic.stays.some(stay => stay.node === 'db-2')).toBe(false);
		expect(grown.world.meters.value('stale')).toBe(0);
		expect(grown.set('db-2', 'shard', 1)).toBeUndefined();
		const stale = (live: LiveFloor, until: number) => {
			let most = 0;
			for (let t = live.now + 100; t <= until; t += 100) { live.advanceTo(t); most = Math.max(most, live.world.meters.value('stale') ?? 0); }
			return most;
		};
		const most = stale(grown, 4000);
		expect(most).toBeGreaterThan(0);
	});
	it('answers by name over several public fibers', () => {
		const wire = (pairs: string[][]) => pairs.map(([from, to], i) => ({ id: 'c' + i, type: 'cable' as const, from, to }));
		const { board: _board, ...rest } = setup();
		const quiet = { ...rest, timeline: { events: [] }, goals: [{ meter: 'uptime' as const, atLeast: 95 }] };
		const resumes = (config: LiveFloorSetup, at: number, until: number, whole: LiveFloor) => {
			const again = LiveFloor.restore(config, JSON.parse(JSON.stringify(LiveFloor.replay(config, [], at).checkpoint())));
			again.advanceTo(until);
			expect(outcome(again.world)).toEqual(outcome(whole.world));
		};

		// Two fibers share the customers. When one goes down, those whose resolvers hold its address keep failing
		// until the address runs out: a short TTL moves them to the other fiber sooner.
		const named = (ttlMs: number, weight = 1): LiveFloorSetup => ({ ...quiet, dns: { ttlMs },
			classes: [{ id: 'page', label: 'Pages', op: 'page', perSecond: 40, sizeMB: 0.1, hot: 0, keys: 20, promiseMs: 400 }],
			timeline: { events: [{ at: 2000, event: { kind: 'outage', target: 'modem', forMs: 3000 } }] },
			start: {
				buildings: [
					{ id: 'modem', type: 'modem', at: { u: 0, v: 0 }, settings: { weight } },
					{ id: 'modem-2', type: 'modem', at: { u: 0, v: 8 } },
					{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, settings: { level: 4 }, modules: servingLayout('app', 4, 4) },
					{ id: 'app-2', type: 'nodejs', at: { u: 8, v: 8 }, settings: { level: 4 }, modules: servingLayout('app-2', 4, 4) },
					{ id: 'db', type: 'postgresql', at: { u: 16, v: 4 }, settings: { level: 4 } },
				],
				cables: wire([['modem', 'app'], ['modem-2', 'app-2'], ['app', 'db'], ['app-2', 'db']]),
			} });
		const through = (id: string, live: LiveFloor, from = 0, until = Infinity) =>
			live.world.traffic.stays.filter(stay => stay.node === id && stay.arrive >= from && stay.arrive < until).length;
		const failedBy = (live: LiveFloor, until: number) => {
			let failed = 0;
			for (let t = live.now + 100; t <= until; t += 100) { live.advanceTo(t); failed = Math.max(failed, live.world.meters.value('failed') ?? 0); }
			return failed;
		};
		const long = LiveFloor.open(named(4000)), short = LiveFloor.open(named(500));
		long.advanceTo(1900);
		expect(through('app', long) / (through('app', long) + through('app-2', long))).toBeGreaterThan(0.4);
		expect(through('app', long) / (through('app', long) + through('app-2', long))).toBeLessThan(0.6);
		const lostLong = failedBy(long, 5000), lostShort = failedBy(short, 5000);
		expect(lostShort).toBeGreaterThan(0);
		expect(lostLong).toBeGreaterThan(lostShort * 2);
		resumes(named(4000), 2777.5, 5000, long);
		// A fiber with no weight is handed to nobody.
		const drained = LiveFloor.open(named(500, 0));
		drained.advanceTo(1900);
		expect(through('app', drained)).toBe(0);
		expect(through('app-2', drained)).toBeGreaterThan(50);
	});
	it('copies a post to its readers in the request, or through a queue to workers that write the copies afterwards', () => {
		const wire = (pairs: string[][]) => pairs.map(([from, to], i) => ({ id: 'c' + i, type: 'cable' as const, from, to }));
		const { board: _board, ...rest } = setup();
		const posts = (fanOut: number, queued: boolean, workers = 1, db = 4): LiveFloorSetup => ({ ...rest, timeline: { events: [] },
			classes: [{ id: 'post', label: 'Posts', op: 'post', perSecond: 10, fanOut, workMs: 20, sizeMB: 0.1, hot: 0, keys: 50, promiseMs: 300 }],
			start: {
				buildings: [
					{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
					{ id: 'app', type: 'nodejs', at: { u: 6, v: 0 }, settings: { level: 4 }, modules: servingLayout('app', 4, 4) },
					{ id: 'db', type: 'postgresql', at: { u: 24, v: 0 }, settings: { level: db } },
					...(queued ? [{ id: 'queue', type: 'rabbitmq', at: { u: 12, v: 6 }, settings: { capacity: 5000 } },
						{ id: 'worker', type: 'celery', at: { u: 18, v: 6 }, settings: { level: workers } }] : []),
				],
				cables: wire(queued ? [['modem', 'app'], ['app', 'queue'], ['queue', 'worker'], ['worker', 'db']] : [['modem', 'app'], ['app', 'db']]),
			} });
		const stores = (live: LiveFloor) => live.world.traffic.stays.filter(stay => stay.node === 'db').length;
		const inline = LiveFloor.open(posts(20, false)), queued = LiveFloor.open(posts(20, true, 4));
		inline.advanceTo(4000); queued.advanceTo(4000);
		const weak = LiveFloor.open(posts(20, true, 4, 1)), behind = LiveFloor.open(posts(20, true, 1));
		weak.advanceTo(4000); behind.advanceTo(4000);
		// Written in the request, twenty copies make every post slow. Queued, the post is answered at once and the
		// workers write each copy afterwards: about twenty database writes for every post.
		expect(inline.world.meters.value('satisfaction')).toBeLessThan(50);
		expect(queued.world.meters.value('satisfaction')).toBeGreaterThan(95);
		expect(stores(queued)).toBeGreaterThan(stores(inline) * 8);
		expect(queued.world.meters.value('lag')).toBeLessThan(200);
		expect(queued.world.meters.value('deadLetters')).toBe(0);
		// A database too small for the copies loses some, though every post was answered.
		expect(weak.world.meters.value('satisfaction')).toBeGreaterThan(95);
		expect(weak.world.meters.value('deadLetters')).toBeGreaterThan(0);
		// Too few workers and the feeds fall behind.
		expect(behind.world.meters.value('satisfaction')).toBeGreaterThan(95);
		expect(behind.world.meters.value('lag')).toBeGreaterThan(queued.world.meters.value('lag')! + 500);
		const again = LiveFloor.restore(posts(20, true, 1), JSON.parse(JSON.stringify(LiveFloor.replay(posts(20, true, 1), [], 2222.5).checkpoint())));
		again.advanceTo(4000);
		expect(outcome(again.world)).toEqual(outcome(behind.world));
	});

	it('lets modules express a cache-aside read: each Call asks only the machine it is cabled to and leaves by found or miss', () => {
		const at = (type: string, col: number, row: number, direction: 'up' | 'right' | 'down' | 'left') =>
			({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction });
		// In, up to a Call on the cache. Found goes down to the Reply. Miss goes to a Call on the database, whose row
		// goes to a second Call on the cache, which keeps it, and on to the same Reply.
		const modules = [
			at('ethernet', 0, 3, 'up'), at('turn', 0, 2, 'up'), at('turn', 0, 1, 'up'), at('query', 0, 0, 'up'),
			at('turn', 1, 1, 'down'), at('turn', 1, 2, 'down'), at('reply', 1, 3, 'right'),
			at('turn', 2, 1, 'right'), at('turn', 3, 1, 'up'), at('query', 3, 0, 'up'),
			at('turn', 4, 1, 'right'), at('turn', 5, 1, 'right'), at('query', 6, 1, 'right'),
			at('turn', 5, 2, 'left'), at('turn', 4, 2, 'left'), at('turn', 3, 2, 'left'), at('turn', 2, 2, 'left'),
		];
		const start: FloorRecord = {
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 7, depth: 4 }, modules },
				{ id: 'cache', type: 'redis', at: { u: 8, v: -8 } },
				{ id: 'db', type: 'postgresql', at: { u: 18, v: 0 } },
			],
			cables: [
				{ id: 'in', type: 'cable', from: 'modem', to: 'app' },
				{ id: 'look', type: 'cable', from: 'app', to: 'cache', ports: { from: 'app/0,0' } },
				{ id: 'query', type: 'cable', from: 'app', to: 'db', ports: { from: 'app/3,0' } },
				{ id: 'keep', type: 'cable', from: 'app', to: 'cache', ports: { from: 'app/6,1' } },
			],
		};
		const { board: _board, ...rest } = setup();
		const floorSetup: LiveFloorSetup = { ...rest, start, timeline: { events: [] } };
		const live = LiveFloor.open(floorSetup);
		live.advanceTo(3000);
		const app = live.world.board.nodes.find(n => n.id === 'app')!;
		const calls = app.program!.grid.filter(b => b?.kind === 'query').map(b => b!.to);
		expect(calls).toEqual([['cache'], ['db'], ['cache']]);
		const kinds = (w: { steps: readonly { index: number }[] }) => w.steps.map(s => app.program!.grid[s.index]!.kind).join(' ');
		const walks = live.world.traffic.walks!.filter(w => w.trace.end < 2900).map(w => kinds(w.trace));
		const hit = 'ethernet turn turn query turn turn reply';
		const miss = 'ethernet turn turn query turn turn query turn turn query turn turn turn turn turn reply';
		// A cold key takes the long way round once; after the cache keeps the row, the same key is answered by the cache.
		expect(walks).toContain(miss);
		expect(walks).toContain(hit);
		expect(walks.every(w => w === hit || w === miss)).toBe(true);
		expect(live.world.meters.value('uptime')).toBeGreaterThan(90);
		// Without the Call that hands the row to the cache, nothing is ever kept: every read takes the miss lift.
		const forgetful: FloorRecord = { ...start, cables: start.cables.filter(c => c.id !== 'keep'),
			buildings: start.buildings.map(b => b.id !== 'app' ? b : { ...b, modules: [
				...modules.filter(m => !['app/4,1', 'app/5,1', 'app/6,1', 'app/5,2', 'app/4,2', 'app/3,2', 'app/2,2'].includes(m.id)),
				at('turn', 4, 1, 'down'), at('turn', 4, 2, 'left'), at('turn', 3, 2, 'left'), at('turn', 2, 2, 'left')] }) };
		const cold = LiveFloor.open({ ...floorSetup, start: forgetful });
		cold.advanceTo(3000);
		const coldWalks = new Set(cold.world.traffic.walks!.filter(w => w.trace.end < 2900).map(w => kinds(w.trace)));
		expect([...coldWalks]).toEqual(['ethernet turn turn query turn turn query turn turn turn turn turn reply']);
		// With the miss lift leading nowhere, a cold key's tray spills there and the request fails.
		const dead: FloorRecord = { ...start, cables: start.cables.filter(c => c.id === 'in' || c.id === 'look'),
			buildings: start.buildings.map(b => b.id !== 'app' ? b : { ...b, modules: modules.slice(0, 7) }) };
		const stalled = LiveFloor.open({ ...floorSetup, start: dead });
		stalled.advanceTo(3000);
		expect(stalled.world.meters.value('uptime')).toBe(0);
		// A tray saved between two Calls goes on from where it stood.
		const half = LiveFloor.replay(floorSetup, [], 1203.5);
		const resumed = LiveFloor.restore(floorSetup, JSON.parse(JSON.stringify(half.checkpoint())));
		resumed.advanceTo(3000);
		expect(outcome(resumed.world)).toEqual(outcome(live.world));
	});
	it('answers a list with its rows, one to a tray, and a Pack makes them the one page a Reply sends', () => {
		const at = (type: string, col: number, row: number, direction: 'up' | 'right' | 'down' | 'left', config?: PartConfig) =>
			({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction, ...(config ? { config } : {}) });
		// Ethernet, belts, a Query set to fetch the whole page. The rows come up the found lift and go down through a Pack to the Reply.
		const layout = (page = true, pack = 'pack') => [
			at('ethernet', 0, 3, 'up'), at('turn', 0, 2, 'up'), at('turn', 0, 1, 'up'), at('query', 0, 0, 'up', page ? { page } : undefined),
			at('turn', 1, 1, 'down'), at(pack, 1, 2, 'down'), at('reply', 1, 3, 'right'),
		];
		const floor = (modules: ReturnType<typeof layout>): FloorRecord => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 4, depth: 4 }, modules },
				{ id: 'db', type: 'postgresql', at: { u: 18, v: 0 } },
			],
			cables: [
				{ id: 'in', type: 'cable', from: 'modem', to: 'app' },
				{ id: 'query', type: 'cable', from: 'app', to: 'db' },
			],
		});
		const { board: _board, ...rest } = setup();
		const feed: Omit<LiveFloorSetup, 'start'> = { ...rest, classes: [{ ...rest.classes[0], rows: 3 }], timeline: { events: [] } };
		const open = (start: FloorRecord) => {
			const live = LiveFloor.open({ ...feed, start });
			live.advanceTo(3000);
			const grid = live.world.board.nodes.find(n => n.id === 'app')!.program!.grid;
			const trays = live.world.traffic.walks!.filter(w => w.trace.end < 2900).map(({ trace }) => ({
				kinds: trace.steps.map(s => grid[s.index]!.kind).join(' '), stop: trace.stop,
				filed: trace.steps.at(-1)?.pack?.received, page: trace.steps.some(s => s.packed === 'page'),
			}));
			return { live, trays, uptime: live.world.meters.value('uptime') };
		};
		const listed = open(floor(layout()));
		expect(listed.uptime).toBeGreaterThan(90);
		// The request's own tray carries the first row into the Pack; the last row closes the page and carries it on.
		const shapes = new Set(listed.trays.map(t => t.kinds + (t.filed ? ' #' + t.filed : '') + (t.page ? ' page' : '')));
		expect([...shapes].sort()).toEqual(['ethernet turn turn query turn pack #1', 'query turn pack #2', 'query turn pack reply page']);
		// Each row is the processor's work and the list is the database's: the same page costs more than one keyed read.
		const keyed = LiveFloor.open({ ...feed, classes: rest.classes, start: floor(layout()) });
		keyed.advanceTo(3000);
		expect(listed.live.world.meters.value('p95')).toBeGreaterThan(keyed.world.meters.value('p95') ?? Infinity);
		// Not set to fetch the page, the Query fetches one row, and the page is short.
		expect(open(floor(layout(false))).uptime).toBe(0);
		// Without the Pack the rows reach the Reply loose, and it sends none of them.
		const loose = open(floor(layout(true, 'turn')));
		expect(loose.uptime).toBe(0);
		expect(loose.trays.some(t => t.stop === 'loose-rows')).toBe(true);
		// Rows saved on their way to the Pack go on from where they stood.
		const whole: LiveFloorSetup = { ...feed, start: floor(layout()) };
		const half = LiveFloor.replay(whole, [], 1203.5);
		const resumed = LiveFloor.restore(whole, JSON.parse(JSON.stringify(half.checkpoint())));
		resumed.advanceTo(3000);
		expect(outcome(resumed.world)).toEqual(outcome(listed.live.world));
	});
	it('forks a request at a Splitter into trays that run side by side, joins them at a Merge, and answers the customer once', () => {
		const at = (type: string, col: number, row: number, direction: 'up' | 'right' | 'down' | 'left') =>
			({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction });
		const { board: _board, ...rest } = setup();
		const feed: Omit<LiveFloorSetup, 'start'> = { ...rest, timeline: { events: [] } };
		const run = (start: FloorRecord, classes = rest.classes) => {
			const live = LiveFloor.open({ ...feed, classes, start });
			live.advanceTo(3000);
			const grid = live.world.board.nodes.find(n => n.id === 'app')!.program!.grid;
			const kinds = (steps: readonly { index: number }[]) => steps.map(s => grid[s.index]!.kind).join(' ');
			const trays = live.world.traffic.walks!.filter(w => w.trace.end < 2900).map(w => w.trace);
			return { live, trays, kinds, uptime: live.world.meters.value('uptime'), p95: live.world.meters.value('p95') ?? Infinity };
		};
		// Cache-aside by modules, as before: Call the cache, on a miss Call the database, hand the row to the cache.
		const aside = (fill: ReturnType<typeof at>[]) => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 7, depth: 4 }, modules: [
					at('ethernet', 0, 3, 'up'), at('turn', 0, 2, 'up'), at('turn', 0, 1, 'up'), at('query', 0, 0, 'up'),
					at('turn', 1, 1, 'down'), at('turn', 1, 2, 'down'), at('reply', 1, 3, 'right'),
					at('turn', 2, 1, 'right'), at('turn', 3, 1, 'up'), at('query', 3, 0, 'up'),
					at('turn', 5, 1, 'right'), at('query', 6, 1, 'right'),
					at('turn', 4, 2, 'left'), at('turn', 3, 2, 'left'), at('turn', 2, 2, 'left'), ...fill] },
				{ id: 'cache', type: 'redis', at: { u: 8, v: -8 } },
				{ id: 'db', type: 'postgresql', at: { u: 18, v: 0 } },
			],
			cables: [
				{ id: 'in', type: 'cable', from: 'modem', to: 'app' },
				{ id: 'look', type: 'cable', from: 'app', to: 'cache', ports: { from: 'app/0,0' } },
				{ id: 'query', type: 'cable', from: 'app', to: 'db', ports: { from: 'app/3,0' } },
				{ id: 'keep', type: 'cable', from: 'app', to: 'cache', ports: { from: 'app/6,1' } },
			],
		}) satisfies FloorRecord;
		// In line, the reply waits for the cache to keep the row. Split, one tray replies while the other fills the cache.
		const inline = run(aside([at('turn', 4, 1, 'right'), at('turn', 5, 2, 'left')]));
		const split = run(aside([at('splitter', 4, 1, 'down'), at('empty', 5, 2, 'left')]));
		expect(inline.uptime).toBeGreaterThan(90);
		expect(split.uptime).toBeGreaterThan(90);
		const shapes = new Set(split.trays.map(t => split.kinds(t.steps)));
		// The tray that came in ends at the Splitter, and the two that leave it go their own ways.
		expect(shapes).toContain('ethernet turn turn query turn turn query splitter');
		expect(shapes).toContain('splitter turn query empty');
		expect(shapes).toContain('splitter turn turn turn turn reply');
		// The fill still happens: later reads of the key are answered by the cache.
		expect(shapes).toContain('ethernet turn turn query turn turn reply');
		// One customer request, one outcome, however many trays it became.
		const replies = (r: typeof split) => r.live.world.log.length;
		expect(replies(split)).toBe(replies(inline));
		// From the database's answer to the reply leaving: shorter when the cache is filled off the reply's way.
		const afterAnswer = (r: typeof split, from: (steps: (typeof split.trays)[number]['steps']) => number | undefined) => {
			const waits = r.trays.map(t => ({ from: from(t.steps), end: t.steps.at(-1)!.end })).filter(w => w.from !== undefined);
			return waits.reduce((sum, w) => sum + w.end - w.from!, 0) / waits.length;
		};
		const direct = afterAnswer(split, steps => split.kinds(steps) === 'splitter turn turn turn turn reply' ? steps[0].start : undefined);
		const waiting = afterAnswer(inline, steps => steps.length > 7 ? steps[6].end : undefined);
		expect(direct).toBeLessThan(waiting);

		// One tray asks the database while the other waits in the Merge; they leave as one and it carries the row.
		const gather = (merge: string): FloorRecord => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 5, depth: 4 }, modules: [
					at('ethernet', 0, 2, 'right'), at('splitter', 1, 2, 'right'), at('turn', 1, 1, 'up'), at('query', 1, 0, 'up'),
					at('turn', 2, 1, 'down'), at(merge, 2, 2, 'right'), at('turn', 3, 2, 'right'), at('reply', 4, 2, 'right')] },
				{ id: 'db', type: 'postgresql', at: { u: 18, v: 0 } },
			],
			cables: [{ id: 'in', type: 'cable', from: 'modem', to: 'app' }, { id: 'query', type: 'cable', from: 'app', to: 'db' }],
		});
		// A Merge seats one request at a time: it is kept for the second tray while the database answers, so it carries fewer requests than a belt.
		const fewer = rest.classes.map(c => ({ ...c, perSecond: 12 }));
		const joined = run(gather('merge'), fewer);
		expect(joined.uptime).toBeGreaterThan(90);
		// The empty tray waits in its seat, the answered one joins it, and their two records end where the one tray's begins.
		const first = joined.trays.find(t => t.steps.at(-1)?.merge?.lane !== undefined)!;
		const seated = joined.trays.filter(t => t.end === first.end && t.steps.at(-1)?.merge?.lane !== undefined);
		const one = joined.trays.find(t => t.at === first.end && t.steps[0]?.merge?.received === 2)!;
		expect(seated.map(t => joined.kinds(t.steps)).sort()).toEqual(['splitter merge', 'splitter turn query turn merge']);
		expect(joined.kinds(one.steps)).toBe('merge turn reply');
		expect(new Set(seated.map(t => t.steps.at(-1)!.merge!.lane)).size).toBe(2);
		expect(one.initial).toBeDefined();
		// A belt in the Merge's place lets the empty tray through first: it reaches the Reply with nothing and stops there.
		expect(run(gather('turn'), fewer).trays.some(t => t.stop === 'no-value')).toBe(true);

		// A page of two stores' records needs a Call on each. With one Call it is turned away.
		const two = (second: boolean): FloorRecord => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 7, depth: 4 }, modules: [
					at('ethernet', 0, 3, 'up'), at('turn', 0, 2, 'up'), at('turn', 0, 1, 'up'), at('query', 0, 0, 'up'),
					...(second ? [at('turn', 1, 1, 'right'), at('turn', 2, 1, 'right'), at('turn', 3, 1, 'up'), at('query', 3, 0, 'up'),
						at('turn', 4, 1, 'down'), at('reply', 4, 2, 'right')] : [at('turn', 1, 1, 'down'), at('reply', 1, 2, 'right')])] },
				{ id: 'profiles', type: 'postgresql', at: { u: 8, v: -8 } },
				{ id: 'feeds', type: 'postgresql', at: { u: 18, v: 0 } },
			],
			cables: [
				{ id: 'in', type: 'cable', from: 'modem', to: 'app' },
				{ id: 'a', type: 'cable', from: 'app', to: 'profiles', ports: { from: 'app/0,0' } },
				...(second ? [{ id: 'b', type: 'cable' as const, from: 'app', to: 'feeds', ports: { from: 'app/3,0' } }] : []),
			],
		});
		const both = [{ ...rest.classes[0], sources: 2 }];
		expect(run(two(true), both).uptime).toBeGreaterThan(90);
		expect(run(two(false), both).uptime).toBe(0);

		// Trays saved apart, one of them waiting in the Merge, meet again after a restore.
		const whole: LiveFloorSetup = { ...feed, classes: fewer, start: gather('merge') };
		for (const stop of [1203.5, 1850.25]) {
			const half = LiveFloor.replay(whole, [], stop);
			const resumed = LiveFloor.restore(whole, JSON.parse(JSON.stringify(half.checkpoint())));
			resumed.advanceTo(3000);
			expect(outcome(resumed.world)).toEqual(outcome(joined.live.world));
		}
	});

	it('runs each Call\'s statement on real rows, splits endpoints at a Router, and lets the customer judge the row that comes back', () => {
		const at = (type: string, col: number, row: number, direction: 'up' | 'right' | 'down' | 'left', config?: PartConfig) =>
			({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction, ...(config ? { config } : {}) });
		const insert: Statement = { verb: 'insert', table: 'notes' }, select: Statement = { verb: 'select', table: 'notes' };
		// Ethernet, then a Router on the save endpoint: saves go up to one Call, everything else along to another. Each Call
		// answers down a belt to a Reply of its own.
		const modules = (save: Statement, load: Statement) => [
			at('ethernet', 0, 4, 'up'), at('turn', 0, 3, 'right'), at('router', 1, 3, 'right', endpointRouter('POST /notes')),
			at('turn', 1, 2, 'up'), at('turn', 1, 1, 'up'), at('query', 1, 0, 'up', { statement: save }),
			at('turn', 2, 1, 'down'), at('reply', 2, 2, 'right'),
			at('turn', 2, 3, 'right'), at('turn', 3, 3, 'right'), at('turn', 4, 3, 'right'), at('turn', 5, 3, 'up'),
			at('turn', 5, 2, 'up'), at('turn', 5, 1, 'up'), at('query', 5, 0, 'up', { statement: load }),
			at('turn', 6, 1, 'down'), at('reply', 6, 2, 'right'),
		];
		const start = (save: Statement, load: Statement, settings?: Record<string, number>): FloorRecord => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 9, v: 0 }, size: { tiles: 8, depth: 5 }, modules: modules(save, load) },
				{ id: 'db', type: 'postgresql', at: { u: 20, v: 0 }, ...(settings ? { settings } : {}) },
			],
			cables: [
				{ id: 'in', type: 'cable', from: 'modem', to: 'app' },
				{ id: 'save', type: 'cable', from: 'app', to: 'db', ports: { from: 'app/1,0' } },
				{ id: 'load', type: 'cable', from: 'app', to: 'db', ports: { from: 'app/5,0' } },
			],
		});
		const { board: _board, ...rest } = setup([{ meter: 'uptime', atLeast: 95 }]);
		const notes: LiveFloorSetup = {
			...rest, start: start(insert, select), timeline: { events: [] }, meters: { windowMs: 1000 },
			classes: [
				{ id: 'save', label: 'Saves', op: 'page', write: true, endpoint: 'POST /notes', table: 'notes', perSecond: 8, sizeMB: 0.1, hot: 0.2, keys: 32, promiseMs: 200 },
				{ id: 'load', label: 'Loads', op: 'page', endpoint: 'GET /notes/:id', table: 'notes', perSecond: 16, sizeMB: 0.1, hot: 0.2, keys: 32, promiseMs: 200 },
			],
			tables: [{ name: 'notes', key: 'id', owner: 'author', rows: 32,
				columns: [{ name: 'text', values: ['fuel', 'valve', 'nozzle', 'strut'] }, { name: 'stars', range: [1, 5] }] }],
			users: { count: 16, slots: 2 },
		};
		const run = (floor: LiveFloorSetup, until = 3000) => {
			const live = LiveFloor.open(floor);
			live.advanceTo(until);
			return live;
		};
		const uptime = (floor: LiveFloorSetup) => run(floor).world.meters.value('uptime')!;
		const good = run(notes);
		expect(good.world.meters.value('uptime')).toBeGreaterThan(95);
		// The database holds what each customer saved, in a row of their own.
		const saved = Object.entries(good.world.checkpoint().factory.storage.databases.db.records);
		expect(saved.length).toBeGreaterThan(4);
		for (const [key, record] of saved) expect(record.values).toMatchObject({ id: Number(key), author: Math.floor(Number(key) / 2) });
		// Both Calls sit on one database, and each asks only what it is set to.
		const kinds = (floor: LiveFloor) => {
			const grid = floor.world.board.nodes.find(n => n.id === 'app')!.program!.grid;
			return new Set(floor.world.traffic.walks!.filter(w => w.trace.end < 2900).map(w => w.trace.steps.map(s => grid[s.index]!.kind).join(' ')));
		};
		expect([...kinds(good)].sort()).toEqual(['ethernet turn router turn turn query turn reply', 'ethernet turn router turn turn turn turn turn turn query turn reply']);

		// A select where the save belongs answers, but nothing is saved: the customer who saved cannot accept that reply.
		const unsaved = uptime({ ...notes, start: start(select, select) });
		expect(unsaved).toBeGreaterThan(50);
		expect(unsaved).toBeLessThan(80);
		// With the two statements swapped a save is never stored and a read has no row to insert.
		expect(uptime({ ...notes, start: start(select, insert) })).toBe(0);
		// A statement for a table the database does not hold is refused.
		expect(uptime({ ...notes, start: start(insert, { verb: 'select', table: 'orders' }) })).toBeLessThan(40);
		// Selecting by the author returns that author's first row, which is the one asked for only half the time, and
		// with no index on the column every such read scans the table.
		const byAuthor: LiveFloorSetup = { ...notes, start: start(insert, { verb: 'select', table: 'notes', where: [{ field: 'author', op: '=', from: 'author' }], limit: 1 }) };
		const scanned = run(byAuthor), indexed = run({ ...byAuthor, start: start(insert, { verb: 'select', table: 'notes', where: [{ field: 'author', op: '=', from: 'author' }], limit: 1 }, { 'index:author': 1 }) });
		expect(indexed.world.meters.value('uptime')).toBeLessThan(80);
		expect(indexed.world.meters.value('uptime')).toBeGreaterThan(30);
		expect(scanned.world.meters.value('p95')!).toBeGreaterThan(indexed.world.meters.value('p95')!);
		// Conditions combine. The author's row by its own id passes both, and the condition on the key makes it a seek;
		// one that compares a column with a fixed value no row reaches returns nothing, and the customer refuses that.
		const sample: Record<string, number> = { stars: 4, author: 2 };
		expect(holds({ field: 'stars', op: '≥', value: 3 }, f => sample[f], () => undefined)).toBe(true);
		expect(holds({ field: 'author', op: '=', from: 'author' }, f => sample[f], () => 3)).toBe(false);
		const both: Statement = { verb: 'select', table: 'notes', where: [{ field: 'author', op: '=', from: 'author' }, { field: 'id', op: '=', from: 'id' }], limit: 1 };
		const exact = run({ ...notes, start: start(insert, both) });
		expect(exact.world.meters.value('uptime')).toBeGreaterThan(95);
		expect(exact.world.meters.value('p95')!).toBeLessThan(scanned.world.meters.value('p95')!);
		const never: Statement = { ...both, where: [both.where![0], { field: 'stars', op: '>', value: 5 }] };
		expect(uptime({ ...notes, start: start(insert, never) })).toBeLessThan(50);
		const asked: LiveFloorSetup = { ...notes, start: start(insert, both) };
		const midway = LiveFloor.restore(asked, JSON.parse(JSON.stringify(LiveFloor.replay(asked, [], 1407.5).checkpoint())));
		midway.advanceTo(3000);
		expect(outcome(midway.world)).toEqual(outcome(exact.world));

		// Setting a Call on a running floor takes effect at that moment, and the attempt replays from its journal.
		const fixed = LiveFloor.open({ ...notes, start: start(select, select) });
		fixed.advanceTo(1000);
		expect(fixed.configure('app', 'app/1,0', { statement: insert })).toBeUndefined();
		expect(fixed.configure('app', 'app/9,9', { statement: insert })).toBe('No such module');
		fixed.advanceTo(3000);
		expect(fixed.world.meters.value('uptime')).toBeGreaterThan(95);
		const replayed = LiveFloor.replay({ ...notes, start: start(select, select) }, fixed.journal, 3000);
		expect(outcome(replayed.world)).toEqual(outcome(fixed.world));
		expect(replayed.floor.toRecord()).toEqual(fixed.floor.toRecord());

		// What the customers remember is saved with the run.
		const half = LiveFloor.replay(notes, [], 1203.5);
		const resumed = LiveFloor.restore(notes, JSON.parse(JSON.stringify(half.checkpoint())));
		resumed.advanceTo(3000);
		expect(outcome(resumed.world)).toEqual(outcome(good.world));
		expect(resumed.world.checkpoint().factory.users).toEqual(good.world.checkpoint().factory.users);
	});
	it('keeps a copy of a table with a trigger: a snapshot of the rows already saved, then every change as an UPSERT', () => {
		const at = (type: string, col: number, row: number, direction: 'up' | 'right' | 'down' | 'left', config?: PartConfig) =>
			({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction, ...(config ? { config } : {}) });
		const modules = [
			at('ethernet', 0, 4, 'up'), at('turn', 0, 3, 'right'), at('router', 1, 3, 'right', endpointRouter('POST /notes')),
			at('turn', 1, 2, 'up'), at('turn', 1, 1, 'up'), at('query', 1, 0, 'up', { statement: { verb: 'insert', table: 'notes' } }),
			at('turn', 2, 1, 'down'), at('reply', 2, 2, 'right'),
			at('turn', 2, 3, 'right'), at('turn', 3, 3, 'right'), at('turn', 4, 3, 'right'), at('turn', 5, 3, 'up'),
			at('turn', 5, 2, 'up'), at('turn', 5, 1, 'up'), at('query', 5, 0, 'up', { statement: { verb: 'select', table: 'notes' } }),
			at('turn', 6, 1, 'down'), at('reply', 6, 2, 'right'),
		];
		// Saves go to the writer and loads to a read-only copy. Only a trigger carries the saves across.
		const start = (trigger: boolean): FloorRecord => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 9, v: 0 }, size: { tiles: 8, depth: 5 }, modules },
				{ id: 'db', type: 'postgresql', at: { u: 20, v: 0 } },
				{ id: 'copy', type: 'postgresql', at: { u: 20, v: 7 }, settings: { readOnly: 1 } },
				...(trigger ? [{ id: 'trigger', type: 'trigger', at: { u: 25, v: 4 } }] : []),
			],
			cables: [
				{ id: 'in', type: 'cable', from: 'modem', to: 'app' },
				{ id: 'save', type: 'cable', from: 'app', to: 'db', ports: { from: 'app/1,0' } },
				{ id: 'load', type: 'cable', from: 'app', to: 'copy', ports: { from: 'app/5,0' } },
				...(trigger ? [{ id: 'events', type: 'cable', from: 'db', to: 'trigger' }, { id: 'apply', type: 'cable', from: 'trigger', to: 'copy' }] : []),
			],
		});
		const { board: _board, ...rest } = setup([{ meter: 'uptime', atLeast: 95 }]);
		const notes: LiveFloorSetup = {
			...rest, start: start(true), timeline: { events: [] }, meters: { windowMs: 1000 },
			classes: [
				{ id: 'save', label: 'Saves', op: 'page', write: true, endpoint: 'POST /notes', table: 'notes', perSecond: 8, sizeMB: 0.1, hot: 0, keys: 32, promiseMs: 200 },
				{ id: 'load', label: 'Loads', op: 'page', endpoint: 'GET /notes/:id', table: 'notes', perSecond: 16, sizeMB: 0.1, hot: 0, keys: 32, promiseMs: 200 },
			],
			tables: [{ name: 'notes', key: 'id', owner: 'author', rows: 32, columns: [{ name: 'text', values: ['fuel', 'valve', 'nozzle', 'strut'] }] }],
			users: { count: 16, slots: 2 },
		};
		const rows = (live: LiveFloor, id: string) => live.world.checkpoint().factory.storage.databases[id]?.records ?? {};
		// The copy holds what the writer holds, short of a change still on its way.
		const caughtUp = (live: LiveFloor) => {
			const db = rows(live, 'db'), copy = rows(live, 'copy');
			const behind = Object.keys(db).filter(key => JSON.stringify(copy[Number(key)]) !== JSON.stringify(db[Number(key)]));
			return behind.length <= 1 && Object.keys(copy).every(key => Number(key) in db);
		};
		const kept = LiveFloor.open(notes);
		kept.advanceTo(4000);
		expect(kept.world.meters.value('uptime')).toBeGreaterThan(95);
		expect(caughtUp(kept)).toBe(true);
		// The copy refuses saves of its own.
		const wrongWay = LiveFloor.open({ ...notes, start: { ...start(true), cables: start(true).cables.map(c => c.id === 'save' ? { ...c, to: 'copy' } : c.id === 'load' ? { ...c, to: 'db' } : c) } });
		wrongWay.advanceTo(2000);
		expect(wrongWay.world.snapshot().problems.some(p => p.reason === 'PostgreSQL is read-only.')).toBe(true);

		// Without the trigger the copy keeps the rows as they started: a customer reading back a save sees the old row.
		const apart = LiveFloor.open({ ...notes, start: start(false) });
		apart.advanceTo(4000);
		expect(apart.world.meters.value('uptime')).toBeLessThan(90);
		expect(apart.world.meters.value('wrong')).toBeGreaterThan(0);
		expect(rows(apart, 'copy')).toEqual({});
		// A trigger cabled later first sends a snapshot of what the writer already holds, so the copy catches up.
		const late = LiveFloor.open({ ...notes, start: start(false) });
		late.advanceTo(2000);
		const before = Object.keys(rows(late, 'db')).length;
		late.place('trigger', { u: 25, v: 4 }, { id: 'trigger' });
		late.run({ kind: 'connect', id: 'events', from: 'db', to: 'trigger', type: 'cable' });
		late.run({ kind: 'connect', id: 'apply', from: 'trigger', to: 'copy', type: 'cable' });
		late.advanceTo(2010);
		expect(Object.keys(rows(late, 'copy')).length).toBe(0);
		late.advanceTo(3050);
		expect(Object.keys(rows(late, 'copy')).length).toBeGreaterThanOrEqual(before);
		late.advanceTo(5000);
		expect(caughtUp(late)).toBe(true);
		expect(late.world.meters.value('uptime')).toBeGreaterThan(95);

		// Two databases that copy each other settle: an UPSERT of a version already there changes nothing and raises nothing.
		const ring = LiveFloor.open({ ...notes, start: { ...start(true), buildings: [...start(true).buildings, { id: 'back', type: 'trigger', at: { u: 15, v: 8 } }],
			cables: [...start(true).cables, { id: 'events-back', type: 'cable', from: 'copy', to: 'back' }, { id: 'apply-back', type: 'cable', from: 'back', to: 'db' }] } });
		ring.advanceTo(3000);
		expect(caughtUp(ring)).toBe(true);
		const one = LiveFloor.open(notes);
		one.advanceTo(3000);
		expect(ring.world.traffic.legs.length).toBeLessThan(one.world.traffic.legs.length * 1.5);

		// What a trigger remembers about its snapshots is saved with the run.
		const half = LiveFloor.replay(notes, [], 1203.5);
		const resumed = LiveFloor.restore(notes, JSON.parse(JSON.stringify(half.checkpoint())));
		resumed.advanceTo(4000);
		expect(outcome(resumed.world)).toEqual(outcome(kept.world));
		expect(rows(resumed, 'copy')).toEqual(rows(kept, 'copy'));
	});

	it('fills a cache only by what modules and triggers do: a miss leaves by the failed lift, a Router tells it from other failures, and a DELETE or a trigger keeps it fresh', () => {
		const at = (host: string) => (type: string, col: number, row: number, direction: 'up' | 'right' | 'down' | 'left', config?: PartConfig) =>
			({ id: host + '/' + col + ',' + row, type, cell: { col, row }, direction, ...(config ? { config } : {}) });
		const insert: Statement = { verb: 'insert', table: 'notes' }, select: Statement = { verb: 'select', table: 'notes' };
		const drop: Statement = { verb: 'delete', table: 'notes' }, keep: Statement = { verb: 'apply', table: 'notes' };
		// The Router's left outlet, 1, takes what passes its conditions, and the rest goes straight on out of outlet 2.
		const missesOnly: RouteRules = { 1: [{ field: 'result', op: '=', value: 'miss' }] };
		const anyFailure: RouteRules = { 1: [{ field: 'result', op: '≠', value: 'ok' }] };
		// Saves: INSERT into the database, then DELETE the cached copy, then the Reply. `invalidate` false leaves the DELETE out.
		const writer = (invalidate: boolean) => {
			const w = at('writer');
			return [w('ethernet', 0, 3, 'up'), w('turn', 0, 2, 'up'), w('turn', 0, 1, 'up'), w('query', 0, 0, 'up', { statement: insert }),
				...(invalidate
					? [w('turn', 1, 1, 'right'), w('turn', 2, 1, 'right'), w('turn', 3, 1, 'up'), w('query', 3, 0, 'up', { statement: drop }),
						w('turn', 4, 1, 'down'), w('turn', 4, 2, 'down'), w('reply', 4, 3, 'right')]
					: [w('turn', 1, 1, 'down'), w('turn', 1, 2, 'down'), w('reply', 1, 3, 'right')])];
		};
		// Loads: SELECT from the cache. A hit goes down to the Reply. A failure leaves by the failed lift into a Router: what its
		// rules send left goes on to SELECT from the database and UPSERT the row into the cache, then to the Reply; the rest
		// goes straight down to the Reply with nothing to send. `fill` false leaves the UPSERT out.
		const reader = (routes: RouteRules, fill = true) => {
			const r = at('reader');
			return [r('ethernet', 0, 3, 'up'), r('turn', 0, 2, 'up'), r('turn', 0, 1, 'up'), r('query', 0, 0, 'up', { statement: select }),
				r('turn', 1, 1, 'down'), r('turn', 1, 2, 'down'), r('reply', 1, 3, 'right'),
				r('router', 2, 1, 'down', { routes }), r('turn', 3, 1, 'up'), r('query', 3, 0, 'up', { statement: select }),
				...(fill ? [r('turn', 4, 1, 'right'), r('turn', 5, 1, 'right'), r('query', 6, 1, 'right', { statement: keep }), r('turn', 5, 2, 'left')]
					: [r('turn', 4, 1, 'down'), r('turn', 4, 2, 'left')]),
				...(fill ? [r('turn', 4, 2, 'left')] : []), r('turn', 3, 2, 'left'), r('turn', 2, 2, 'left')];
		};
		// A plain reader that asks the database alone.
		const direct = () => servingLayout('reader', 4, 4, select);
		const start = (o: { invalidate?: boolean; routes?: RouteRules; fill?: boolean; plain?: boolean; trigger?: boolean; db?: number; entries?: number } = {}): FloorRecord => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'edge', type: 'router', at: { u: 5, v: 0 }, config: { routes: { writer: [{ field: 'endpoint', op: '=', value: 'POST /notes' }] } } },
				{ id: 'writer', type: 'nodejs', at: { u: 10, v: -8 }, size: { tiles: 6, depth: 4 }, settings: { level: 4 }, modules: writer(o.invalidate ?? true) },
				{ id: 'reader', type: 'nodejs', at: { u: 10, v: 2 }, size: o.plain ? { tiles: 4, depth: 4 } : { tiles: 7, depth: 4 }, settings: { level: 4 },
					modules: o.plain ? direct() : reader(o.routes ?? missesOnly, o.fill ?? true) },
				{ id: 'db', type: 'postgresql', at: { u: 24, v: -4 }, settings: { level: o.db ?? 4 } },
				{ id: 'redis', type: 'redis', at: { u: 24, v: 6 }, settings: { level: 2, ...(o.entries ? { entries: o.entries } : {}) } },
				...(o.trigger ? [{ id: 'cdc', type: 'trigger', at: { u: 30, v: 0 } }] : []),
			],
			cables: [
				{ id: 'in', type: 'cable', from: 'modem', to: 'edge' },
				{ id: 'to-writer', type: 'cable', from: 'edge', to: 'writer' }, { id: 'to-reader', type: 'cable', from: 'edge', to: 'reader' },
				{ id: 'w-save', type: 'cable', from: 'writer', to: 'db', ports: { from: 'writer/0,0' } },
				...(o.invalidate ?? true ? [{ id: 'w-drop', type: 'cable' as const, from: 'writer', to: 'redis', ports: { from: 'writer/3,0' } }] : []),
				...(o.plain ? [{ id: 'r-db', type: 'cable' as const, from: 'reader', to: 'db', ports: { from: 'reader/0,0' } }] : [
					{ id: 'r-look', type: 'cable' as const, from: 'reader', to: 'redis', ports: { from: 'reader/0,0' } },
					{ id: 'r-db', type: 'cable' as const, from: 'reader', to: 'db', ports: { from: 'reader/3,0' } },
					...(o.fill ?? true ? [{ id: 'r-keep', type: 'cable' as const, from: 'reader', to: 'redis', ports: { from: 'reader/6,1' } }] : [])]),
				...(o.trigger ? [{ id: 'events', type: 'cable' as const, from: 'db', to: 'cdc' }, { id: 'apply', type: 'cable' as const, from: 'cdc', to: 'redis' }] : []),
			],
		});
		const { board: _board, ...rest } = setup([{ meter: 'uptime', atLeast: 95 }]);
		const notes = (o: Parameters<typeof start>[0] = {}, loads = 40, rows = 32): LiveFloorSetup => ({
			...rest, start: start(o), timeline: { events: [] }, meters: { windowMs: 1000 },
			classes: [
				{ id: 'save', label: 'Saves', op: 'page', write: true, endpoint: 'POST /notes', table: 'notes', perSecond: 4, sizeMB: 0.1, hot: 0, keys: rows, promiseMs: 300 },
				{ id: 'load', label: 'Loads', op: 'page', endpoint: 'GET /notes/:id', table: 'notes', perSecond: loads, sizeMB: 0.1, hot: 0, keys: rows, promiseMs: 300 },
			],
			tables: [{ name: 'notes', key: 'id', owner: 'author', rows, columns: [{ name: 'text', values: ['fuel', 'valve', 'nozzle', 'strut'] }] }],
			users: { count: rows / 2, slots: 2 },
		});
		const run = (floor: LiveFloorSetup, until = 5000) => { const live = LiveFloor.open(floor); live.advanceTo(until); return live; };
		const reads = (live: LiveFloor, id: string) => live.world.traffic.stays.filter(stay => stay.node === id).length;
		const kinds = (live: LiveFloor) => {
			const grid = live.world.board.nodes.find(n => n.id === 'reader')!.program!.grid;
			return live.world.traffic.walks!.filter(w => w.node === 'reader' && w.trace.end < 4900).map(w => w.trace.steps.map(s => grid[s.index]!.kind).join(' '));
		};

		// Cache-aside built from modules: cold keys take the long way once, then the cache answers them. Every save drops the
		// cached copy, so customers reading back their save get it.
		const aside = run(notes());
		expect(aside.world.meters.value('uptime')).toBeGreaterThan(95);
		expect(aside.world.meters.value('wrong')).toBe(0);
		const walks = kinds(aside);
		expect(walks).toContain('ethernet turn turn query turn turn reply');
		expect(walks).toContain('ethernet turn turn query router turn query turn turn query turn turn turn turn turn reply');
		// Redis never asks the database: every database read came from a Query cabled to it.
		expect(aside.world.traffic.legs.some(l => l.from === 'redis' && l.to === 'db')).toBe(false);

		// Without the DELETE, a save leaves the old copy in the cache and a customer reading it back sees the old row.
		const stale = run(notes({ invalidate: false }));
		expect(stale.world.meters.value('wrong')).toBeGreaterThan(0);
		// A trigger on the database's event cable UPSERTs each saved row into the cache instead, and the copy stays fresh.
		const cdc = run(notes({ invalidate: false, trigger: true }));
		expect(cdc.world.meters.value('wrong')).toBe(0);
		expect(cdc.world.meters.value('uptime')).toBeGreaterThan(95);
		// Without the UPSERT nothing is ever kept: every read misses and goes on to the database.
		const forgetful = run(notes({ fill: false }));
		expect(kinds(forgetful).some(w => w === 'ethernet turn turn query turn turn reply')).toBe(false);
		expect(reads(forgetful, 'db')).toBeGreaterThan(reads(aside, 'db') * 3);

		// While Redis is down its Query fails as `down`, not as a miss: a Router that sends misses only lets those reads fail,
		// and one that sends every failure on to the database keeps them answered.
		const outage = { events: [{ at: 2000, event: { kind: 'outage' as const, target: 'redis', forMs: 1500 } }] };
		const strict = run({ ...notes({ invalidate: false }), timeline: outage }, 3200);
		const fallback = run({ ...notes({ invalidate: false, routes: anyFailure }), timeline: outage }, 3200);
		const failedReads = (live: LiveFloor) => live.world.snapshot().problems.filter(p => p.reason.startsWith('Reply has no receipt or copy.')).length;
		expect(failedReads(strict)).toBeGreaterThan(0);
		expect(failedReads(fallback)).toBe(0);

		// The trade, both ways. A database at one tier cannot carry the reads on its own; the cache takes most of them off it.
		const busy = (o: Parameters<typeof start>[0]) => run(notes({ ...o, db: 1 }, 90));
		expect(busy({ plain: true }).world.meters.value('uptime')).toBeLessThan(80);
		expect(busy({}).world.meters.value('uptime')).toBeGreaterThan(95);
		// With far more rows than the cache holds, nearly every read misses and takes the long way: an idle database answers sooner alone.
		const wide = (o: Parameters<typeof start>[0]) => run(notes({ ...o, entries: 8 }, 20, 256));
		expect(wide({ plain: true }).world.meters.value('p95')!).toBeLessThan(wide({}).world.meters.value('p95')!);

		// A cache's copies and a tray between two Queries are saved with the run.
		const whole = notes();
		const half = LiveFloor.restore(whole, JSON.parse(JSON.stringify(LiveFloor.replay(whole, [], 2203.5).checkpoint())));
		half.advanceTo(5000);
		expect(outcome(half.world)).toEqual(outcome(aside.world));
	});

	it('runs a cron: every few seconds it sends its statement to the databases it is cabled to', () => {
		const { board: _board, ...rest } = setup([{ meter: 'uptime', atLeast: 95 }]);
		const floor = (every: number): LiveFloorSetup => ({
			...rest, timeline: { events: [] }, classes: [],
			tables: [{ name: 'ticks', key: 'id', rows: 32, columns: [] }],
			start: {
				buildings: [
					{ id: 'cron', type: 'cron', at: { u: 0, v: 0 }, settings: { every }, config: { statement: { verb: 'insert', table: 'ticks' } } },
					{ id: 'db', type: 'postgresql', at: { u: 6, v: 0 } },
				],
				cables: [{ id: 'jobs', type: 'cable', from: 'cron', to: 'db' }],
			},
		});
		const saved = (live: LiveFloor) => Object.keys(live.world.checkpoint().factory.storage.databases.db?.records ?? {}).map(Number);
		const each = LiveFloor.open(floor(1));
		each.advanceTo(3500);
		expect(saved(each)).toEqual([1, 2, 3, 4]);
		const slow = LiveFloor.open(floor(2));
		slow.advanceTo(4500);
		expect(saved(slow)).toEqual([1, 2, 3]);
		// A cron set to nothing sends nothing.
		expect(slow.configure(undefined, 'cron', {})).toBeUndefined();
		slow.advanceTo(8500);
		expect(saved(slow)).toEqual([1, 2, 3]);
	});

	it('hears events over event cables: a health check notices power lost and back, and a cache reports the keys it drops', () => {
		const { board: _board, ...rest } = setup([{ meter: 'uptime', atLeast: 95 }]);
		const floor = (on: 'down' | 'up'): LiveFloorSetup => ({
			...rest, classes: [],
			timeline: { events: [{ at: 1500, event: { kind: 'outage', target: 'app', forMs: 1000 } }] },
			tables: [{ name: 'alerts', key: 'id', rows: 32, columns: [] }],
			start: {
				buildings: [
					{ id: 'app', type: 'nodejs', at: { u: 0, v: 0 } },
					{ id: 'watch', type: 'trigger', at: { u: 6, v: 0 }, config: { on, statement: { verb: 'insert', table: 'alerts' } } },
					{ id: 'db', type: 'postgresql', at: { u: 12, v: 0 } },
				],
				// An event cable plugs into the platform's frame: it needs no In or Call.
				cables: [{ id: 'events', type: 'cable', from: 'app', to: 'watch' }, { id: 'alerts', type: 'cable', from: 'watch', to: 'db' }],
			},
		});
		const saved = (live: LiveFloor) => Object.keys(live.world.checkpoint().factory.storage.databases.db?.records ?? {}).map(Number);
		const down = LiveFloor.open(floor('down'));
		down.advanceTo(1900);
		expect(saved(down)).toEqual([]);
		down.advanceTo(5000);
		// One alert when the platform went dark, none when it came back.
		expect(saved(down)).toEqual([1]);
		const back = LiveFloor.open(floor('up'));
		back.advanceTo(2900);
		expect(saved(back)).toEqual([]);
		back.advanceTo(5000);
		expect(saved(back)).toEqual([1]);
		// The event cable carries no requests: the platform sends nothing to the trigger.
		expect(down.world.board.links.find(([from, to]) => from === 'app' && to === 'watch')).toBeDefined();

		// What the trigger last saw is saved with the run, so a restore in the middle of the outage still fires once.
		const notes = floor('down');
		const half = LiveFloor.replay(notes, [], 1800);
		const resumed = LiveFloor.restore(notes, JSON.parse(JSON.stringify(half.checkpoint())));
		resumed.advanceTo(5000);
		expect(saved(resumed)).toEqual([1]);

		// A cache reports a copy it discards because it went stale, and the oldest one it drops to make room.
		const items = new Map<string, { expires: number }>(), dropped: string[] = [];
		const report = (key: string, why: string) => dropped.push(why + ' ' + key);
		fill(items, 'parts/1', { expires: 100 }, 0, 2, report);
		fill(items, 'parts/2', { expires: 900 }, 0, 2, report);
		fill(items, 'parts/3', { expires: 900 }, 200, 2, report);
		fill(items, 'parts/4', { expires: 900 }, 300, 2, report);
		expect(dropped).toEqual(['expired parts/1', 'evicted parts/2']);
	});

	it('routes by each outlet\'s conditions: a data router by statement verb, a Router building by endpoint, the same conditions in turn, the rest to the outlets with none', () => {
		const { board: _board, ...rest } = setup([{ meter: 'uptime', atLeast: 95 }]);
		const verb = (value: string) => [{ field: 'verb', op: '=' as const, value }];
		const data = (routes?: RouteRules): LiveFloorSetup => ({
			...rest, timeline: { events: [] }, classes: [],
			tables: [{ name: 'ticks', key: 'id', rows: 32, columns: [] }],
			start: {
				buildings: [
					{ id: 'cron', type: 'cron', at: { u: 0, v: 0 }, config: { statement: { verb: 'insert', table: 'ticks' } } },
					{ id: 'router', type: 'pgpool', at: { u: 6, v: 0 }, ...(routes ? { config: { routes } } : {}) },
					{ id: 'db', type: 'postgresql', at: { u: 12, v: -4 } },
					{ id: 'copy', type: 'postgresql', at: { u: 12, v: 4 }, settings: { readOnly: 1 } },
				],
				cables: [{ id: 'c1', type: 'cable', from: 'cron', to: 'router' }, { id: 'c2', type: 'cable', from: 'router', to: 'db' },
					{ id: 'c3', type: 'cable', from: 'router', to: 'copy' }],
			},
		});
		const saved = (live: LiveFloor, id: string) => Object.keys(live.world.checkpoint().factory.storage.databases[id]?.records ?? {}).length;
		const run = (routes?: RouteRules) => {
			const live = LiveFloor.open(data(routes));
			live.advanceTo(5500);
			return saved(live, 'db');
		};
		// Without a condition the router sends each INSERT to the next database: the read-only copy refuses its share.
		const spread = LiveFloor.open(data());
		spread.advanceTo(5500);
		expect(saved(spread, 'db')).toBe(3);
		expect(saved(spread, 'copy')).toBe(0);
		expect(run({ db: verb('insert'), copy: verb('select') })).toBe(6);
		// Two outlets with the same conditions share those queries in turn.
		expect(run({ db: verb('insert'), copy: verb('insert') })).toBe(3);
		// An outlet with no conditions takes the rest: the INSERTs no outlet's conditions hold for.
		expect(run({ copy: verb('select') })).toBe(6);
		// With conditions on every outlet and none that holds, the query has nowhere to go.
		expect(run({ db: verb('select'), copy: verb('select') })).toBe(0);
		// Conditions left on a building the router is not cabled to are ignored.
		expect(run({ elsewhere: verb('insert') })).toBe(3);

		const web = (routes?: RouteRules, type = 'router'): LiveFloorSetup => ({
			...rest, timeline: { events: [] }, classes: [],
			start: {
				buildings: [
					{ id: 'cron', type: 'cron', at: { u: 0, v: 0 }, config: { endpoint: 'POST /reports' } },
					{ id: 'lb', type, at: { u: 6, v: 0 }, ...(routes ? { config: { routes } } : {}) },
					{ id: 'app1', type: 'nodejs', at: { u: 12, v: -6 }, modules: [{ id: 'in1', type: 'ethernet', cell: { col: 0, row: 3 }, direction: 'up' }] },
					{ id: 'app2', type: 'nodejs', at: { u: 12, v: 6 }, modules: [{ id: 'in2', type: 'ethernet', cell: { col: 0, row: 3 }, direction: 'up' }] },
				],
				cables: [{ id: 'w1', type: 'cable', from: 'cron', to: 'lb' }, { id: 'w2', type: 'cable', from: 'lb', to: 'app1' }, { id: 'w3', type: 'cable', from: 'lb', to: 'app2' }],
			},
		});
		const reached = (live: LiveFloor) => [...new Set(live.world.traffic.legs.filter(l => l.from === 'lb').map(l => l.to))].sort();
		const turns = LiveFloor.open(web());
		turns.advanceTo(4500);
		expect(reached(turns)).toEqual(['app1', 'app2']);
		const reports = (to: string[], endpoint = 'POST /reports'): RouteRules => Object.fromEntries(to.map(id => [id, [{ field: 'endpoint', op: '=' as const, value: endpoint }]]));
		const pinned = LiveFloor.open(web(reports(['app2'])));
		pinned.advanceTo(4500);
		expect(reached(pinned)).toEqual(['app2']);
		// A request that passes no outlet's conditions is the rest: it goes to the machine with none.
		const other = LiveFloor.open(web(reports(['app2'], 'GET /elsewhere')));
		other.advanceTo(4500);
		expect(reached(other)).toEqual(['app1']);
		// Both machines with the same conditions take the requests in turn.
		const shared = LiveFloor.open(web(reports(['app1', 'app2'])));
		shared.advanceTo(4500);
		expect(reached(shared)).toEqual(['app1', 'app2']);
		// A load balancer takes no rules: it sends every request to each machine in turn.
		const balanced = LiveFloor.open(web(reports(['app2']), 'nginx'));
		balanced.advanceTo(4500);
		expect(reached(balanced)).toEqual(['app1', 'app2']);
		// Saved between two requests, the Router building goes on with the same turn.
		const setupPinned = web(reports(['app2']));
		const half = LiveFloor.replay(setupPinned, [], 2203.5);
		const resumed = LiveFloor.restore(setupPinned, JSON.parse(JSON.stringify(half.checkpoint())));
		resumed.advanceTo(4500);
		expect(outcome(resumed.world)).toEqual(outcome(pinned.world));
	});
	it('sends trays out of a Router module\'s outlets on its left, straight on and on its right in turn, skips an outlet with no belt, and resumes the turn after a save', () => {
		const at = (type: string, col: number, row: number, direction: 'up' | 'right' | 'down' | 'left', config?: PartConfig) =>
			({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction, ...(config ? { config } : {}) });
		// Ethernet, a belt, then a 2-cell Router facing right: outlet 1 leaves its first cell up (its left), outlet 2 its
		// second cell up, outlet 3 straight on out of the second cell. A Reply stands at each of those outlets.
		const layout = (middle = true) => [
			at('ethernet', 0, 3, 'up'), at('turn', 0, 2, 'right'), at('router', 1, 2, 'right', { length: 2 }),
			at('reply', 1, 1, 'up'), ...(middle ? [at('reply', 2, 1, 'up')] : []), at('reply', 3, 2, 'right'),
		];
		const { board: _board, ...rest } = setup();
		const floorSetup = (modules: ReturnType<typeof layout>): LiveFloorSetup => ({
			...rest, timeline: { events: [] },
			start: {
				buildings: [
					{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
					{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 4, depth: 4 }, modules },
				],
				cables: [{ id: 'in', type: 'cable', from: 'modem', to: 'app' }],
			},
		});
		const outlets = (live: LiveFloor) => {
			const grid = live.world.board.nodes.find(n => n.id === 'app')!.program!.grid;
			const counts = new Map<number, number>();
			for (const { trace } of live.world.traffic.walks!) {
				const last = trace.steps.at(-1)!.index;
				if (grid[last]?.kind === 'reply') counts.set(last, (counts.get(last) ?? 0) + 1);
			}
			return [...counts.entries()].sort((a, b) => a[0] - b[0]).map(([, n]) => n);
		};
		const all = LiveFloor.open(floorSetup(layout()));
		all.advanceTo(2000);
		const spread = outlets(all);
		expect(spread).toHaveLength(3);
		expect(Math.max(...spread) - Math.min(...spread)).toBeLessThanOrEqual(1);
		// Without a module at outlet 2 the Router takes outlets 1 and 3 in turn.
		const skipping = LiveFloor.open(floorSetup(layout(false)));
		skipping.advanceTo(2000);
		const two = outlets(skipping);
		expect(two).toHaveLength(2);
		expect(Math.abs(two[0] - two[1])).toBeLessThanOrEqual(1);
		const every = [{ field: 'verb', op: '≠' as const, value: 'delete' }];
		const ruled = (routes: RouteRules, middle = true) => {
			const live = LiveFloor.open(floorSetup(layout(middle).map(m => m.type === 'router' ? { ...m, config: { length: 2, routes } } : m)));
			live.advanceTo(2000);
			return outlets(live);
		};
		// Conditions on outlet 3 that every tray passes send them all out of it.
		expect(ruled({ 3: every })).toHaveLength(1);
		// The same conditions on outlets 1 and 3 share the trays in turn, and outlet 2, with none, is left the rest: nothing.
		const shared = ruled({ 1: every, 3: every });
		expect(shared).toHaveLength(2);
		expect(Math.abs(shared[0] - shared[1])).toBeLessThanOrEqual(1);
		// A tray that passes the conditions of an outlet with no belt stops at the Router: it does not spill to the rest.
		expect(ruled({ 2: every }, false)).toHaveLength(0);
		// A Router turns trays out of its right side as well: outlet 4 leaves its first cell down and outlet 5 its second.
		const around = [...layout(), at('reply', 1, 3, 'down'), at('reply', 2, 3, 'down')];
		const wide = LiveFloor.open(floorSetup(around));
		wide.advanceTo(2000);
		const five = outlets(wide);
		expect(five).toHaveLength(5);
		expect(Math.max(...five) - Math.min(...five)).toBeLessThanOrEqual(1);
		const right = LiveFloor.open(floorSetup(around.map(m => m.type === 'router' ? { ...m, config: { length: 2, routes: { 5: every } } } : m)));
		right.advanceTo(2000);
		const grid = right.world.board.nodes.find(n => n.id === 'app')!.program!.grid;
		const ends = new Set(right.world.traffic.walks!.map(w => w.trace.steps.at(-1)!.index).filter(index => grid[index]?.kind === 'reply'));
		expect([...ends]).toEqual([3 * 4 + 2]);
		// A tray saved mid-Router goes on, and the turn is the same after it.
		const whole = floorSetup(layout());
		const half = LiveFloor.replay(whole, [], 1003.5);
		const resumed = LiveFloor.restore(whole, JSON.parse(JSON.stringify(half.checkpoint())));
		resumed.advanceTo(2000);
		expect(outcome(resumed.world)).toEqual(outcome(all.world));
	});

	it('runs a platform as a factory: a tray takes the travel and work of each module in turn, one tray to a module, and CPU speed quickens the deck alone', () => {
		const at = (type: string, col: number, row: number) => ({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction: 'right' as const });
		// An Ethernet, `belts` belts and a Reply in a row.
		const row = (belts: number) => [at('ethernet', 0, 1), ...Array.from({ length: belts }, (_, i) => at('turn', i + 1, 1)), at('empty', belts + 1, 1)];
		const { board: _board, ...rest } = setup();
		const floor = (belts: number, perSecond: number, o: { level?: number; far?: boolean } = {}): LiveFloorSetup => ({
			...rest, timeline: { events: [] }, classes: [{ ...rest.classes[0], perSecond }],
			start: {
				buildings: [
					{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
					{ id: 'app', type: 'nodejs', at: o.far ? { u: 30, v: -14 } : { u: 8, v: 0 }, size: { tiles: belts + 2, depth: 3 }, modules: row(belts),
						...(o.level ? { settings: { level: o.level } } : {}) },
				],
				cables: [{ id: 'in', type: 'cable', from: 'modem', to: 'app' }],
			},
		});
		const play = (setup: LiveFloorSetup, until: number) => {
			const live = LiveFloor.open(setup);
			live.advanceTo(until);
			return live;
		};
		const trays = (live: LiveFloor) => live.world.traffic.walks!.map(w => w.trace).filter(t => Number.isFinite(t.end));
		const times = (live: LiveFloor) => trays(live).map(t => t.steps.map(s => [s.index, s.arrive, s.start, s.moved, s.worked, s.end]));
		const hop = (live: LiveFloor) => { const leg = live.world.traffic.legs.find(l => l.cable === 'modem>app' && !l.reply)!; return leg.t1 - leg.t0; };
		// A tray nothing was in the way of: every module took it the moment it asked.
		const clear = (live: LiveFloor) => trays(live).find(t => t.steps.every(s => s.start === s.arrive))!;
		const crossing = (live: LiveFloor) => { const t = clear(live); return t.steps.at(-1)!.worked - t.steps[0].start; };

		// The Ethernet lifts the tray (4 ms), each belt carries it one tile (4 ms), and the Reply takes it in and lowers it (4 + 4 ms).
		const three = play(floor(3, 5), 1500), six = play(floor(6, 5), 1500);
		expect(crossing(three)).toBeCloseTo(4 + 3 * 4 + 8, 6);
		// A longer belt takes longer: three more tiles, 12 ms more.
		expect(crossing(six) - crossing(three)).toBeCloseTo(12, 6);
		const belt = clear(three).steps[2];
		expect([belt.moved - belt.start, belt.worked - belt.moved]).toEqual([4, 0]);

		// CPU speed 2 halves every time on the platform, and the cable to it takes as long as before.
		const fast = play(floor(3, 5, { level: 2 }), 1500);
		expect(crossing(fast)).toBeCloseTo(crossing(three) / 2, 6);
		expect(hop(fast)).toBe(hop(three));

		// A platform is as busy as its busiest module: the Reply holds each tray 8 ms, so 50 a second fill it two fifths
		// of the time, and CPU speed 2 half of that. The reading resumes from a save.
		const mean = (setup: LiveFloorSetup, saveAt?: number) => {
			const live = saveAt ? LiveFloor.restore(setup, JSON.parse(JSON.stringify(LiveFloor.replay(setup, [], saveAt).checkpoint()))) : LiveFloor.open(setup);
			const read: number[] = [];
			for (let t = 1250; t <= 4000; t += 50) {
				live.advanceTo(t);
				read.push(live.world.engine.utilization('app'));
			}
			return { read, mean: read.reduce((a, b) => a + b, 0) / read.length };
		};
		const steady = mean(floor(3, 50));
		expect(steady.mean).toBeGreaterThan(0.33);
		expect(steady.mean).toBeLessThan(0.47);
		expect(mean(floor(3, 50, { level: 2 })).mean / steady.mean).toBeCloseTo(0.5, 1);
		expect(mean(floor(3, 50), 1203.5).read).toEqual(steady.read);

		// More requests than the Reply can lower: trays follow one another a module apart and back up to the Ethernet's buffer.
		const busy = play(floor(3, 400), 4000);
		const stays = new Map<number, { start: number; end: number }[]>();
		for (const t of trays(busy)) for (const s of t.steps) {
			// A tray turned away from the buffer was never on the Ethernet.
			if (s.end === s.start) continue;
			const list = stays.get(s.index) ?? [];
			list.push({ start: s.start, end: s.end });
			stays.set(s.index, list);
		}
		let together = 0;
		for (const list of stays.values()) {
			list.sort((a, b) => a.start - b.start);
			// No module ever holds two trays: each takes its next tray as the last one leaves.
			for (let i = 1; i < list.length; i++) expect(list[i].start).toBeGreaterThanOrEqual(list[i - 1].end);
		}
		const order = trays(busy).sort((a, b) => a.steps[0].start - b.steps[0].start);
		for (let i = 1; i < order.length; i++) if (order[i].steps[0].start < order[i - 1].end) together++;
		expect(together).toBeGreaterThan(100);
		// A Query takes longer over a tray than the Ethernet takes to raise the next: trays rest on the belts behind it.
		const asks: LiveFloorSetup = { ...floor(0, 150), start: {
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 4, depth: 4 }, modules: [
					{ ...at('ethernet', 0, 3), direction: 'up' }, { ...at('turn', 0, 2), direction: 'up' }, { ...at('turn', 0, 1), direction: 'up' },
					{ ...at('query', 0, 0), direction: 'up' }, { ...at('turn', 1, 1), direction: 'down' }, at('reply', 1, 2)] },
				{ id: 'db', type: 'postgresql', at: { u: 18, v: 0 }, settings: { level: 4 } },
			],
			cables: [{ id: 'in', type: 'cable', from: 'modem', to: 'app' }, { id: 'ask', type: 'cable', from: 'app', to: 'db' }],
		} };
		const jam = play(asks, 1500);
		const belts = jam.world.board.nodes.find(n => n.id === 'app')!.program!.grid;
		expect(trays(jam).some(t => t.steps.some(s => belts[s.index]?.kind === 'turn' && s.end > s.worked + 1))).toBe(true);
		const app = busy.world.board.nodes.find(n => n.id === 'app')!;
		expect(busy.world.engine.queue(app)).toBeGreaterThan(10);
		expect(busy.world.engine.utilization('app')).toBe(1);
		// One that waits in the buffer past its patience is turned away.
		expect(busy.world.snapshot().problems.some(p => p.reason.endsWith('queue is full.'))).toBe(true);
		expect(three.world.snapshot().problems.some(p => p.reason.endsWith('queue is full.'))).toBe(false);

		// Where the platform stands on the floor changes nothing: the same trays cross at the same moments.
		expect(times(play(floor(3, 400, { far: true }), 4000))).toEqual(times(busy));

		// A platform that loses power drops the trays on it, and carries trays again once it is back.
		const reasons = (live: LiveFloor) => live.world.snapshot().problems.map(p => p.reason);
		const cut = LiveFloor.open({ ...floor(3, 60), timeline: { events: [{ at: 1500, event: { kind: 'outage', target: 'app', forMs: 300 } }] } });
		cut.advanceTo(1510);
		expect(reasons(cut)).toContain('Server platform was offline during signal loss.');
		cut.advanceTo(1700);
		expect(cut.world.engine.utilization('app')).toBe(0);
		cut.advanceTo(2500);
		expect(trays(cut).some(t => t.steps[0].start > 1800 && !t.stop)).toBe(true);
		// So does one whose modules are moved under them, or that is taken off the floor.
		const moved = play(floor(3, 60), 1500.5);
		expect(moved.run({ kind: 'move', id: 'app/2,1', host: 'app', cell: { col: 2, row: 0 }, direction: 'right' })).toBeUndefined();
		moved.advanceTo(1520);
		expect(reasons(moved)).toContain('The modules under this tray were changed while it crossed the platform.');
		const lifted = play(floor(3, 60), 1500.5);
		const held = lifted.world.engine.utilization('app');
		expect(held).toBeGreaterThan(0);
		expect(lifted.run({ kind: 'remove', id: 'app' })).toBeUndefined();
		lifted.advanceTo(1510);
		expect(reasons(lifted)).toContain('Server platform was offline during signal loss.');

		// Trays saved on their modules and in the buffer go on from where they stood.
		const whole = floor(3, 400);
		const resumed = LiveFloor.restore(whole, JSON.parse(JSON.stringify(LiveFloor.replay(whole, [], 1203.5).checkpoint())));
		resumed.advanceTo(4000);
		expect(outcome(resumed.world)).toEqual(outcome(busy.world));
	});

	it('stacks decks of the same modules on a platform: requests are shared between the decks, each module holds one tray a deck, and an extra deck costs half the rent', () => {
		const at = (type: string, col: number, row: number) => ({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction: 'right' as const });
		const { board: _board, ...rest } = setup();
		// An Ethernet, three belts and a Reply in a row, on `storeys` decks.
		const floor = (storeys: number, perSecond: number, level = 1): LiveFloorSetup => ({
			...rest, timeline: { events: [] }, classes: [{ ...rest.classes[0], perSecond }],
			start: {
				buildings: [
					{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
					{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 5, depth: 3 }, settings: { level, storeys },
						modules: [at('ethernet', 0, 1), at('turn', 1, 1), at('turn', 2, 1), at('turn', 3, 1), at('empty', 4, 1)] },
				],
				cables: [{ id: 'in', type: 'cable', from: 'modem', to: 'app' }],
			},
		});
		const play = (setup: LiveFloorSetup, until: number) => {
			const live = LiveFloor.open(setup);
			live.advanceTo(until);
			return live;
		};
		const trays = (live: LiveFloor) => live.world.traffic.walks!.map(w => w.trace);
		// A tray that crossed all five modules; one turned away at the Ethernet's buffer never left it.
		const done = (live: LiveFloor, from: number, to: number) => trays(live).filter(t => !t.stop && t.steps.length === 5 && t.end >= from && t.end < to).length;
		const reasons = (live: LiveFloor) => live.world.snapshot().problems.map(p => p.reason);
		/** No belt of any deck holds two trays at once. (A Query's step also spans the wait below the deck, so only belts are read.) */
		const oneTrayEach = (live: LiveFloor) => {
			const stays = new Map<string, { start: number; end: number }[]>();
			const grid = live.world.board.nodes.find(n => n.id === 'app')!.program!.grid;
			for (const t of trays(live)) for (const s of t.steps) {
				if (s.end === s.start || !Number.isFinite(s.start) || grid[s.index]?.kind !== 'turn') continue;
				const key = (t.storey ?? 0) + '/' + s.index, list = stays.get(key) ?? [];
				list.push({ start: s.start, end: s.end });
				stays.set(key, list);
			}
			for (const list of stays.values()) {
				list.sort((a, b) => a.start - b.start);
				for (let i = 1; i < list.length; i++) expect(list[i].start).toBeGreaterThanOrEqual(list[i - 1].end);
			}
			return stays;
		};

		// A calm platform sends requests to its decks in turn, and a tray crosses its deck as fast as on one deck.
		const calm = play(floor(2, 5), 3000), single = play(floor(1, 5), 3000);
		const order = trays(calm).sort((a, b) => a.at - b.at).map(t => t.storey ?? 0);
		expect(order.length).toBeGreaterThan(8);
		for (let i = 1; i < order.length; i++) expect(order[i]).not.toBe(order[i - 1]);
		const crossing = (live: LiveFloor) => { const t = trays(live).find(t => Number.isFinite(t.end))!; return t.steps.at(-1)!.worked - t.steps[0].start; };
		expect(crossing(calm)).toBe(crossing(single));

		// More requests than one deck can carry: two decks finish twice as many, each module holding one tray a deck.
		const one = play(floor(1, 400), 4000), two = play(floor(2, 400), 4000);
		// (The floor's record keeps only the latest trays, so count over the last stretch.)
		expect(done(one, 3600, 4000)).toBeGreaterThan(40);
		expect(done(two, 3600, 4000) / done(one, 3600, 4000)).toBeGreaterThan(1.85);
		expect(done(two, 3600, 4000) / done(one, 3600, 4000)).toBeLessThan(2.15);
		expect(new Set([...oneTrayEach(two).keys()].map(key => key.split('/')[0]))).toEqual(new Set(['0', '1']));
		// The load reading is the decks' mean: the same requests fill two decks about half as much as one.
		const mean = (live: LiveFloor) => {
			let sum = 0, n = 0;
			for (let t = 1300; t <= 3250; t += 50, n++) { live.advanceTo(t); sum += live.world.engine.utilization('app'); }
			return sum / n;
		};
		const share = mean(play(floor(2, 50), 1250)) / mean(play(floor(1, 50), 1250));
		expect(share).toBeGreaterThan(0.45);
		expect(share).toBeLessThan(0.62);

		// A tray stays on its deck across a Query: its answer rises on that deck's return lift.
		const asks: LiveFloorSetup = { ...floor(2, 150), start: {
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 4, depth: 4 }, settings: { storeys: 2 }, modules: [
					{ ...at('ethernet', 0, 3), direction: 'up' }, { ...at('turn', 0, 2), direction: 'up' }, { ...at('turn', 0, 1), direction: 'up' },
					{ ...at('query', 0, 0), direction: 'up' }, { ...at('turn', 1, 1), direction: 'down' }, at('reply', 1, 2)] },
				{ id: 'db', type: 'postgresql', at: { u: 18, v: 0 }, settings: { level: 4 } },
			],
			cables: [{ id: 'in', type: 'cable', from: 'modem', to: 'app' }, { id: 'ask', type: 'cable', from: 'app', to: 'db' }],
		} };
		const asked = play(asks, 2500);
		const answered = trays(asked).filter(t => !t.stop && Number.isFinite(t.end) && t.steps.some(s => s.call));
		expect(answered.filter(t => t.storey === 1).length).toBeGreaterThan(20);
		expect(answered.filter(t => !t.storey).length).toBeGreaterThan(20);
		oneTrayEach(asked);

		// Trays saved on both decks and in their buffers go on from where they stood.
		const whole = floor(2, 400);
		const resumed = LiveFloor.restore(whole, JSON.parse(JSON.stringify(LiveFloor.replay(whole, [], 1203.5).checkpoint())));
		resumed.advanceTo(4000);
		expect(outcome(resumed.world)).toEqual(outcome(two.world));
		// A save of an older shape, with one deck's trays to a platform, is refused: its level starts over.
		expect(() => LiveFloor.restore(whole, { ...LiveFloor.replay(whole, [], 1203.5).checkpoint(), format: 1 })).toThrow('format 1');

		// A deck taken off drops the trays on it and no others; a deck put on takes requests at once.
		const cut = play(floor(2, 400), 1500.5);
		const riding = trays(cut).filter(t => t.at <= 1500.5 && t.end > 1500.5);
		expect(riding.some(t => t.storey === 1) && riding.some(t => !t.storey)).toBe(true);
		expect(cut.run({ kind: 'set', id: 'app', key: 'storeys', value: 1 })).toBeUndefined();
		// They are lost the moment the deck goes, before the clock moves.
		expect(reasons(cut)).toContain('The deck this tray was crossing was taken off the platform.');
		for (const t of riding) expect(t.storey === 1 ? t.end : !t.stop).toBe(t.storey === 1 ? 1500.5 : true);
		cut.advanceTo(1560);
		for (const t of riding) expect(!!t.stop).toBe(t.storey === 1);
		expect(trays(cut).some(t => t.at > 1500.5 && t.storey)).toBe(false);
		expect(cut.run({ kind: 'set', id: 'app', key: 'storeys', value: 3 })).toBeUndefined();
		cut.advanceTo(1700);
		// (The bottom deck still has its backlog, so the two empty ones get the new requests.)
		const fresh = new Set(trays(cut).filter(t => t.at > 1560).map(t => t.storey ?? 0));
		expect(fresh.has(1) && fresh.has(2)).toBe(true);

		// Each deck after the first costs half the platform's rent: performance 2 on three decks is four times the base rent.
		expect(play(floor(3, 5, 2), 100).world.lease()).toBe(4 * play(floor(1, 5), 100).world.lease());
	});

	it('starts each request at the Ethernet module its cable plugs into, and stops a tray at a Query with no cable', () => {
		const at = (type: string, col: number, row: number, direction: 'up' | 'right' | 'down' | 'left') =>
			({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction });
		// Two Ethernets, each with a belt up to its own Reply: the modem's cable plugs into the right one, the Cron's into the left.
		const modules = [
			at('ethernet', 0, 3, 'up'), at('turn', 0, 2, 'up'), at('reply', 0, 1, 'up'),
			at('ethernet', 3, 3, 'up'), at('turn', 3, 2, 'up'), at('reply', 3, 1, 'up'),
		];
		const { board: _board, ...rest } = setup();
		const floorSetup = (cron: boolean, layout = modules, intake = 'app/3,3'): LiveFloorSetup => ({
			...rest, timeline: { events: [] },
			start: {
				buildings: [
					{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
					...(cron ? [{ id: 'cron', type: 'cron', at: { u: 8, v: 8 }, config: { endpoint: 'GET /orders' } }] : []),
					{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 4, depth: 4 }, modules: layout },
				],
				cables: [
					{ id: 'in', type: 'cable', from: 'modem', to: 'app', ports: { to: intake } },
					...(cron ? [{ id: 'jobs', type: 'cable' as const, from: 'cron', to: 'app', ports: { to: 'app/0,3' } }] : []),
				],
			},
		});
		const starts = (live: LiveFloor) => {
			const counts = new Map<number, number>();
			for (const { trace } of live.world.traffic.walks!) {
				// It crosses its own Ethernet, belt and Reply (which stops it: these requests ask for a record no Query fetched).
				expect(trace.steps.map(step => step.index % 4)).toEqual(Array(3).fill(trace.steps[0].index % 4));
				counts.set(trace.steps[0].index, (counts.get(trace.steps[0].index) ?? 0) + 1);
			}
			return counts;
		};
		const modem = LiveFloor.open(floorSetup(false));
		modem.advanceTo(2000);
		expect([...starts(modem).keys()]).toEqual([15]);
		const both = LiveFloor.open(floorSetup(true));
		both.advanceTo(4000);
		expect([...starts(both).keys()].sort((a, b) => a - b)).toEqual([12, 15]);
		// A tray saved on its way from either Ethernet goes on the same.
		const half = LiveFloor.replay(floorSetup(true), [], 2001.5);
		const resumed = LiveFloor.restore(floorSetup(true), JSON.parse(JSON.stringify(half.checkpoint())));
		resumed.advanceTo(4000);
		expect(outcome(resumed.world)).toEqual(outcome(both.world));
		// A Query with no cable asks no machine: the tray stops at it.
		const unasked = LiveFloor.open(floorSetup(false, [at('ethernet', 1, 3, 'up'), at('turn', 1, 2, 'up'), at('turn', 1, 1, 'up'), at('query', 1, 0, 'up')], 'app/1,3'));
		unasked.advanceTo(2000);
		const stops = new Set(unasked.world.traffic.walks!.filter(w => Number.isFinite(w.trace.end)).map(w => w.trace.stop));
		expect([...stops]).toEqual(['no-source']);
	});
});
