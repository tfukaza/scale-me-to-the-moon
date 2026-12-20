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
import { hourly, starter } from '../../factory/topology';
import { Floor } from '../placeables/floor';
import { Platform } from '../placeables/entities';
import { buildings } from '../placeables/catalog';
import type { FloorRecord } from '../placeables/defs';
import { PacketLine, stockRoute } from '../resources/packet-line';
import { FiniteRun } from '../engine/finite-run';
import { QueryTable, type TableBatch } from '../resources/query-table';
import { querySnapshot, runQueries, type TableRoute } from '../resources/query-line';
import { lastSeen, observe, type ObservedRevision } from '../resources/observed-revision';
import { belt, defaultRoof, intake, lookupGrid, reply, resizeProgram, roofGrid } from '../resources/node-program';
import { gridHost, runGrid, tileOwners, type Grid, type GridIO, type Trace } from '../resources/module-grid';
import { runRecipes } from '../resources/recipe-line';
import { Reservations } from '../resources/reservations';
import { AssemblyCatalog, type Part } from '../resources/assembly';
import { ClientAgent, clientsAt } from '../resources/client';
import { inspectOrder, inspectPage, piece } from '../resources/order';
import { packPage } from '../resources/packing-slip';
import { FeedProjection, PublicationHistory } from '../resources/feed-projection';
import { servingLayout } from '../placeables/layouts';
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

it('keeps a recorded write when its return link loses the receipt', () => {
	const request = { at: 0, key: 0, put: 2 };
	const play = (from: string, to: string) => new PacketLine({ requests: [request],
		linkLoss: [{ from, to, probability: 1 }] }, stockRoute, 17).finish();
	const droppedWrite = play('1', '2');
	const droppedReceipt = play('2', '1');
	expect(droppedWrite.stats.committed).toBe(0);
	expect(droppedReceipt.stats.committed).toBe(1);
	expect(droppedReceipt.confirmed).toHaveLength(0);
	expect(droppedReceipt.blocked.get(request)?.loss).toMatchObject({ kind: 'link', from: 2, to: 1 });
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

	it('rejects backdating into the past or a phase that has already settled', () => {
		expect.assertions(2);
		const run = new FiniteRun(1);
		run.schedule(4, at => {
			expect(() => run.schedule(at - 1, () => {})).toThrow(RangeError);
			expect(() => run.schedule(at, () => {}, 'delivery')).toThrow(RangeError);
		}, 'deadline');
		run.finish();
	});

	it('drains follow-up work and includes exactly the last permitted delivery', () => {
		function deliveries(cutoff?: number) {
			const run = new FiniteRun(1, cutoff);
			const times: number[] = [];
			run.schedule(2, at => {
				run.schedule(at + 3, done => times.push(done));
				run.schedule(at + 4, done => times.push(done));
			});
			run.finish();
			return times;
		}
		expect(deliveries()).toEqual([5, 6]);
		expect(deliveries(5)).toEqual([5]);
	});
});

describe('Load balancer', () => {
	// Dock 0, hosts on pads 1 and 3, balancer on pad 4.
	const load = { double: 3, balancer: 4, requests: [0, 10, 20, 30].map((at, key) => ({ at, key })) };
	const route = { ...stockRoute, apps: 2, embedded: true };
	const hosts = (line: PacketLine) => line.received.map(r => r.host);
	it('takes turns between the live hosts wired to it, and replies return through it', () => {
		const line = new PacketLine(load, { ...route, balanced: true, balancedFirst: true }, 1).finish();
		expect(hosts(line)).toEqual([1, 3, 1, 3]);
		expect(line.marks.filter(m => m.pad === 4 && m.gate === 'forward')).toHaveLength(4);
		expect(line.received.every(r => r.mark.from === 4)).toBe(true);
	});
	it('skips a host that is down', () => {
		const line = new PacketLine({ ...load, down: 0 }, { ...route, balanced: true, balancedFirst: true }, 1).finish();
		expect(hosts(line)).toEqual([3, 3, 3, 3]);
	});
	it('skips a host during a timed outage, and a direct fiber has no standby', () => {
		const outages = [{ host: 0, start: 15, end: 100 }];
		const balanced = new PacketLine({ ...load, outages }, { ...route, balanced: true, balancedFirst: true }, 1).finish();
		expect(hosts(balanced)).toEqual([1, 3, 3, 3]);
		const direct = new PacketLine({ ...load, outages }, route, 1).finish();
		expect(hosts(direct)).toEqual([1, 1]);
		expect(direct.blocked.size).toBe(2);
	});
	it('is the only way to reach a second host', () => {
		const direct = new PacketLine(load, route, 1).finish();
		expect(hosts(direct)).toEqual([1, 1, 1, 1]);
	});
});

describe('Table queries', () => {

	it('charges for skipped candidates and fills the newest page using both ticket fields in either order', () => {
		const catalog = new AssemblyCatalog({
			form: [{ name: 'author', kind: 'name' }, { name: 'edition', kind: 'size', optional: true }],
			name: { variants: ['Lee', 'Liu'] }, size: { variants: ['small', 'large'] },
		});
		const books = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id => ({
			id, saved: id, cargo: 'book', author: [1, 3, 8].includes(id) ? 'Liu' : 'Lee',
			edition: [3, 6, 9].includes(id) ? 'large' : 'small',
		}));
		const author = { kind: 'name', variant: 'Lee' }, edition = { kind: 'size', variant: 'small' };
		function find(field: string, and?: string, index?: string, incomplete = false) {
			const drawing: Part = { kind: 'form', slots: incomplete ? { author } : { author, edition } };
			return runQueries({
				catalog, kind: 'form', columns: ['author', 'edition'], index, packetMs: 1,
				program: { width: 3, grid: [
					{ kind: 'read', direction: 3, source: 'storage', query: { field, and, limit: 3 } }, null, null,
					{ kind: 'in', direction: 3 }, { kind: 'reply', direction: 0 }, { kind: 'reply', direction: 0 },
				] },
			}, books, [{ at: 0, drawing, match: ['author'], take: 3 }], 17).trips[0];
		}
		expect(find('author', undefined, 'author').packages.map(p => p.row.id)).toEqual([9, 7, 6]);
		for (const [index, count] of [['author', 5], ['edition', 4], [undefined, 9]] as const) {
			for (const [field, and] of [['author', 'edition'], ['edition', 'author']]) {
				const trip = find(field, and, index);
				expect(trip.packages.map(p => p.row.id)).toEqual([7, 5, 4]);
				expect(trip.checks).toEqual([{ start: 25, at: 25 + 2 + count, count }]);
				expect(querySnapshot([trip], 24)).toMatchObject({ diskRows: undefined, examined: 0 });
				expect(querySnapshot([trip], 27.75)).toMatchObject({ diskRows: 0, reading: true });
				expect(querySnapshot([trip], 28)).toMatchObject({ diskRows: 1, examined: 1, received: 0 });
				expect(querySnapshot([trip], 27 + count)).toMatchObject({ diskRows: count, reading: false, examined: count });
			}
		}
		expect(find('author', 'edition', 'edition', true)).toMatchObject({ fault: 'schema', checks: [], packages: [] });
	});

	it('keeps row identity across a shared wire and delivers each list once, including an empty list', () => {
		const route: TableRoute = {
			catalog: new AssemblyCatalog({ form: [{ name: 'author', kind: 'name' }], name: { variants: ['Lee', 'Liu'] } }),
			kind: 'form', columns: ['author'], packetMs: 1,
			program: { width: 3, grid: [
				{ kind: 'read', direction: 3, source: 'storage', query: { field: 'author', limit: 0 } }, null, null,
				{ kind: 'in', direction: 3 }, { kind: 'reply', direction: 0 }, { kind: 'reply', direction: 0 },
			] },
		};
		const books = [1, 2, 3].map(id => ({ id, saved: id, author: 'Lee', cargo: 'book' }));
		const requests = ['invalid', 'Liu', 'Lee'].map(variant => ({
			at: 0, match: ['author'], take: 2,
			drawing: { kind: 'form', slots: { author: { kind: 'name', variant } } },
		}));
		const { trips, marks } = runQueries(route, books, requests, 17);
		const [bad, empty, full] = trips;
		expect(bad.fault).toBe('schema');
		expect(empty.packages).toHaveLength(0);
		expect(empty.result?.op).toBe('reply');
		expect(marks.filter(m => m.op === 'reply')).toHaveLength(2);
		expect(full.packages.map(p => p.row.id)).toEqual([3, 2, 1]);
		expect(full.accepted.map(row => row.id)).toEqual([3, 2]);
		const [first, second, last] = full.packages;
		expect(second.at - first.at).toBe(route.packetMs);
		// The wire outruns the lift. The next row starts rising as soon
		// as its predecessor clears, as that row enters the next tile.
		const cars = full.traces.map(t => t.steps.at(-2)!);
		expect(cars.map(s => s.call?.row)).toEqual([0, 1, 2]);
		for (let i = 1; i < cars.length; i++) {
			const current = cars[i].call!, previous = cars[i - 1];
			expect(current.id).toBe(previous.call!.id);
			expect(current.returned).toBeLessThan(current.liftAt);
			expect(current.liftAt).toBe(previous.call!.cleared);
			expect(current.liftAt).toBe(previous.end);
		}
		expect(full.result!.at).toBeGreaterThan(last.review!.at);
		const delivered = querySnapshot(trips, full.result!.at);
		expect(delivered).toMatchObject({ received: 3, kept: 2, skippedWireMs: route.packetMs, outcome: full.result });
		expect(delivered.rows.map(p => p.row.id)).toEqual([3, 2, 1]);
		// Rewinding a delivered train must hide decisions and their costs.
		const arrival = querySnapshot(trips, first.at);
		expect(arrival).toMatchObject({ received: 1, kept: 0, skippedWireMs: 0, outcome: undefined });
		expect(arrival.rows[0].review).toBeUndefined();
	});

	it('packs each request from its own row stream and never delivers loose inputs as a finished item', () => {
		const grid: Grid = [
			{ kind: 'read', source: 'storage', direction: 3 }, null, null, null,
			{ kind: 'in', direction: 3 }, { kind: 'pack', direction: 0 }, { kind: 'reply', direction: 0 }, null,
		];
		function run(cells: Grid) {
			return runRecipes<'book' | 'cover' | 'pages'>({
				stock: [
					{ id: 0, kind: 'cover', revision: 1 },
					{ id: 1, kind: 'pages', revision: 1 },
					{ id: 2, kind: 'pages', revision: 1 },
					{ id: 3, kind: 'book', revision: 1, inputs: [0, 1] },
					{ id: 4, kind: 'book', revision: 1, inputs: [0, 2] },
				],
				recipes: { book: ['cover', 'pages'] }, linked: new Set(['cover', 'pages']), materialized: new Set(),
				program: { grid: cells, width: 4, speed: 4 },
				edit: { at: 0, changes: new Map([[0, 2]]) },
				pickups: [{ at: 60, id: 3 }, { at: 60, id: 4 }],
			}, 17);
		}
		const { trips, marks } = run(grid);
		expect(trips[0].rows).toBe(1);
		for (const [i, trip] of trips.slice(1).entries()) {
			expect(trip.traces).toHaveLength(3);
			expect(trip.traces.flatMap(t => t.steps).filter(s => s.packed)).toHaveLength(1);
			expect(trip.delivered?.parts?.map(p => [p.id, p.revision])).toEqual([[0, 2], [i + 1, 1]]);
		}
		expect(marks.filter(m => m.op === 'reply')).toHaveLength(3);
		const loose = run(grid.with(5, { kind: 'turn', direction: 0 }));
		expect(loose.trips.slice(1).map(t => t.fault)).toEqual(['schema', 'schema']);
		expect(loose.trips.some(t => t.delivered)).toBe(false);
	});

	it('separates replication, local commit and a delivered negative acknowledgement', () => {
		const save = { at: 0, key: 10, put: 2, parcel: { stamp: 7, load: 1 } };
		const run = (stamp: number, cut: boolean, outlet: boolean) => new PacketLine(
			{ requests: [save], secondary: 3, partition: cut ? [0, 200] : undefined },
			{ ...stockRoute, copy: true, decline: true, program: { width: 5, grid: [
				null, null, { kind: 'read', source: 'paired', direction: 3 }, null, null,
				null, null, { kind: 'turn', direction: 3 }, { kind: 'reply', direction: 0 }, outlet ? { kind: 'reply', direction: 0 } : null,
				{ kind: 'in', direction: 0 }, { kind: 'turn', direction: 0 }, { kind: 'filter', source: 'stamp', match: String(stamp), direction: 0, found: 3, miss: 1 }, null, null,
				null, { kind: 'reply', direction: 0 }, { kind: 'turn', direction: 1 }, null, null,
				null, null, { kind: 'read', source: 'storage', direction: 1 }, null, null,
			] } }, 17,
		).finish();
		const local = run(2, false, true), paired = run(7, false, true);
		expect(local.received[0].at).toBeLessThan(local.remote.get(save)!);
		expect(paired.received[0].at).toBeGreaterThan(paired.remote.get(save)!);
		const refused = run(7, true, true);
		expect(refused.stats.committed).toBe(0);
		expect(refused.refusals.get(save)?.stage).toBe('Refused');
		expect(refused.confirmed).toHaveLength(0);
		const lost = run(7, true, false);
		expect(lost.declined.has(save)).toBe(true);
		expect(lost.refusals.size).toBe(0);
		expect(lost.traces[0].stop).toBe('unwired');
	});

	it('holds the disk through index maintenance and limits ordered matches after the previous commit', () => {
		const books = [
			{ id: 1, saved: 10, cargo: 'A', author: 'Liu' },
			{ id: 2, saved: 20, cargo: 'B', author: 'Lee' },
			{ id: 3, saved: 20, cargo: 'C', author: 'Lee' },
			{ id: 4, saved: 30, cargo: 'D', author: 'Liu' },
		];
		function runWith(index?: string) {
			const run = new FiniteRun(17);
			const table = new QueryTable(run, books, index);
			const batches: [number, number, number, string[]][] = [];
			function ready({ start, end, examined, rows }: TableBatch) {
				expect(run.engine.now).toBe(end);
				batches.push([start, end, examined, rows.map(row => row.cargo)]);
			}
			// This arrival is scheduled before the write schedules its commit.
			table.read(16, 'author', 'Lee', 2, ready);
			table.write(0, { id: 1, saved: 40, cargo: 'A2', author: 'Lee' }, ready);
			table.read(16, '*', undefined, 0, ready);
			run.finish();
			return batches;
		}
		expect(runWith('author')).toEqual([
			[0, 16, 0, ['A2']], [16, 20, 2, ['A2', 'C']], [20, 26, 4, ['A2', 'D', 'C', 'B']],
		]);
		expect(runWith()).toEqual([
			[0, 7, 0, ['A2']], [16, 22, 4, ['A2', 'C']], [22, 28, 4, ['A2', 'D', 'C', 'B']],
		]);
	});
});

describe('Module grid', () => {
	it('queues streamed rows at one return lift and isolates a broken branch from later rows and misses', () => {
		const run = new FiniteRun(17);
		const cpu = new Reservations<number>();
		const grid: Grid = [
			{ kind: 'read', source: 'books', query: { field: 'author', limit: 0 }, direction: 3, found: 2 }, null, null, null, null,
			{ kind: 'in', direction: 3 }, { kind: 'empty', direction: 0 },
			{ kind: 'filter', direction: 1, match: 'withdrawn', found: 0, miss: 1 }, null, null,
			null, { kind: 'reply', direction: 0 }, { kind: 'turn', direction: 1 }, null, null,
			null, null, { kind: 'read', source: 'shelf', direction: 1 }, null, null,
		];
		const host = gridHost(run, { grid, width: 5 });
		const traces: Trace[] = ['Lee', 'unknown'].map(key => ({
			id: run.engine.allocateId(), key, at: 0, steps: [], end: 0,
		}));
		const delivered: Trace[] = [], failed: Trace[] = [];
		const io: GridIO = {
			work: (at, duration) => cpu.reserve(0, at, duration),
			call(_, source, release, respond, index, value, trace) {
				const arrive = run.engine.now + 4, end = arrive + 1;
				run.schedule(arrive, release);
				const emit = (delay: number, value?: string) =>
					run.schedule(end + 4 + delay, () => respond({ arrive, start: arrive, end, value }));
				if (source === 'shelf') return emit(0, 'shelf-' + value);
				expect(grid[index]?.query).toEqual({ field: 'author', limit: 0 });
				if (trace.key === 'unknown') return emit(0);
				emit(0, 'A');
				emit(1, 'withdrawn');
				emit(100, 'B');
			},
			fork(child, parent) {
				expect(parent).toBe(traces[0]);
				traces.push(child);
			},
			reply(_, done, trace) { delivered.push(trace); done(true); },
			stop(_, trace) { failed.push(trace); },
		};
		for (const trace of traces) run.schedule(0, () => host.receive(trace, io));
		run.finish();
		const [first, miss, blocked, last] = traces;
		expect(new Set(traces.map(t => t.id)).size).toBe(4);
		expect(delivered).toHaveLength(3);
		expect([first.value, miss.empty, last.value]).toEqual(['shelf-A', true, 'shelf-B']);
		expect(failed).toEqual([blocked]);
		expect(blocked.stop).toBe('unwired');
		const firstRead = first.steps[1], queued = blocked.steps[0];
		expect(queued.returnOnly).toBe(true);
		expect(queued.call!.id).toBe(firstRead.call!.id);
		expect(queued.call!.returned).toBeLessThan(firstRead.end);
		expect(queued.call!.liftAt).toBe(firstRead.end);
		expect(last.at).toBeGreaterThan(first.end);
		expect(last.steps.map(step => step.index)).toEqual([0, 7, 12, 17, 11]);
	});

	it('routes writes and pickups through the installed host storage and requires a real commit for a receipt', () => {
		const reply = { kind: 'reply', direction: 0 } as const;
		const grid: Grid = [
			null, null, { kind: 'read', direction: 3, source: 'storage' }, null, null,
			null, null, { kind: 'turn', direction: 3 }, reply, null,
			{ kind: 'in', direction: 0 }, { kind: 'turn', direction: 0 }, { kind: 'filter', direction: 0, found: 3, miss: 1 }, null, null,
			{ kind: 'empty', direction: 0 }, reply, { kind: 'turn', direction: 1 }, null, null,
			null, null, { kind: 'read', direction: 1, source: 'storage' }, null, null,
		];
		const save = { at: 0, key: 5, put: 2, parcel: { load: 0, stamp: 5 } };
		const requests = [save, { at: 100, key: 5 }];
		const play = (embedded: boolean, cells = grid, width = 5, valueLabels?: readonly string[]) => new PacketLine(
			{ requests, initial: [], double: 3, valueLabels },
			{ ...stockRoute, apps: 2, embedded, db: !embedded, program: { grid: cells, width } }, 17,
		).finish();
		const shared = play(false);
		expect(shared.confirmed).toEqual([save]);
		expect(shared.traces.map(t => [t.pad, t.steps[2].matched, t.value])).toEqual([[1, true, '0'], [3, false, '0']]);
		const lookup = shared.traces[1].steps[4].call!;
		expect(lookup.arrive - lookup.depart).toBe(4);
		expect(lookup.end - lookup.start).toBe(shared.queries.get(requests[1])!.serviceMs);
		// A pickup is tied to the version seen at disk admission. Only
		// the write that committed on this same store can explain it.
		const commit = shared.contacts.get(save)?.find(m => m.completesService);
		expect(commit).toMatchObject({ op: 'write', version: 2 });
		expect(shared.contacts.get(requests[1])).toMatchObject([
			{ op: 'read', pad: commit!.pad, stockCode: commit!.stockCode, at: lookup.start, version: 2 },
		]);
		const labeled = play(false, grid, 5, ['Matt enamel']);
		expect(labeled.received.map(({ at, version }) => [at, version]))
			.toEqual(shared.received.map(({ at, version }) => [at, version]));
		expect(labeled.sends.get(save)?.cargo).toBe('Matt enamel');
		expect(labeled.sends.get(requests[1])?.cargo).toBeUndefined();
		expect(labeled.traces[0]).toMatchObject({ initial: '0', initialCargo: 'Matt enamel' });
		expect(labeled.traces[1].steps[4].call).toMatchObject({ value: '0', cargo: 'Matt enamel' });
		expect(labeled.contacts.get(save)?.find(m => m.completesService)).toMatchObject({
			shelf: [{ key: 5, cargo: 'Matt enamel' }],
		});
		expect(labeled.received[0].mark.cargo).toBeUndefined();
		expect(labeled.received[1].mark.cargo).toBe('Matt enamel');
		const local = play(true);
		expect(local.traces[1].empty).toBe(true);
		const write = local.traces[0].steps[4].call!;
		expect(write.arrive).toBe(write.depart);
		expect(write.returned).toBe(write.end);
		const uncommitted = play(false, [grid[10], reply], 2);
		expect(uncommitted.traces[0].stop).toBe('no-value');
		expect(uncommitted.confirmed).toHaveLength(0);
		expect(uncommitted.storedRows(0)).toHaveLength(0);
		const call = { kind: 'read', source: 'storage', direction: 3 } as const;
		const chained = play(false, [
			call, null, null,
			{ kind: 'in', direction: 3 }, { kind: 'turn', direction: 1 }, null,
			null, { kind: 'turn', direction: 0 }, { ...call, direction: 0 },
			null, { kind: 'turn', direction: 1 }, null,
			null, { kind: 'turn', direction: 1 }, null,
			reply, { kind: 'turn', direction: 0 }, { kind: 'turn', direction: 1 },
			null, null, { ...call, direction: 1, found: 0 },
		], 3);
		expect(chained.stats.committed).toBe(1);
		expect(chained.traces[0].stop).toBe('already-saved');
		expect(chained.traces[0].outcome).toBe(chained.blocked.get(save));
		expect(chained.received).toHaveLength(1);
		expect(chained.traces[1].outcome).toBe(chained.received[0].mark);
		expect(chained.stats.fetches).toBe(3);
	});

	it('reserves both returns clockwise from each edge inlet and rejects overlaps', () => {
		const grid: Grid = Array(16).fill(null);
		for (const [index, direction, near, far] of [[0, 3, 1, 2], [3, 0, 7, 11], [15, 1, 14, 13], [12, 2, 8, 4]] as const) {
			const installed = grid.with(index, { kind: 'read', direction });
			const owners = tileOwners(installed, 4)!;
			expect([owners[index], owners[near], owners[far]]).toEqual([index, index, index]);
			expect(tileOwners(installed.with(far, { kind: 'in', direction }), 4)).toBeUndefined();
		}
		expect(tileOwners(grid.with(5, { kind: 'in', direction: 0 }), 4)).toBeUndefined();
		expect(tileOwners(grid.with(5, { kind: 'read', direction: 0 }), 4)).toBeUndefined();
	});

	it('releases the CPU while a lookup is away and resumes the right caller on either return port', () => {
		const reply = { kind: 'reply', direction: 0 } as const;
		const grid: Grid = [
			{ kind: 'read', source: 'local', direction: 3 }, null, null, null,
			{ kind: 'in', direction: 3 }, reply, { kind: 'turn', direction: 1 }, null,
			{ kind: 'empty', direction: 0 }, reply, { kind: 'turn', direction: 1 }, null,
			null, null, { kind: 'read', source: 'archive', direction: 1 }, null,
		];
		const sources = [
			{ id: 'local', rows: [{ key: 'iris', value: '' }], unitMs: 2 },
			{ id: 'archive', rows: [{ key: 'fern', value: 'shade' }], unitMs: 30 },
		];
		const { traces, traffic } = runGrid(grid, 4, sources, [
			{ at: 0, key: 'fern' }, { at: 32, key: 'iris' }, { at: 33, key: 'rose' },
		], 17);
		const [slow, fast, missing] = traces;
		expect(slow.value).toBe('shade');
		expect(fast.value).toBe('');
		expect(missing.empty).toBe(true);
		expect(traces.map(t => t.steps.map(step => step.index))).toEqual([[4, 0, 6, 10, 14, 9], [4, 0, 5], [4, 0, 6, 10, 14, 8]]);
		const archive = slow.steps[4].call!;
		expect(fast.end).toBeLessThan(archive.returned);
		expect(missing.steps[4].call!.start).toBe(archive.end);
		expect(traffic.legs.filter(leg => leg.id === archive.id).map(leg => leg.reply)).toEqual([false, true]);
		expect(traffic.legs.find(leg => leg.id === slow.id && leg.reply)?.t1).toBe(slow.end);
		// A shared return releases space for a crossing belt, but the Call
		// still owns both wells. Empty data and a missing row stay distinct.
		const shared = grid.with(0, { ...grid[0]!, found: 0, miss: 0 });
		expect(tileOwners(shared, 4)?.slice(0, 3)).toEqual([0, 0, 0]);
		expect(tileOwners(shared.with(2, reply), 4)).toBeUndefined();
		const both = runGrid(shared, 4, sources, [{ at: 0, key: 'iris' }, { at: 1, key: 'rose' }], 17);
		expect(both.traces.map(t => [t.steps[1].port, t.value, t.stop]))
			.toEqual([[1, '', undefined], [1, undefined, 'no-value']]);
		const broken = runGrid(grid.with(6, null), 4, sources, [{ at: 0, key: 'fern' }], 17);
		expect(broken.traces[0].stop).toBe('unwired');
		expect(broken.traffic.legs.some(leg => leg.id === broken.traces[0].id && leg.reply)).toBe(false);
		const backwards = runGrid([{ kind: 'turn', direction: 1 }, { kind: 'in', direction: 3 }], 1,
			sources, [{ at: 0, key: 'iris' }], 17);
		expect(backwards.traces[0].stop).toBe('backwards');
		expect(backwards.traces[0].steps).toHaveLength(1);
	});

	it('routes an older catalog edition by a reader’s prior delivery and keeps the revision scoped', () => {
		const memory: Record<string, ObservedRevision> = {};
		observe(memory, 'Mina', { revision: 7, request: 1 }, 'atlas');
		const onTicket = lastSeen(memory, 'Mina', 'atlas')?.revision;
		observe(memory, 'Mina', { revision: 9, request: 2 }, 'atlas');
		expect(observe(memory, 'Mina', { revision: 5, request: 3 }, 'atlas')).toBe(false);
		expect(lastSeen(memory, 'Mina', 'atlas')).toEqual({ revision: 9, request: 2 });
		expect(lastSeen(memory, 'Mina', 'manual')).toBeUndefined();
		expect(lastSeen(memory, 'Ivo', 'atlas')).toBeUndefined();

		const run = new FiniteRun(17);
		const grid = lookupGrid('catalog')
			.with(5, { kind: 'filter', direction: 1, found: 0, miss: 1, condition: 'known-revision' })
			.with(9, { kind: 'empty', direction: 0 });
		const tickets: Trace[] = [
			{ id: 4, key: 'old edition', minimumRevision: onTicket, at: 0, steps: [], end: 0 },
			{ id: 5, key: 'matching edition', minimumRevision: onTicket, at: 100, steps: [], end: 100 },
			{ id: 6, key: 'first visit', at: 200, steps: [], end: 200 },
		];
		const io: GridIO = {
			work: at => at,
			call(_, __, release, respond, ___, ____, ticket) {
				const start = run.engine.now + 4, end = start + 2;
				const empty = ticket.id === 6;
				const revision = ticket.id === 4 ? 5 : ticket.id === 5 ? 7 : undefined;
				run.schedule(start, release);
				run.schedule(end + 4, () => respond({
					arrive: start, start, end, value: empty ? undefined : 'Atlas', revision, found: !empty, emptyPage: empty,
				}));
			},
			reply(_, done) { done(true); },
			stop(reason) { throw new Error(reason); },
		};
		// A legitimate empty reply returns on the Miss side. Let both
		// wells converge so the same Filter sees the first visit as well.
		const shared = gridHost(run, { grid: grid.with(0, { ...grid[0]!, found: 0, miss: 0 }), width: 4 });
		for (const ticket of tickets) run.schedule(ticket.at, () => shared.receive(ticket, io));
		run.finish();
		expect(tickets.map(ticket => ticket.steps[2].matched)).toEqual([false, true, true]);
		expect(tickets[0].steps[2].revisionCheck).toEqual({ minimum: 7, returned: 5 });
		expect(tickets.map(t => [t.value, !!t.empty])).toEqual([[undefined, true], ['Atlas', false], [undefined, true]]);
	});

	it('preserves a lookup across valid roof dimensions and protects edge lifts', () => {
		const library = lookupGrid('library');
		const compact = resizeProgram(library, defaultRoof, { width: 3, height: 3 });
		expect(typeof compact).toBe('object');
		if (typeof compact === 'number') throw new Error('The direct lookup fits on three tiles per side');
		const source = { id: 'library', unitMs: 2, rows: [{ key: 'atlas', value: 'checked out' }] };
		const tickets = [{ at: 0, key: 'atlas' }, { at: 1, key: 'journal' }];
		const measure = (grid: Grid, width: number) => runGrid(grid, width, [source], tickets, 17).traces
			.map(trace => ({ end: trace.end, value: trace.value, stop: trace.stop }));
		expect(measure(compact, 3)).toEqual(measure(library, 4));
		const cached = lookupGrid('library', 'shelf');
		expect(resizeProgram(cached, defaultRoof, { width: 5, height: 4 })).toBe(7);
		expect(resizeProgram(cached, defaultRoof, { width: 4, height: 3 })).toBe(14);
	});

});

describe('Client observations', () => {
	it('agrees on inclusive deadlines after fractional service without rounding away real delays', () => {
		const order = [piece(0, 'sensor')];
		for (const [at, late] of [[0.1 + 0.2, false], [0.3 + 1e-10, true]] as const) {
			const visit = new ClientAgent('reader').begin(0, { due: 0.3 });
			visit.finish(at, true);
			expect(visit.reading('Reader', 'Sample')).toMatchObject({ end: at, issue: late ? 'late' : undefined });
			for (const slip of [
				inspectOrder(order, order, at, 0.3).slip,
				inspectPage(order, order, at, 0.3).slip,
				packPage([1], [1], () => 'primary', at, 0.3),
			]) expect(slip).toMatchObject({ complete: true, late, lateByMs: late ? at - 0.3 : undefined });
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

	it('pins subscribed publications at send even when a player key replaces earlier records', () => {
		const history = new PublicationHistory([1, 1], 2, [[0], [1]]);
		const store = new FeedProjection([1, 1], 0, undefined, 2, [[0], [1]],
			{ key: 'slot', distribute: [], fetch: [0, 1] }, 'revision');
		for (const [author, id] of [[0, 1], [1, 2], [0, 3]]) {
			history.publish(author, id);
			store.publish(author, id);
		}
		const opening = history.snapshot(0);
		history.publish(0, 4);
		expect(opening.expected).toEqual([3, 1]);
		expect(history.snapshot(0).expected).toEqual([4, 3]);
		expect(history.snapshot(1).expected).toEqual([2]);
		expect(store.read(0).result).toEqual([3]);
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
	it('places by footprint, cables by protocol, mounts modules on a roof and replays its record', () => {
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

		// Cables join an output to a matching input, once, in one direction.
		expect(floor.connect('app', 'db')?.id).toBeTruthy();
		expect(floor.connect('app', 'db')).toBeUndefined();
		expect(floor.connect('db', 'app')).toBeUndefined();

		// A module sits on its host's deck and moves with it.
		const intake = floor.mount('app', 'in', { col: 0, row: 0 }, 'right', 'intake');
		const roof = buildings.nodejs.deck;
		if (!roof) throw new Error("A server platform carries a module deck");
		// The corner cell's center is half a cell in from the roof's corner.
		const half = app.footprint().tiles / 2;
		const corner = { u: -half + half / roof.cols, v: -half + half / roof.rows };
		expect(intake?.worldPosition()).toEqual({ ...corner, z: roof.rise });
		expect(floor.mount('app', 'turn', { col: 0, row: 0 })).toBeUndefined();
		expect(floor.mount('db', 'turn', { col: 0, row: 0 })).toBeUndefined();
		expect(floor.move('app', { u: -10, v: 2, z: 0 })).toBe(true);
		expect(intake?.worldPosition().u).toBeCloseTo(-10 + corner.u);

		// One building can differ from its type's footprint, such as a resized
		// platform; collisions use its own size, and a gap keeps an aisle.
		const wide = floor.place('nodejs', { u: 20, v: 0, z: 0 }, { id: 'wide', size: { tiles: 8, depth: 4 } });
		expect(wide?.footprint()).toEqual({ tiles: 8, depth: 4 });
		// A resized roof can carry one cell per tile.
		const deck = new Platform('deck', 'nodejs', { u: 0, v: 0, z: 0 }, undefined, { tiles: 3, depth: 2 }, { cols: 3, rows: 2 });
		expect(deck.cellPosition({ col: 2, row: 1 })).toEqual({ u: 1, v: 0.5, z: roof.rise });
		expect(floor.occupied({ u: 26, v: 0, z: 0 }, { tiles: 3 })).toBeUndefined();
		expect(floor.occupied({ u: 26, v: 0, z: 0 }, { tiles: 3 }, undefined, 1)?.id).toBe('wide');

		const record = floor.toRecord();
		expect(Floor.fromRecord(JSON.parse(JSON.stringify(record))).toRecord()).toEqual(record);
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
		expect(third?.program?.grid.filter(Boolean).map(b => b!.kind).sort()).toEqual(['in', 'read', 'reply', 'turn', 'turn', 'turn']);
		// Every request crossed a platform's modules, In to Call and on from the Call to the Reply.
		const walk = coarse.world.traffic.walks!.find(w => w.trace.end < 2400)!.trace;
		expect(walk.steps.map(s => third!.program!.grid[s.index]!.kind)).toEqual(['in', 'turn', 'turn', 'read', 'turn', 'reply']);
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
		// Lifting the Call unplugs the database cable: the service stops reaching storage.
		const call = served.floor.toRecord().buildings.find(b => b.id === 'app')!.modules!.find(m => m.type === 'read')!;
		expect(served.run({ kind: 'unmount', id: call.id, host: 'app' })).toBeUndefined();
		expect(served.world.board.links.map(([a, b]) => a + '>' + b)).toEqual(['modem>app']);
		// A cable seated on an edge cell with no Call carries nothing, even with a Call elsewhere.
		expect(served.run({ kind: 'mount', ...call, host: 'app', type: 'read' })).toBeUndefined();
		expect(served.run({ kind: 'disconnect', id: 'c2' })).toBeUndefined();
		expect(served.run({ kind: 'connect', id: 'c3', from: 'app', to: 'db', seats: { from: { side: 'u+', cell: 2 } } })).toBeUndefined();
		expect(served.world.board.links.map(([a, b]) => a + '>' + b)).toEqual(['modem>app']);
		// A broken belt stops the tray where the path breaks, and every request fails with the reason.
		const broken: FloorRecord = { ...start, buildings: start.buildings.map(b => b.id === 'app' ? { ...b, modules: b.modules!.filter(m => m.type !== 'reply') } : b) };
		const stalled = LiveFloor.open({ ...floorSetup, start: broken });
		stalled.advanceTo(1500);
		expect(stalled.world.meters.value('uptime')).toBe(0);
	});
	it('lets modules express a cache-aside read: each Call asks only the machine it is cabled to and leaves by found or miss', () => {
		const at = (type: string, col: number, row: number, direction: 'up' | 'right' | 'down' | 'left') =>
			({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction });
		// In, up to a Call on the cache. Found goes down to the Reply. Miss goes to a Call on the database, whose row
		// goes to a second Call on the cache, which keeps it, and on to the same Reply.
		const modules = [
			at('in', 0, 3, 'up'), at('turn', 0, 2, 'up'), at('turn', 0, 1, 'up'), at('read', 0, 0, 'up'),
			at('turn', 1, 1, 'down'), at('turn', 1, 2, 'down'), at('reply', 1, 3, 'right'),
			at('turn', 2, 1, 'right'), at('turn', 3, 1, 'up'), at('read', 3, 0, 'up'),
			at('turn', 4, 1, 'right'), at('turn', 5, 1, 'right'), at('read', 6, 1, 'right'),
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
				{ id: 'look', type: 'cable', from: 'app', to: 'cache', seats: { from: { side: 'v-', cell: 0 } } },
				{ id: 'query', type: 'cable', from: 'app', to: 'db', seats: { from: { side: 'v-', cell: 3 } } },
				{ id: 'keep', type: 'cable', from: 'app', to: 'cache', seats: { from: { side: 'u+', cell: 1 } } },
			],
		};
		const { board: _board, ...rest } = setup();
		const floorSetup: LiveFloorSetup = { ...rest, start, timeline: { events: [] } };
		const live = LiveFloor.open(floorSetup);
		live.advanceTo(3000);
		const app = live.world.board.nodes.find(n => n.id === 'app')!;
		const calls = app.program!.grid.filter(b => b?.kind === 'read').map(b => b!.to);
		expect(calls).toEqual([['cache'], ['db'], ['cache']]);
		const kinds = (w: { steps: readonly { index: number }[] }) => w.steps.map(s => app.program!.grid[s.index]!.kind).join(' ');
		const walks = live.world.traffic.walks!.filter(w => w.trace.end < 2900).map(w => kinds(w.trace));
		const hit = 'in turn turn read turn turn reply';
		const miss = 'in turn turn read turn turn read turn turn read turn turn turn turn turn reply';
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
		expect([...coldWalks]).toEqual(['in turn turn read turn turn read turn turn turn turn turn reply']);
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
		const at = (type: string, col: number, row: number, direction: 'up' | 'right' | 'down' | 'left') =>
			({ id: 'app/' + col + ',' + row, type, cell: { col, row }, direction });
		// In, a Query Builder, a Call. The rows come up the found lift and go down through a Pack to the Reply.
		const layout = (query = 'query', pack = 'pack') => [
			at('in', 0, 3, 'up'), at('turn', 0, 2, 'up'), at(query, 0, 1, 'up'), at('read', 0, 0, 'up'),
			at('turn', 1, 1, 'down'), at(pack, 1, 2, 'down'), at('reply', 1, 3, 'right'),
		];
		const floor = (modules: ReturnType<typeof layout>, cache = false): FloorRecord => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 4, depth: 4 }, modules },
				{ id: 'db', type: 'postgresql', at: { u: 18, v: 0 } },
				...(cache ? [{ id: 'cache', type: 'redis', at: { u: 8, v: -8 } }] : []),
			],
			cables: [
				{ id: 'in', type: 'cable', from: 'modem', to: 'app' },
				{ id: 'query', type: 'cable', from: 'app', to: 'db' },
				...(cache ? [{ id: 'look', type: 'cable' as const, from: 'app', to: 'cache' }] : []),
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
		expect([...shapes].sort()).toEqual(['in turn query read turn pack #1', 'read turn pack #2', 'read turn pack reply page']);
		// Each row is the processor's work and the list is the database's: the same page costs more than one keyed read.
		const keyed = LiveFloor.open({ ...feed, classes: rest.classes, start: floor(layout()) });
		keyed.advanceTo(3000);
		expect(listed.live.world.meters.value('p95')).toBeGreaterThan(keyed.world.meters.value('p95') ?? Infinity);
		// Without the Query Builder the Call fetches one row, and the page is short.
		expect(open(floor(layout('turn'))).uptime).toBe(0);
		// Without the Pack the rows reach the Reply loose, and it sends none of them.
		const loose = open(floor(layout('query', 'turn')));
		expect(loose.uptime).toBe(0);
		expect(loose.trays.some(t => t.stop === 'loose-rows')).toBe(true);
		// A cache keeps the page whole: a hit comes back as one tray and passes the Pack alone.
		const cached = open(floor(layout(), true));
		expect(cached.uptime).toBeGreaterThan(90);
		expect(cached.trays.map(t => t.kinds)).toContain('in turn query read turn pack reply');
		expect(cached.trays.map(t => t.kinds)).toContain('read turn pack reply');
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
					at('in', 0, 3, 'up'), at('turn', 0, 2, 'up'), at('turn', 0, 1, 'up'), at('read', 0, 0, 'up'),
					at('turn', 1, 1, 'down'), at('turn', 1, 2, 'down'), at('reply', 1, 3, 'right'),
					at('turn', 2, 1, 'right'), at('turn', 3, 1, 'up'), at('read', 3, 0, 'up'),
					at('turn', 5, 1, 'right'), at('read', 6, 1, 'right'),
					at('turn', 4, 2, 'left'), at('turn', 3, 2, 'left'), at('turn', 2, 2, 'left'), ...fill] },
				{ id: 'cache', type: 'redis', at: { u: 8, v: -8 } },
				{ id: 'db', type: 'postgresql', at: { u: 18, v: 0 } },
			],
			cables: [
				{ id: 'in', type: 'cable', from: 'modem', to: 'app' },
				{ id: 'look', type: 'cable', from: 'app', to: 'cache', seats: { from: { side: 'v-', cell: 0 } } },
				{ id: 'query', type: 'cable', from: 'app', to: 'db', seats: { from: { side: 'v-', cell: 3 } } },
				{ id: 'keep', type: 'cable', from: 'app', to: 'cache', seats: { from: { side: 'u+', cell: 1 } } },
			],
		}) satisfies FloorRecord;
		// In line, the reply waits for the cache to keep the row. Split, one tray replies while the other fills the cache.
		const inline = run(aside([at('turn', 4, 1, 'right'), at('turn', 5, 2, 'left')]));
		const split = run(aside([at('splitter', 4, 1, 'down'), at('empty', 5, 2, 'left')]));
		expect(inline.uptime).toBeGreaterThan(90);
		expect(split.uptime).toBeGreaterThan(90);
		const shapes = new Set(split.trays.map(t => split.kinds(t.steps)));
		// The tray that came in ends at the Splitter, and the two that leave it go their own ways.
		expect(shapes).toContain('in turn turn read turn turn read splitter');
		expect(shapes).toContain('splitter turn read empty');
		expect(shapes).toContain('splitter turn turn turn turn reply');
		// The fill still happens: later reads of the key are answered by the cache.
		expect(shapes).toContain('in turn turn read turn turn reply');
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
					at('in', 0, 2, 'right'), at('splitter', 1, 2, 'right'), at('turn', 1, 1, 'up'), at('read', 1, 0, 'up'),
					at('turn', 2, 1, 'down'), at(merge, 2, 2, 'right'), at('turn', 3, 2, 'right'), at('reply', 4, 2, 'right')] },
				{ id: 'db', type: 'postgresql', at: { u: 18, v: 0 } },
			],
			cables: [{ id: 'in', type: 'cable', from: 'modem', to: 'app' }, { id: 'query', type: 'cable', from: 'app', to: 'db' }],
		});
		const joined = run(gather('merge'));
		expect(joined.uptime).toBeGreaterThan(90);
		const waited = joined.trays.find(t => t.steps.at(-1)?.merge && !t.mergeInputs)!;
		const one = joined.trays.find(t => t.mergeInputs)!;
		expect(joined.kinds(waited.steps)).toBe('splitter merge');
		expect(waited.parkedAtMerge).toBe(false);
		expect(joined.kinds(one.steps)).toBe('merge turn reply');
		expect(one.mergeInputs!.map(t => joined.kinds(t.steps))).toEqual(['splitter merge', 'splitter turn read turn merge']);
		// A belt in the Merge's place lets the empty tray through first: it reaches the Reply with nothing and stops there.
		expect(run(gather('turn')).trays.some(t => t.stop === 'no-value')).toBe(true);

		// A page of two stores' records needs a Call on each. With one Call it is turned away.
		const two = (second: boolean): FloorRecord => ({
			buildings: [
				{ id: 'modem', type: 'modem', at: { u: 0, v: 0 } },
				{ id: 'app', type: 'nodejs', at: { u: 8, v: 0 }, size: { tiles: 7, depth: 4 }, modules: [
					at('in', 0, 3, 'up'), at('turn', 0, 2, 'up'), at('turn', 0, 1, 'up'), at('read', 0, 0, 'up'),
					...(second ? [at('turn', 1, 1, 'right'), at('turn', 2, 1, 'right'), at('turn', 3, 1, 'up'), at('read', 3, 0, 'up'),
						at('turn', 4, 1, 'down'), at('reply', 4, 2, 'right')] : [at('turn', 1, 1, 'down'), at('reply', 1, 2, 'right')])] },
				{ id: 'profiles', type: 'postgresql', at: { u: 8, v: -8 } },
				{ id: 'feeds', type: 'postgresql', at: { u: 18, v: 0 } },
			],
			cables: [
				{ id: 'in', type: 'cable', from: 'modem', to: 'app' },
				{ id: 'a', type: 'cable', from: 'app', to: 'profiles', seats: { from: { side: 'v-', cell: 0 } } },
				...(second ? [{ id: 'b', type: 'cable' as const, from: 'app', to: 'feeds', seats: { from: { side: 'v-' as const, cell: 3 } } }] : []),
			],
		});
		const both = [{ ...rest.classes[0], sources: 2 }];
		expect(run(two(true), both).uptime).toBeGreaterThan(90);
		expect(run(two(false), both).uptime).toBe(0);

		// Trays saved apart, one of them waiting in the Merge, meet again after a restore.
		const whole: LiveFloorSetup = { ...feed, start: gather('merge') };
		for (const stop of [1203.5, 1850.25]) {
			const half = LiveFloor.replay(whole, [], stop);
			const resumed = LiveFloor.restore(whole, JSON.parse(JSON.stringify(half.checkpoint())));
			resumed.advanceTo(3000);
			expect(outcome(resumed.world)).toEqual(outcome(joined.live.world));
		}
	});
});
