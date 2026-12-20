import { describe, expect, it, vi } from 'vitest';
import { cell, emptyDeck, key, paint, source, wire, type Layout, type Tool } from '../../shipyard/layout';
import { AIWorkload } from '../../campaign/ai-workload';
import { lineAt, lineTotals, nextReady, runLine, type LineHost } from '../infrastructure/service-line';
import { host, workload, type Demand } from '../infrastructure/plan';
import { InfrastructureRun } from '../infrastructure/runtime';
import { runScale, type ScalePolicy } from '../../pallet/works/scale-run';
import { copyAt, findRead, findTrip, lineTrip, saveTrip } from '../infrastructure/line-trip';
import { Engine } from '../engine/engine';
import { LiveWorld, type JournalEntry, type LiveSetup } from '../live/world';
import { Schedule } from '../live/timeline';
import { Streak } from '../live/streak';
import { LiveFloor, type FloorJournalEntry, type LiveFloorSetup } from '../live/live-floor';
import { hourly, starter } from '../../factory/topology';
import { Floor, Platform, buildings, type FloorRecord } from '../placeables';
import { PacketLine, stockRoute } from '../resources/packet-line';
import { BatchJournal } from '../resources/batch-journal';
import { ClassStats } from '../../factory/class-stats';
import { ViewCounts } from '../../factory/view-counts';
import { FiniteRun } from '../engine/finite-run';
import { DurableWork } from '../resources/durable-work';
import { runRefundWorkflow, type RefundLoad, type RefundPolicy } from '../resources/refund-workflow';
import { type Row } from '../resources/rows';
import { addSite, install, referenceCity, wire as cityWire } from '../../factory/city/network';
import { initial as cityInitial, type CitySample } from '../../factory/city/state';
import { CityWorld } from '../../factory/city/world';
import type { RecordOffer } from '../../factory/city/linked-tables';
import { ConnectionPool } from '../../factory/connection-pool';
import { QueryTable, type TableBatch } from '../resources/query-table';
import { querySnapshot, runQueries, type TableRoute } from '../resources/query-line';
import { lastSeen, observe, type ObservedRevision } from '../resources/observed-revision';
import { belt, defaultRoof, intake, lookupGrid, reply, resizeProgram, roofGrid } from '../resources/node-program';
import { needsRoofUpgrade, upgradePrograms } from '../resources/roof-upgrade';
import { gridHost, runGrid, tileOwners, type Grid, type GridIO, type Trace } from '../resources/module-grid';
import { runRecipes } from '../resources/recipe-line';
import { Reservations } from '../resources/reservations';
import { AssemblyCatalog, type Part } from '../resources/assembly';
import { assembleCollection } from '../resources/collection-assembly';
import { ClientAgent, clientsAt } from '../resources/client';
import { inspectOrder, inspectPage, piece } from '../resources/order';
import { packPage } from '../resources/packing-slip';
import { FeedProjection, PublicationHistory } from '../resources/feed-projection';
import { bindBoard } from '../../pallet/works/catalog';
import { campaign } from '../../pallet/works/course';
import { path, type PathCard } from '../../pallet/works/path';
import { programFor, programPins, programSockets, restoreRoof } from '../../pallet/works/roof-program';
import { record, resume } from '../../pallet/works/progress';
import { workshopBoards } from '../../pallet/works/workshop-boards';
import { line } from '../../pallet/works/line';
import { withServerPool } from '../../pallet/works/line-cards';
import { messageHopMs } from '../traffic';
import { connect, emptyBuild, placeBuilding, topology } from '../../pallet/works/build-graph';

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

it('keeps an outbound drop in flight across a city checkpoint without admitting it', () => {
	const layout = referenceCity();
	const { from, to } = layout.cables.find(cable => cable.from === 'fiber')!;
	const rows: CitySample[] = [], replay: CitySample[] = [];
	const state = cityInitial({ ...layout, linkLoss: [{ from, to, probability: 1 }] }, []);
	const world = new CityWorld(state, sample => rows.push(sample));
	const id = world.act('search', { at: 400 });
	world.advanceTo(401);
	const restored = new CityWorld(JSON.parse(world.save()), sample => replay.push(sample));
	world.advanceTo(2000);
	restored.advanceTo(2000);
	expect(replay).toEqual(rows);
	expect(rows).toMatchObject([{ id, ok: false, ms: 1200, units: [from] }]);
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

it('keeps a provider effect distinct from the customer receipt across loss and a worker restart', () => {
	const load: RefundLoad = { reservations: [{ serial: 1, booking: 9, pilot: 'Rae', deposit: 20 }],
		charges: { 9: 40 }, cancel: [{ at: 0, serial: 1 }], pickup: [], duration: 4000, wait: 3000 };
	const policy: RefundPolicy = { atomic: true, recovery: 'publish', key: 'effect', ack: 'commit', retryMs: 100, checkStatus: false };
	const play = (changes: Partial<RefundLoad>) => runRefundWorkflow({ ...load, ...changes }, policy, 17);
	expect(play({ linkLoss: [{ from: '4', to: '5', probability: 1 }] })).toMatchObject({ settled: 0, confirmations: 0 });
	expect(play({ linkLoss: [{ from: '5', to: '4', probability: 1 }] })).toMatchObject({ settled: 1, confirmations: 0, duplicates: 0, providerCalls: 4 });
	const restarted = play({ workerRestart: [230, 300] });
	expect(restarted).toMatchObject({ settled: 1, confirmations: 1, duplicates: 0, providerCalls: 2 });
	expect(restarted.marks.some(mark => mark.text.includes('Original provider receipt reused'))).toBe(true);
});

it('publishes a durable archive intent only when its revision commits', () => {
	const archive = new DurableWork<string, number, string>();
	archive.commit('Borealis', 1);
	expect([...archive.pending()]).toEqual([]);
	archive.commit('Borealis', 2, 'publish edition 2');
	expect([archive.get('Borealis'), ...archive.pending()]).toEqual([2, ['Borealis', 'publish edition 2']]);
	archive.complete('Borealis');
	expect([archive.get('Borealis'), ...archive.pending()]).toEqual([2]);
});

it('separates a saved query at nine tiles without moving another handler or discarding a blocked fit', () => {
	const size = { width: 8, height: 8 };
	const saved = roofGrid({
		8: { ...intake, direction: 0 },
		9: belt(0), 10: belt(0), 11: belt(0), 12: belt(0), 13: belt(0),
		14: { kind: 'filter', direction: 0, found: 0 },
		15: { kind: 'read', direction: 0, source: 'storage', query: { field: 'tank', limit: 3 } },
		22: reply, 30: reply,
	}, size);
	const peer = lookupGrid('storage', undefined, false, size);
	const blocked = upgradePrograms({ old: saved, peer }, size, () => false);
	expect(blocked.blocked).toEqual(['old']);
	expect(blocked.programs.old).toBe(saved);
	expect(blocked.size).toEqual(size);
	const migrated = upgradePrograms({ old: saved, peer }, size, candidate => candidate.width <= 9 && candidate.height === 8);
	expect(migrated.blocked).toEqual([]);
	expect(migrated.size).toEqual({ width: 9, height: 8 });
	expect(migrated.programs.old?.[15]).toBe(saved[14]);
	expect(migrated.programs.old?.[16]).toMatchObject({ kind: 'query', query: { field: 'tank', limit: 3 } });
	expect(migrated.programs.old?.[17]).toEqual({ kind: 'read', direction: 0, source: 'storage' });
	expect(migrated.programs.peer?.[0]).toBe(peer[0]);
	expect(tileOwners(migrated.programs.old!, 9)).toBeDefined();
	expect(needsRoofUpgrade(migrated.programs.old!, 9)).toBe(false);
});

it('routes each delivery through a wired pool before service and skips busy or unplugged slots', () => {
	const card = withServerPool({
		id: 'batch', goal: 1, title: '', brief: '', lesson: '', start: [], sockets: [], goals: [],
		pads: [
			{ kind: 'app', name: 'Submit' }, { kind: 'queue', name: 'Jobs' },
			{ kind: 'worker', name: 'Left' }, { kind: 'worker', name: 'Right' },
		],
		load: { mode: 'jobs', duration: 300, lease: 1,
			work: [0, 50, 51].map((at, key) => ({ at, key, operation: 'produce', kind: 'Label', work: 20, expiry: 300 })) },
	});
	const run = bindBoard(card, line.run);
	const servers = (pins: number[]) => run.measure(pins).marks.filter(m => m.op === 'work').map(m => m.pad);
	expect(servers([1, 1, 1, 0])).toEqual([2, 3, 2]);
	expect(servers([1, 1, 1, 1])).toEqual([2, 2, 3]);
	expect(servers([1, 1, 1, 2])).toEqual([3, 3, 2]);
	expect(servers([1, 1, 0, 2])).toEqual([2, 2, 2]);
	expect(servers([0, 1, 1, 0])).toEqual([]);
	const { marks } = run.measure(card.start);
	const gate = marks.find(m => m.gate === 'forward')!;
	const work = marks.find(m => m.op === 'work')!;
	expect([gate.from, gate.departed, gate.at]).toEqual([1, 0, messageHopMs]);
	expect([work.from, work.departed, work.at]).toEqual([gate.pad, gate.at, 2 * messageHopMs]);
	expect(work.deliveryId).toBe(gate.deliveryId);
});

describe('Simulation clock', () => {
	it('keeps older work in the deadline measurement when a later batch finishes first', () => {
		let next = 0;
		const views = new ViewCounts(() => ++next);
		const stats = new ClassStats([]);
		const log = new BatchJournal('stream', true);
		views.journals = new Map([['stream', log]]);
		views.append('stream', 1, 1);
		const early = views.take('stream')!;
		// A new append shares the send instant but belongs to the next batch.
		views.append('stream', 2, 5);
		const late = views.take('stream')!;
		function post(batch: typeof early, start: number, at: number) {
			const trace = {
				id: batch.id, batch: batch.count, origin: batch.oldest, start, finishedAt: at,
				kind: 'read' as const, op: 'count' as const, key: 0, ms: Math.round(at - start),
				steps: [{ name: 'Log', node: 'stream', wait: 0 }], version: 0, expected: 0, ok: true,
			};
			views.counted(trace, at);
			stats.observe(trace);
		}
		expect(stats.worstCountDelay(8, [log])).toBeNaN();
		post(late, 6, 9);
		expect(stats.worstCountDelay(11.25, [log])).toBe(10.25);
		post(early, 5, 12.25);
		expect(stats.worstCountDelay(20, [log])).toBe(11.25);
		expect(log.at(20).pending).toBe(0);
		expect(log.at(9)).toMatchObject({ counted: 1, pending: 1, oldestPendingMs: 8 });
	});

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

	it('separates capacity waits from deliveries and follows the same offered read after a refit', () => {
		const policy: ScalePolicy = { warm: 1, reserved: 2, limit: 4, base: 8, max: 8, zones: 2 };
		const demand: Demand = {
			duration: 10, requests: [{ service: 'web', version: 1, at: 2, until: 9, rate: 120, deadline: 100 }],
			faults: [{ kind: 'shortage', target: 'West', at: 0, until: 4 }, { kind: 'host', target: 'H17', at: 0, until: 2 }],
		};
		const cold = runScale(policy, demand, 52);
		expect(cold.at(0)).toMatchObject({ waiting: 7, warming: 1 });
		expect(cold.at(8000).constraints).toEqual([{ kind: 'limit', host: 2, count: 4 }]);
		const waits = cold.at(0).constraints;
		expect(waits.map(w => w.kind).sort()).toEqual(['boot', 'limit', 'power', 'sold']);
		const boot = waits.find(w => w.kind === 'boot')!.host;
		const placed = cold.nextHostChange(0, boot)!;
		const ready = cold.nextHostChange(placed, boot)!;
		expect(cold.at(ready).hosts[boot]).toMatchObject({ pod: 'ready', served: 0 });
		expect(cold.firstReturnAfterStart(ready, boot)).toBeGreaterThan(ready);
		const warm = runScale({ ...policy, warm: 4, reserved: 0 }, demand, 52);
		const miss = cold.failure!;
		expect(cold.recheck(miss)).toMatchObject({ at: miss.at, kind: 'missed' });
		expect(warm.recheck(miss)).toMatchObject({ ordinal: miss.ordinal, kind: 'served' });
		expect(warm.recheck({ ...miss, dispatched: miss.dispatched + 1 })).toBeUndefined();
	});

	it('admits a host only through its explicit fiber to a reachable panel', () => {
		const stroke = (plan: Layout, tool: Tool, a: number, b = a) =>
			paint(plan, { tool, lease: 'warm', from: cell(a), to: cell(b) }).plan;
		const tap = key(16, 2), server = key(17, 2);
		const bare = stroke(stroke(emptyDeck(), 'cable', source, tap), 'api', server);
		const fitted = stroke(bare, 'panel', tap);
		const linked = stroke(fitted, 'fiber', server, tap);
		const cut = stroke(linked, 'remove', key(16, 1));
		for (const state of [bare, stroke(bare, 'fiber', server, tap), fitted, cut, stroke(linked, 'remove', tap)]) {
			expect(wire(state).index[server]).toBe(-1);
			expect(wire(state).path(source, server)).toEqual([]);
		}
		const network = wire(stroke(cut, 'cable', key(16, 1)));
		expect(network.path(source, server)).toEqual([source, key(16, 1), tap, server]);
		expect(network.path(server, source)).toEqual(network.path(source, server).reverse());
		expect(network.hosts[network.index[server]].role).toBe('api');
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
	it('derives roles from a placed construction: wired hosts share the work, an unwired host idles', () => {
		const palette = [{ type: 'nodejs', kind: 'app', name: 'Node.js' }, { type: 'nginx', kind: 'app', name: 'LB' }] as const;
		let build = emptyBuild();
		for (const type of ['nginx', 'nodejs', 'nodejs', 'nodejs', 'nodejs'] as const) build = placeBuilding(build, type, null);
		for (const end of [2, 3, 4, 0]) build = connect(build, 1, end);
		const plan = topology({ pads: [{ kind: 'client', name: 'Dock' }], palette }, build);
		const requests = [0, 10, 20, 30, 40, 50].map((at, key) => ({ at, key }));
		const line = new PacketLine({ ...plan.load, requests }, { ...stockRoute, ...plan.route }, 1).finish();
		expect(hosts(line)).toEqual([2, 3, 4, 2, 3, 4]);
		expect(line.marks.some(m => m.pad === 5 || m.from === 5)).toBe(false);
		expect(plan.buildings.map(b => b.inPath)).toEqual([true, true, true, true, true, false]);
	});
	it('runs each host on its own program: a host without an intake stops its requests', () => {
		const palette = [{ type: 'nodejs', kind: 'app', name: 'Host' }, { type: 'nginx', kind: 'app', name: 'LB' }] as const;
		let build = emptyBuild();
		for (const type of ['nginx', 'nodejs', 'nodejs'] as const) build = placeBuilding(build, type, null);
		for (const end of [2, 3, 0]) build = connect(build, 1, end);
		const plan = topology({ pads: [{ kind: 'client', name: 'Dock' }], palette }, build);
		const served = { grid: roofGrid({ 1: { kind: 'read', direction: 3, source: 'storage' }, 4: { kind: 'in', direction: 0 }, 5: belt(3), 6: reply, 7: reply }), width: 4 };
		const bare = { grid: Array(16).fill(null), width: 4 };
		const requests = [0, 10, 20, 30].map((at, key) => ({ at, key, put: 1 }));
		const line = new PacketLine({ ...plan.load, requests }, { ...stockRoute, ...plan.route, programs: [served, bare] }, 1).finish();
		const stops = (pad: number) => line.traces.filter(t => t.pad === pad).map(t => t.stop);
		expect(stops(2)).toEqual([undefined, undefined]);
		expect(stops(3)).toEqual(['no-input', 'no-input']);
		// Without a fitted local file the same program finds no storage.
		const bare2 = new PacketLine({ ...plan.load, requests }, { ...stockRoute, ...plan.route, programs: [served, served], localStores: [true, false] }, 1).finish();
		expect(bare2.traces.filter(t => t.pad === 2).map(t => t.stop)).toEqual([undefined, undefined]);
		expect(bare2.traces.filter(t => t.pad === 3).every(t => t.stop === 'no-source')).toBe(true);
	});
});

describe('Table queries', () => {
	it('restores older SQL query settings onto the starter Builder when its old roof cannot be cropped', () => {
		const query = { fields: [{ key: '*', label: 'All' }, { key: 'author', label: 'Author' }], limits: [0, 3] };
		const roof = { offset: 0, width: 4, speed: 1, query };
		const send = { kind: 'read', direction: 3, source: 'storage' } as const;
		const savedQuery = { field: 'author', limit: 3 };
		const old = roofGrid({ 0: { ...send, query: savedQuery }, 4: intake, 5: reply, 6: reply, 20: belt(0) }, { width: 4, height: 6 });
		const starter = roofGrid({ 0: send, 4: { kind: 'query', direction: 3, query: { field: '*', limit: 0 } }, 5: reply, 6: reply, 8: intake });
		const migrated = restoreRoof(roof, programPins(old, query), programPins(starter, query));
		expect(migrated).toBeDefined();
		const { grid } = programFor(roof, migrated!);
		expect(grid[0]?.query).toBeUndefined();
		expect(grid[4]?.query).toEqual(savedQuery);
	});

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
	it('jitters rate-based public arrivals within the second and repeats the schedule after a checkpoint', () => {
		const open = () => new CityWorld(cityInitial(referenceCity(), [{ operation: 'read', perSecond: 8 }]));
		const pending = (world: CityWorld) => world.snapshot().clock!.events.flatMap(({ at, value }) =>
			'kind' in value && value.kind === 'start' && value.r.operation === 'read' ? [at] : []).sort((a, b) => a - b);
		const live = open(), comparison = open();
		live.act('read', { at: 980 });
		live.advanceTo(1);
		comparison.advanceTo(1);
		const first = pending(comparison);
		expect(first).toHaveLength(8);
		expect(pending(live)).toEqual([...first, 980]);
		for (let i = 0; i < first.length; i++) {
			expect(first[i]).toBeGreaterThan(i * 125);
			expect(first[i]).toBeLessThan((i + 1) * 125);
		}
		expect(new Set(first.slice(1).map((at, i) => Math.round(at - first[i]))).size).toBeGreaterThan(1);
		const restored = CityWorld.load(live.save());
		live.advanceTo(1001);
		restored.advanceTo(1001);
		const next = pending(live);
		expect(next).toHaveLength(8);
		expect(next).toEqual(pending(restored));
		expect(next.map(at => at - 1000)).not.toEqual(first);
	});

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

	it('responds to real capacity while keeping story and grading independent of measurements', () => {
		const card: PathCard = {
			id: 'example', goal: 1, title: 'Order', brief: '', lesson: '',
			pads: [{ kind: 'client', name: 'Input' }, { kind: 'app', name: 'App' }, { kind: 'store', name: 'DB' }],
			sockets: [], start: [], fixed: { api: 1, buffer: 0 }, limit: 1000,
			load: { requests: [{ at: 0, key: 1, put: 1 }, { at: 0, key: 2, put: 1 }] },
			check: [{ metric: 'good', target: 2 }],
		};
		const measure = (board: PathCard) => bindBoard(board, (profile, pins, seed) => {
			expect('id' in profile || 'goal' in profile || 'start' in profile).toBe(false);
			return path.run(profile, pins, seed);
		}).measure([], 42);
		const busy = measure(card);
		expect(busy.checks[0].value).toBe(1);
		expect(busy.marks.some(m => m.bufferFull === 'intake')).toBe(true);
		const renamed = measure({ ...card, id: 'other', goal: 9, title: 'Other', check: [{ metric: 'good', target: 1 }] });
		expect(renamed).toEqual({ ...busy, checks: [{ ...busy.checks[0], target: 1 }] });
		const queued = measure({ ...card, fixed: { ...card.fixed, buffer: 1 } });
		expect(queued.checks[0].value).toBe(2);
	});

	it('restores the installed roof width as part of a board checkpoint', () => {
		const grid = lookupGrid('storage');
		const size = { width: 3, height: 4 };
		const smaller = resizeProgram(grid, defaultRoof, size);
		if (typeof smaller === 'number') throw new Error('A direct lookup fits on three columns');
		const card: PathCard = {
			id: 'library', goal: 1, title: '', brief: '', lesson: '',
			pads: [{ kind: 'client', name: 'Reader' }, { kind: 'app', name: 'App' }, { kind: 'store', name: 'Library' }],
			roof: { offset: 0, width: defaultRoof.width, speed: 1 },
			sockets: programSockets(1, grid.length), start: programPins(grid), fixed: {}, limit: 1000,
			load: { initial: [{ key: 1, contents: 2 }], requests: [{ at: 0, key: 1, expect: 1 }] },
			check: [{ metric: 'good', target: 1 }],
		};
		const board = { ...bindBoard(card, path.run), rank: 'New Grad', chapter: 'Library', total: 1, key: 'library/1' };
		const storage = new Map<string, string>();
		const slot = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) };
		const pins = programPins(smaller);
		const measurement = board.measure(pins, 17, size);
		expect(measurement.checks[0].value).toBe(1);
		const renamed = bindBoard<PathCard>({ ...card, id: 'reading-room', goal: 3, check: [{ metric: 'good', target: 2 }] }, path.run);
		const regraded = renamed.measure(pins, 17, size);
		expect(regraded.checks[0]).toMatchObject({ value: 1, target: 2 });
		expect(regraded.marks).toEqual(measurement.marks);
		expect(regraded.program).toEqual(measurement.program);
		record(slot, board, pins, [], [board], 'scenarios', undefined, size);
		const saved = resume(slot, [board], 'scenarios');
		expect(saved.roofs.get(board.key)).toEqual(size);
		expect(board.measure(saved.builds.get(board.key)!, 17, saved.roofs.get(board.key))).toEqual(measurement);
		const original = board.measure(card.start, 17);
		expect(measurement.checks).toEqual(original.checks);
		expect(measurement.program?.hosts[0].traces.map(t => [t.end, t.value, t.stop])).toEqual(
			original.program?.hosts[0].traces.map(t => [t.end, t.value, t.stop]));
	});

	it('consolidates saved handlers without running a duplicate circuit or losing either edit', () => {
		const layout = referenceCity();
		const host = layout.units.find(unit => unit.id === 'app')!;
		const feed = lookupGrid('reader'), bundled = lookupGrid('writer', undefined, true);
		const empty: Grid = Array(16).fill(null);
		layout.appTemplate = { feed: lookupGrid('chat'), briefing: bundled };
		host.operations = ['briefing', 'replica', 'feed', 'private-report'];
		host.programs = { feed, briefing: bundled, read: lookupGrid('writer', 'cache'), replica: empty };
		const world = new CityWorld(cityInitial(layout, []));
		expect(layout.appTemplate).toEqual({ feed: bundled });
		expect(host.operations).toEqual(['feed', 'read']);
		expect(host.programs).toEqual({ feed, read: empty });
		expect(world.mountedProgram(host, 'briefing')?.grid).toBe(feed);
		expect(world.importHandler(host.id, 'briefing')).toBeUndefined();
		const resumed = CityWorld.load(world.save());
		const restored = resumed.net.units.get(host.id)!;
		expect(restored.programs).toEqual({ feed: bundled, read: empty });
		expect(resumed.handlerImports(restored, 'feed').map(item => item.source)).toEqual(['feed', 'briefing']);
		expect(resumed.importHandler(host.id, 'feed')).toBeUndefined();
		expect(restored.programs).toEqual({ feed, read: empty });
	});

	it('keeps an admitted request on its own grid during a handler refit and checkpoint', () => {
		const layout = referenceCity();
		layout.appTemplate = { feed: lookupGrid('chat'), read: lookupGrid('writer') };
		const source = install(layout, layout.sites[0], 'app', { x: 1664, y: 352 }, 'pilot')!;
		const size = { width: 4, height: 5 };
		const grid: Grid[number][] = Array(size.width * size.height).fill(null);
		grid[7] = { kind: 'in', direction: 2 };
		for (const index of [6, 10, 14]) grid[index] = { kind: 'turn', direction: 1 };
		grid[18] = { kind: 'read', direction: 1, source: 'writer' };
		grid[12] = grid[13] = { kind: 'reply', direction: 0 };
		Object.assign(source, { roofSize: size, programs: { feed: grid } });

		const visits: CitySample[] = [];
		const world = new CityWorld(cityInitial(layout, []), reply => visits.push(reply));
		const app = world.net.units.get('app')!;
		const links = structuredClone(layout.cables);
		const capacity = structuredClone(world.s.fleets.app);
		world.act('feed');
		world.advanceTo(8);
		expect(visits).toHaveLength(0);
		expect(world.copyHandler(source.id, app.id, 'feed')).toBeUndefined();
		expect(app.roofSize).toEqual(size);
		expect(app.programs?.read).toEqual(resizeProgram(layout.appTemplate.read!, defaultRoof, size));
		expect(world.s.fleets.app.copies.map(copy => copy.id)).toEqual(capacity.copies.map(copy => copy.id));
		expect(layout.cables).toEqual(links);
		expect(world.copyHandler(source.id, app.id, 'feed')).toMatch(/already fitted/);
		world.act('feed', { at: 30 });
		const resumed: CitySample[] = [];
		const reopened = new CityWorld(JSON.parse(world.save()), reply => resumed.push(reply));
		world.advanceTo(300);
		reopened.advanceTo(300);
		const route = (reply: CitySample) => ({
			at: reply.ms, handler: reply.handler,
			sources: reply.roof?.trace.steps.flatMap(step => step.call ? [step.call.source] : []),
		});
		expect(visits.map(route)).toEqual(resumed.map(route));
		expect(visits.map(r => route(r).sources)).toEqual([['chat'], ['writer']]);
	});

	it('distinguishes installed named routes from live service when planning a handler copy', () => {
		const layout = referenceCity();
		layout.appTemplate = { feed: lookupGrid('writer') };
		const target = install(layout, layout.sites[0], 'app', { x: 1664, y: 352 }, 'pilot')!;
		const writer = layout.units.find(unit => unit.id === 'writer')!;
		const reader = layout.units.find(unit => unit.id === 'reader')!;
		const source = layout.units.find(unit => unit.id === 'app')!;
		const circuit = lookupGrid('writer', 'reader').with(0, { kind: 'read', direction: 3, source: 'reader', target: reader.id });
		source.programs = { feed: circuit.with(7, { ...circuit[7]!, target: writer.id }) };
		expect(cityWire(layout, target, reader)).toBe('');
		const world = new CityWorld(cityInitial(layout, []));
		expect(world.handlerRollout(source.id, 'feed')).toEqual({
			wired: [], missing: [{ host: target.id, leads: [writer.id] }],
		});
		expect(world.connect(target.id, writer.id)).toBe('');
		world.toggle(reader.id);
		expect(world.net.path(target.id, reader.id)).toBeUndefined();
		expect(world.handlerRollout(source.id, 'feed')).toEqual({ wired: [target.id], missing: [] });
		const failed = layout.cables.find(cable => cable.from === target.id && cable.to === reader.id)!;
		world.removeCable(failed.id);
		expect(world.handlerRollout(source.id, 'feed')).toEqual({
			wired: [], missing: [{ host: target.id, leads: [reader.id] }],
		});
		expect(world.copyHandler(source.id, target.id, 'feed')).toBeUndefined();
		const installed = world.net.units.get(target.id)!;
		expect(world.missingHandlerLeads(target.id, 'feed', installed.programs!.feed!)).toEqual([reader.id]);
	});

	it('delivers committed feed data through a replica wire and resumes its pending apply', () => {
		function visit(stream: boolean, cut = false) {
			const layout = referenceCity();
			layout.appTemplate = { feed: lookupGrid('reader') };
			layout.units.find(unit => unit.id === 'reader')!.streamCommits = stream;
			const state = cityInitial(layout, []);
			state.owners = { feed: 'writer', message: 'writer' };
			const world = new CityWorld(state);
			world.act('message');
			world.advanceTo(115);
			expect(state.dbs.writer.posts?.[0]?.id).toBe(1);
			expect(state.copies.reader.posts).toBeUndefined();
			const resumed: CitySample[] = [];
			const reopened = new CityWorld(JSON.parse(world.save()), sample => resumed.push(sample));
			if (cut) {
				const wire = layout.cables.find(link => link.from === 'writer' && link.to === 'reader')!;
				reopened.toggle(wire.id);
			}
			reopened.act('feed', { at: 120 });
			reopened.advanceTo(400);
			const reply = resumed.find(sample => sample.operation === 'feed')!;
			expect(reply.timing?.query).toBe(100);
			expect(reply.units).toEqual(['fiber', 'gateway', 'app', 'reader']);
			return reply;
		}
		expect(visit(true).feed).toEqual({ expected: [1], returned: [1] });
		expect(visit(false).feed).toEqual({ expected: [1], returned: [] });
		expect(visit(true, true).feed).toEqual({ expected: [1], returned: [] });
	});

	it('resumes an inbox insert and merges only the reader’s followed publications', () => {
		const layout = referenceCity();
		layout.feedAudience = { authors: { Museum: ['Lee', 'Pat'], Archive: ['Lee', 'Fan A', 'Fan B'] } };
		layout.units.find(unit => unit.id === 'chat')!.inboxAudienceMax = 2;
		layout.appTemplate = { feed: roofGrid({
			0: { kind: 'read', direction: 3, source: 'chat', found: 2, resultLabel: 'A' }, 4: intake, 6: belt(0),
			7: { kind: 'read', direction: 0, source: 'writer', audienceAbove: 2, resultLabel: 'B' },
			9: reply, 10: { kind: 'pack', direction: 2,
				assembly: { recipe: 'newest-posts', inputs: { posts: 'A', additionalPosts: 'B' } } },
		}) };
		const state = cityInitial(layout, []);
		state.owners = { feed: 'writer', message: 'writer' };
		const original: CitySample[] = [];
		const world = new CityWorld(state, sample => original.push(sample));
		world.act('message', { author: 'Museum' });
		world.act('message', { author: 'Archive', at: 250 });
		world.advanceTo(1010);
		expect(state.consumers.chat).toMatchObject({ outstanding: 2, messages: 0, copyDue: 1023 });
		const saved = world.save();
		const resumed: CitySample[] = [];
		const restored = new CityWorld(JSON.parse(saved), sample => resumed.push(sample));
		for (const game of [world, restored]) {
			game.act('feed', { reader: 'Lee', at: 1100 });
			game.act('feed', { reader: 'Pat', at: 1150 });
			game.advanceTo(1700);
		}
		expect(restored.s.consumers.chat).toMatchObject({ outstanding: 0, messages: 2 });
		expect(resumed).toEqual(original.filter(sample => sample.operation === 'feed'));
		expect(resumed.map(sample => sample.feed)).toEqual([
			{ expected: [2, 1], returned: [2, 1] }, { expected: [1], returned: [1] },
		]);
		const assembled = (sample: CitySample) => sample.roof!.trace.steps.find(step => step.assembly)!.assembly!;
		expect(assembled(resumed[0])).toMatchObject({
			slots: [{ key: 'posts', input: { source: 'chat', value: { posts: [1] } } },
				{ key: 'additionalPosts', input: { source: 'writer', value: { posts: [2] } } }],
			output: { kind: 'post-page', posts: [2, 1] },
		});
		expect(assembled(resumed[1]).slots[1]).toMatchObject({ status: 'accepted', input: { value: { posts: [] } } });
		expect(resumed[0].roof?.trace.replyTrain?.cars.map(car => car.value)).toEqual(['2', '1']);
		const wrongFit: CitySample[] = [];
		const mislabeled = new CityWorld(JSON.parse(saved), sample => wrongFit.push(sample));
		const pilot = mislabeled.net.units.get('app')!;
		const fitted = pilot.programs!.feed!;
		pilot.programs = { ...pilot.programs, feed: fitted.with(7, { ...fitted[7]!, resultLabel: 'C' }) };
		mislabeled.act('feed', { reader: 'Lee', at: 1100 });
		mislabeled.advanceTo(1700);
		expect(wrongFit[0]).toMatchObject({ ok: false, detail: expect.stringContaining('Additional posts needs result B') });
		expect(assembled(wrongFit[0]).slots[1]).toMatchObject({ status: 'missing' });
		expect(wrongFit[0].roof?.trace.replyTrain).toBeUndefined();
		const wrongKind = assembleCollection({ recipe: 'newest-posts', inputs: { posts: 'B' } }, {
			B: { value: { kind: 'headline', headline: { dataset: 'archive', version: 2, deleted: false } }, source: 'Archive' },
		});
		expect(wrongKind).toMatchObject({ slots: [{ status: 'wrong-type' }, { status: 'unbound' }], error: expect.stringContaining('Post page') });
		const broken: CitySample[] = [];
		const disconnected = new CityWorld(JSON.parse(saved), sample => broken.push(sample));
		const inbox = layout.cables.find(link => link.from === 'app' && link.to === 'chat')!;
		disconnected.toggle(inbox.id);
		disconnected.act('feed', { reader: 'Lee', at: 1100 });
		disconnected.advanceTo(1700);
		expect(broken[0]).toMatchObject({ ok: false, units: ['fiber', 'gateway', 'app'] });
		expect(disconnected.s.consumers.chat.messages).toBe(2);
	});

	it('routes a refused read only through the fitted Miss path and keeps valid empty pages on Hit', () => {
		const size = { width: 4, height: 5 };
		const grid = [...lookupGrid('reader', undefined, false, size)];
		grid[0] = { ...grid[0]!, refusalOnMiss: true };
		for (const index of [6, 10, 14]) grid[index] = { kind: 'turn', direction: 1 };
		grid[18] = { kind: 'read', direction: 1, source: 'writer', found: 0, miss: 0 };
		grid[12] = { kind: 'reply', direction: 0 };

		function run(operation: 'read' | 'feed', fault: 'offline' | 'pool' | 'reply') {
			const layout = referenceCity(), app = layout.units.find(unit => unit.id === 'app')!;
			app.roofSize = size;
			app.programs = { [operation]: grid };
			const state = cityInitial(layout, []);
			state.owners = { feed: 'writer', read: 'writer' };
			const replies: CitySample[] = [];
			const world = new CityWorld(state, sample => replies.push(sample));
			if (fault === 'offline') world.toggle('reader');
			else state.pools.reader = ConnectionPool.fresh(1, 12);
			world.act(operation);
			if (fault !== 'offline') world.act(operation, { at: 15 });
			if (fault === 'reply') {
				world.advanceTo(46);
				const cable = layout.cables.find(link => link.from === 'app' && link.to === 'reader')!;
				world.toggle(cable.id);
			}
			world.advanceTo(500);
			return replies;
		}

		const headline = run('read', 'offline')[0];
		expect(headline.quality).toBe('On time');
		expect(headline.units).toEqual(['fiber', 'gateway', 'app', 'writer']);
		const local = headline.roof!.trace.steps.find(step => step.call?.refusal);
		expect(local?.call?.depart).toBe(local?.call?.returned);
		expect(local?.call?.refusal?.pool).toBeUndefined();

		const [empty, recovered] = run('feed', 'pool');
		expect(empty.feed).toEqual({ expected: [], returned: [] });
		expect(empty.roof?.trace.steps.find(step => step.call)?.call?.found).toBe(true);
		expect(empty.units).toEqual(['fiber', 'gateway', 'app', 'reader']);
		expect(recovered.quality).toBe('On time');
		expect(recovered.units).toEqual(['fiber', 'gateway', 'app', 'reader', 'writer']);
		const remote = recovered.roof!.trace.steps.find(step => step.call?.refusal);
		expect(remote?.call?.refusal?.pool).toBe('reader');
		expect(remote?.call?.returned).toBe(3 + remote!.call!.end);

		const severed = run('feed', 'reply');
		expect(severed).toHaveLength(2);
		expect(severed.every(reply => !reply.ok && !reply.units.includes('writer'))).toBe(true);
	});

	it('holds new replica admissions while an admitted query and replication finish', () => {
		const layout = referenceCity();
		layout.sites[0].hosting = 'owned';
		layout.appTemplate = { feed: lookupGrid('reader') };
		const state = cityInitial(layout, []);
		state.owners = { feed: 'writer', message: 'writer' };
		const rows: CitySample[] = [];
		const city = new CityWorld(state, sample => rows.push(sample));
		const reader = city.net.units.get('reader')!;
		reader.streamCommits = true;
		city.act('feed');
		city.advanceTo(70);
		expect(city.inspect(reader.id)).toContainEqual(['Connections in use', '1 / 2']);
		const lease = city.hourly;
		city.setReplicaHold(reader.id, true);
		city.act('feed', { at: 72 });
		city.act('message', { at: 90 });
		city.advanceTo(300);
		expect(city.hourly).toBe(lease);
		expect(city.inspect(reader.id)).toContainEqual(['Read admission', 'Held']);
		expect(state.copies.reader.posts?.[0]?.id).toBe(1);
		const [admitted, held] = rows.filter(r => r.operation === 'feed').sort((a, b) => a.id - b.id);
		expect(admitted.feed).toEqual({ expected: [], returned: [] });
		expect(admitted.units).toContain(reader.id);
		expect(held.quality).toBe('Failed');
		expect(held.detail).toBe('reader is holding new reads.');
		expect(held.units).not.toContain(reader.id);

		const resumed: CitySample[] = [];
		const reopened = new CityWorld(JSON.parse(city.save()), sample => resumed.push(sample));
		expect(reopened.inspect(reader.id)).toContainEqual(['Read admission', 'Held']);
		reopened.setReplicaHold(reader.id, false);
		reopened.act('feed');
		reopened.advanceTo(500);
		expect(resumed[0].feed).toEqual({ expected: [1], returned: [1] });
	});

	it('separates cloud billing, warm capacity, and live boot time', () => {
		const layout = referenceCity();
		layout.sites[0].hosting = 'cloud';
		layout.appTemplate = { search: lookupGrid('index') };
		const state = cityInitial(layout, []);
		const replies: CitySample[] = [];
		const city = new CityWorld(state, reply => replies.push(reply));
		city.setCloudCapacity('app', { min: 1, reserved: 2 });
		expect(city.inspect('app')).toContainEqual(['Ready / maximum', '1 / 3']);
		const send = (world: CityWorld, at: number, count: number) => {
			for (let i = 0; i < count; i++) world.act('search', { at: at + i });
			world.advanceTo(at + 500);
		};
		send(city, 20, 14);
		expect(replies.filter(reply => reply.admissionRefusal === 'app')).toHaveLength(2);
		expect(city.inspect('app')).toContainEqual(['Refused this second', 2]);
		const lease = city.hourly;
		city.setCloudCapacity('app', { min: 2, reserved: 2 });
		const resumed = new CityWorld(JSON.parse(city.save()));
		resumed.advanceTo(1900);
		expect(resumed.inspect('app')).toContainEqual(['Pods', 'ready v1 · starting · ready at 5 s']);
		expect(resumed.inspect('app')).toContainEqual(['Ready / maximum', '1 / 3']);
		resumed.advanceTo(5001);
		expect(resumed.inspect('app')).toContainEqual(['Ready / maximum', '2 / 3']);
		expect(resumed.hourly).toBe(lease);
		resumed.advanceTo(6001);
		expect(resumed.inspect('app')).toContainEqual(['Ready / maximum', '2 / 3']);

		const elastic = new CityWorld(cityInitial(structuredClone(layout), []));
		send(elastic, 20, 9);
		elastic.advanceTo(9001);
		expect(elastic.inspect('app')).toContainEqual(['Ready / maximum', '2 / 3']);
		elastic.advanceTo(10001);
		expect(elastic.inspect('app')).toContainEqual(['Ready / maximum', '1 / 3']);

		const warm = new CityWorld(cityInitial(structuredClone(layout), []));
		warm.setCloudCapacity('app', { min: 2, reserved: 1 });
		expect(warm.inspect('app')).toContainEqual(['Ready / maximum', '2 / 3']);
		send(warm, 20, 14);
		expect(warm.inspect('app')).not.toContainEqual(['Refused this second', 2]);
	});

	it('loses a booked Pod stroke when a host is power cycled between events', () => {
		const layout = referenceCity();
		layout.sites[0].hosting = 'cloud';
		const grid = lookupGrid('index');
		layout.appTemplate = { search: grid, publish: lookupGrid('writer') };
		const replies: CitySample[] = [];
		const world = new CityWorld(cityInitial(layout, []), reply => replies.push(reply));
		world.act('search', { at: 10 });
		world.advanceTo(18);
		const admitted = world.roofTraces('app', 'search', grid);
		expect(admitted).toHaveLength(1);
		expect(world.roofHasMotion('app', 'search')).toBe(true);
		expect(world.roofHasMotion('app', 'publish')).toBe(false);
		const oldPod = world.s.fleets.app.copies[0].id;
		world.toggle('app');
		expect(world.roofTraces('app', 'search', grid)).toHaveLength(0);
		expect(world.roofHasMotion()).toBe(false);
		world.toggle('app');

		const resumed = new CityWorld(JSON.parse(world.save()), reply => replies.push(reply));
		resumed.act('search', { at: 35 });
		resumed.advanceTo(1100);
		expect(replies[0]).toMatchObject({ units: ['fiber', 'gateway', 'app'], timing: { cpu: 2 },
			routeFailure: { kind: 'interrupted-host', station: 'app' }, quality: 'Failed' });
		expect(replies[1]).toMatchObject({ units: ['fiber', 'gateway'],
			routeFailure: { kind: 'no-app-route', station: 'gateway' }, quality: 'Failed' });
		expect(resumed.inspect('app')).toContainEqual(['Pods', 'starting · ready at 5 s']);
		resumed.advanceTo(5001);
		resumed.act('search');
		resumed.advanceTo(5300);
		expect(replies[2]).toMatchObject({ units: ['fiber', 'gateway', 'app', 'index'], quality: 'On time' });
		expect(replies[2].roof?.pod).not.toBe(oldPod);

		const version = resumed.s.dbs.writer.version;
		resumed.act('publish');
		resumed.advanceTo(5340);
		expect(resumed.s.dbs.writer.version).toBe(version);
		resumed.toggle('app');
		resumed.advanceTo(5500);
		expect(resumed.s.dbs.writer.version).toBe(version + 1);
		expect(replies[3]).toMatchObject({ units: ['fiber', 'gateway', 'app', 'writer'],
			detail: 'Acknowledgement lost after commit.', quality: 'Failed' });
	});

	it('keeps a scheduled outage in a checkpoint but out of the installed wiring', () => {
		const layout = referenceCity();
		const lead = layout.cables.find(c => c.from === 'fiber')!;
		const rows: CitySample[] = [], replay: CitySample[] = [];
		const city = new CityWorld(cityInitial(layout, []), row => rows.push(row));
		const inFlight = city.act('search', { at: 998 });
		const blocked = city.act('search', { at: 1000 });
		const between = city.act('search', { at: 1500 });
		const recovered = city.act('search', { at: 2000 });
		// Booked after the offers and in reverse. Neither boundary should admit traffic before repair.
		expect(city.scheduleOutage({ target: lead.id, start: 1500, end: 2000 })).toBe(true);
		expect(city.scheduleOutage({ target: lead.id, start: 1000, end: 1500 })).toBe(true);
		city.advanceTo(1000.5);
		expect(rows).toMatchObject([{ id: blocked, ok: false, ms: 0 }]);
		expect(city.designLayout().cables.find(c => c.id === lead.id)?.online).toBe(true);
		expect(lead.online).toBe(false);
		const saved = city.save();
		const resumed = new CityWorld(JSON.parse(saved), row => replay.push(row));
		city.advanceTo(2500);
		resumed.advanceTo(2000);
		resumed.advanceTo(2500);
		expect(replay).toEqual(rows.slice(1));
		expect(replay).toMatchObject([
			{ id: inFlight, ok: false, ms: 3 }, { id: between, ok: false, ms: 0 }, { id: recovered, ok: true }
		]);
		const manual = CityWorld.load(saved);
		manual.toggle(lead.id); // Repair early, then deliberately cut the lead again.
		manual.toggle(lead.id);
		manual.advanceTo(2500);
		expect(manual.net.cables.get(lead.id)?.online).toBe(false);
	});

	it('measures WAN interruption, offline bookings and congestion on the actual bridge', () => {
		const cases = ['interrupted', 'offline', 'at-capacity', 'host-offline', 'healthy'] as const;
		for (const incident of cases) {
			const layout = referenceCity();
			const far = addSite(layout, { x: 0, y: 832 })!;
			const homePort = install(layout, layout.sites[0], 'uplink', { x: 160, y: 96 }, 'home-port')!;
			const farPort = layout.units.find(unit => unit.site === far.id)!;
			const app = layout.units.find(unit => unit.id === 'app')!;
			Object.assign(app, { site: far.id, x: 320, y: 160 });
			layout.appTemplate = { search: lookupGrid('index') };
			expect(cityWire(layout, homePort, farPort)).toBe('');
			const wan = layout.cables.at(-1)!;
			const rows: CitySample[] = [];
			const city = new CityWorld(cityInitial(layout, []), reply => rows.push(reply));
			if (incident === 'host-offline') city.toggle(app.id);
			if (incident === 'offline') city.toggle(wan.id);
			if (incident === 'at-capacity') {
				wan.bandwidth = 1;
				city.act('search', { at: 15 });
			}
			city.act('search', { at: 10 });
			if (incident === 'interrupted') {
				city.advanceTo(20);
				city.removeCable(wan.id);
			}
			city.advanceTo(300);
			const first = rows[0];
			if (incident === 'healthy') {
				expect(first).toMatchObject({ units: ['fiber', 'gateway', 'app', 'index'], quality: 'On time' });
				expect(first.wanFailure).toBeUndefined();
			} else {
				expect(first).toMatchObject({ units: ['fiber', 'gateway'], quality: 'Failed' });
				if (incident === 'host-offline') expect(first.wanFailure).toBeUndefined();
				else expect(first.wanFailure).toEqual({ kind: incident, link: wan.id });
			}
		}
	});

	it('requires an actual SQL commit and records a replica confirmation on its return path', () => {
		const primary = lookupGrid('writer');
		const paired = primary.with(0, { ...primary[0]!, writeAck: 'replica' });
		function start(publish: Grid, requireReplicaAck: boolean) {
			const layout = referenceCity();
			layout.appTemplate = { publish, location: primary };
			const receipts: CitySample[] = [];
			const observe = (sample: CitySample) => receipts.push(sample);
			const city = new CityWorld(cityInitial(layout, []), observe);
			city.act('publish', { at: 100, requireReplicaAck });
			city.act('location', { at: 400 });
			return { city, receipts, observe, lead: layout.cables.find(c => c.from === 'writer' && c.to === 'reader')! };
		}
		const local = start(primary, false), required = start(primary, true);
		local.city.advanceTo(800);
		required.city.advanceTo(800);
		expect(required.receipts[0]).toMatchObject({ ms: local.receipts[0].ms, units: local.receipts[0].units,
			sqlCommit: local.receipts[0].sqlCommit, quality: 'Incorrect' });
		expect(required.city.s.dbs).toEqual(local.city.s.dbs);
		const twin = start(paired, true);
		twin.city.advanceTo(800);
		const delivered = twin.receipts[0];
		const copy = delivered.sqlCommit!;
		expect(delivered).toMatchObject({ quality: 'On time', timing: { replicaApply: 20 },
			sqlCommit: { writer: 'writer', replica: 'reader', required: 'replica' } });
		expect(copy.appliedAt! - copy.committedAt).toBe(23);
		expect(copy.acknowledgedAt! - copy.appliedAt!).toBe(3);
		expect(twin.receipts[1].sqlCommit?.required).toBe('local');
		const cut = start(paired, true);
		cut.city.advanceTo(copy.appliedAt! + 1);
		const resumed = new CityWorld(JSON.parse(cut.city.save()), cut.observe);
		resumed.toggle(cut.lead.id);
		resumed.advanceTo(800);
		expect(cut.receipts[0]).toMatchObject({ quality: 'Failed', sqlCommit: { appliedAt: copy.appliedAt } });
		expect(cut.receipts[0].sqlCommit?.acknowledgedAt).toBeUndefined();
		expect(resumed.s.copies.reader.version).toBe(2);
		const blank = start(roofGrid({ 4: { ...intake, direction: 0 }, 5: reply }), true);
		blank.city.advanceTo(390);
		expect(blank.receipts[0]).toMatchObject({ quality: 'Failed', detail: 'app · Module 6 · Reply has no result.' });
		expect(blank.city.s.dbs.writer.version).toBe(1);
	});

	it('retries one upload through a replacement app with a storage-owned receipt', () => {
		for (const [cut, keep, expectedFiles] of [[34, true, 1], [38, true, 1], [38, false, 2]] as const) {
			const layout = referenceCity();
			layout.appTemplate = { upload: lookupGrid('object'), search: lookupGrid('index') };
			const rows: CitySample[] = [];
			const world = new CityWorld(cityInitial(layout, []), reply => rows.push(reply));
			world.setUploadReceiptReuse('object', keep);
			world.act('upload', { at: 10, manual: false });
			world.advanceTo(cut);
			const cable = layout.cables.find(c => c.from === 'app' && c.to === 'object')!;
			world.toggle(cable.id);
			world.advanceTo(240);
			const [first] = rows;
			expect(first).toMatchObject({ quality: 'Failed', upload: { intent: 1, store: 'object' } });
			expect(world.s.objects.object.uploads).toBe(cut < 36 ? 0 : 1);

			const next = new CityWorld(JSON.parse(world.save()), reply => rows.push(reply));
			const spare = next.build(layout.sites[0].id, 'app', { x: 1760, y: 352 })!;
			expect(next.connect('gateway', spare.id)).toBe('');
			expect(next.connect(spare.id, 'object')).toBe('');
			expect(next.connect(spare.id, 'index')).toBe('');
			next.toggle('app');
			const retryId = next.retryUpload(first);
			next.advanceTo(251);
			const resumed = new CityWorld(JSON.parse(next.save()), reply => rows.push(reply));
			resumed.act('search', { at: 390, manual: false });
			resumed.advanceTo(650);
			const retry = rows.find(r => r.id === retryId)!;
			expect(retry).toMatchObject({ ok: true, quality: 'Late', units: ['fiber', 'gateway', spare.id, 'object'],
				upload: { intent: 1, store: 'object', started: 10, receipt: { file: expectedFiles, reused: keep && cut > 36 } } });
			expect(resumed.s.objects.object.uploads).toBe(expectedFiles);
			expect(resumed.s.objects.object.jobs).toHaveLength(expectedFiles * 2);
			expect(rows.find(r => r.operation === 'search')?.offerOrdinal).toBe(2);
			expect(resumed.s.score.offered).toBe(2);
		}
	});

	it('makes rendered files playable only when the result reaches storage', () => {
		const layout = referenceCity();
		layout.appTemplate = { upload: lookupGrid('object') };
		const city = new CityWorld(cityInitial(layout, []));
		city.act('upload', { at: 10 });
		city.advanceTo(1004);
		expect(city.inspect('worker')).toContainEqual(['Stage', 'Encoding']);
		expect(city.s.objects.object.previews).toBe(0);
		const snapshot = city.save();

		const restored = new CityWorld(JSON.parse(snapshot));
		restored.advanceTo(2004);
		expect(restored.s.objects.object.previews).toBe(0);
		expect(restored.s.objects.object.jobs[0].stage).toBe('returning');
		restored.advanceTo(2007);
		expect(restored.s.objects.object.previews).toBe(1);
		expect(restored.s.objects.object.films?.[1].Preview).toEqual({
			worker: 'worker', assigned: 1000, started: 1003, delivered: 2006,
		});

		const interrupted = new CityWorld(JSON.parse(snapshot));
		interrupted.toggle('worker');
		interrupted.toggle('worker');
		interrupted.advanceTo(2007);
		expect(interrupted.s.objects.object.previews).toBe(0);
		interrupted.advanceTo(3007);
		expect(interrupted.s.objects.object.films?.[1].Preview?.delivered).toBe(3006);

		const lostReturn = new CityWorld(JSON.parse(snapshot));
		lostReturn.advanceTo(2004);
		const wire = layout.cables.find(c => c.from === 'worker' && c.to === 'object')!;
		lostReturn.toggle(wire.id);
		lostReturn.advanceTo(2007);
		expect(lostReturn.s.objects.object.previews).toBe(0);
		expect(lostReturn.waitingForEncoder('object')).toBe(1);
	});

	it('dispatches reserved encoders first and leaves their incompatible work waiting', () => {
		const layout = referenceCity();
		layout.appTemplate = { upload: lookupGrid('object') };
		const preview = install(layout, layout.sites[0], 'worker', { x: 1760, y: 352 }, 'preview')!;
		const store = layout.units.find(unit => unit.id === 'object')!;
		expect(cityWire(layout, store, preview)).toBe('');
		expect(cityWire(layout, preview, store)).toBe('');
		const city = new CityWorld(cityInitial(layout, []));
		city.setEncoderAssignment('preview', 'Preview');
		city.act('upload', { at: 10 });
		city.act('upload', { at: 1100 });
		city.advanceTo(1004);
		expect(city.inspect('preview')).toContainEqual(['Assigned work', 'File 1 · Preview']);
		expect(city.inspect('worker')).toContainEqual(['Assigned work', 'File 1 · HD']);
		const restored = new CityWorld(JSON.parse(city.save()));
		restored.advanceTo(3100);
		expect(restored.inspect('preview')).toContainEqual(['Assigned work', 'Idle']);
		expect(restored.waitingForEncoder('object', 'HD')).toBe(1);
		expect(restored.s.objects.object.films?.[2].Preview?.delivered).toBe(3009);
		restored.setEncoderAssignment('worker', 'Preview');
		restored.advanceTo(5010);
		expect(restored.s.objects.object.films?.[1].HD?.delivered).toBe(5006);
		expect(restored.waitingForEncoder('object', 'HD')).toBe(1);
	});

	it('resumes a borrowed worker slot after a checkpoint and waits for it to finish', () => {
		const layout = referenceCity();
		layout.appTemplate = { upload: lookupGrid('object') };
		const city = new CityWorld(cityInitial(layout, []));
		city.setEncoderAssignment('worker', 'Preview', true);
		city.act('upload', { at: 10 });
		city.act('upload', { at: 2200 });
		city.advanceTo(3100);
		expect(city.inspect('worker')).toContainEqual(['Assigned work', 'File 1 · HD']);
		expect(city.inspect('worker')).toContainEqual(['Pickup', 'Borrowed slot']);
		expect(city.waitingForEncoder('object', 'Preview')).toBe(1);

		const restored = new CityWorld(JSON.parse(city.save()));
		restored.setEncoderAssignment('worker', 'Preview');
		expect(restored.inspect('worker')).toContainEqual(['Pickup', 'Borrowed slot']);
		restored.advanceTo(6005);
		expect(restored.s.objects.object.films?.[1].HD?.delivered).toBeUndefined();
		expect(restored.s.objects.object.films?.[2].Preview?.assigned).toBeUndefined();
		restored.advanceTo(7013);
		expect(restored.s.objects.object.films?.[1].HD?.delivered).toBe(6009);
		expect(restored.s.objects.object.films?.[2].Preview?.delivered).toBe(7012);
		expect(restored.waitingForEncoder('object', 'HD')).toBe(1);
	});

	it('measures exact film delivery only on the returned read and keeps deadlines out of scheduling', () => {
		const layout = referenceCity();
		layout.appTemplate = { upload: lookupGrid('object'), play: lookupGrid('object') };
		const state = cityInitial(layout, []);
		state.filmPickupProfile = { checkEveryMs: 500, checks: 3, dueMs: { Preview: 2500, HD: 10000 } };
		state.edge['media-app'] = 10;
		layout.units.find(unit => unit.id === 'app')!.cacheMedia = true;
		const rows: CitySample[] = [];
		const city = new CityWorld(state, row => rows.push(row));
		city.act('upload', { at: 10 });
		city.advanceTo(1600);
		const upload = rows[0];
		const address = { store: 'object', file: 1, rendition: 'Preview' } as const;
		city.watchFilm({ ...upload, ok: false }, 'Preview');
		expect(city.filmPickup(address)).toBeUndefined();
		city.watchFilm(upload, 'Preview');
		city.advanceTo(1900);
		expect(city.filmPickup(address)?.last?.film?.reply).toEqual({ ...address, status: 'Rendering' });
		expect(city.filmPickup(address)?.deliveredAt).toBeUndefined();

		const saved = city.save();
		const restored = new CityWorld(JSON.parse(saved));
		const missing = new CityWorld(JSON.parse(saved));
		delete missing.s.objects.object.films![1];
		expect(missing.filmProgress(upload)[0].state).toBe('No record at this store');
		const cut = new CityWorld(JSON.parse(saved));
		const wire = cut.s.layout.cables.find(c => c.from === 'app' && c.to === 'object')!;
		wire.blocksReply = true;
		const tight = new CityWorld(JSON.parse(saved));
		Object.values(tight.s.filmPickups)[0].profile.dueMs = { Preview: 2100, HD: 10000 };
		for (const build of [restored, cut, tight]) build.advanceTo(2900);

		const delivered = restored.filmPickup(address)!;
		expect(delivered.last?.units).toEqual(['fiber', 'gateway', 'app', 'object']);
		expect(delivered.last?.film?.reply).toEqual({ ...address, status: 'Ready' });
		expect(delivered.last?.film?.requestedAt).toBe(2100);
		expect(delivered.deliveredAt).toBeGreaterThan(2100);
		expect(delivered.late).toBe(false);
		expect(tight.filmPickup(address)).toMatchObject({ deliveredAt: delivered.deliveredAt, late: true });
		expect(cut.filmPickup(address)?.last?.film?.reply).toBeUndefined();
		expect(cut.filmPickup(address)?.deliveredAt).toBeUndefined();
	});


	it('opens a screening wave from real receipts and spreads its creators across reachable roofs', () => {
		const layout = referenceCity();
		layout.appTemplate = { upload: lookupGrid('object'), play: lookupGrid('object') };
		const spare = install(layout, layout.sites[0], 'app', { x: 1760, y: 352 }, 'library-desk')!;
		const gateway = layout.units.find(unit => unit.id === 'gateway')!;
		const store = layout.units.find(unit => unit.id === 'object')!;
		expect(cityWire(layout, gateway, spare)).toBe('');
		expect(cityWire(layout, spare, store)).toBe('');
		const state = cityInitial(layout, []);
		state.screeningProfile = { creators: 3, uploadEveryMs: 50, openAfterMs: 1100, rendition: 'Preview',
			pickup: { checkEveryMs: 500, checks: 16, dueMs: { Preview: 7500, HD: 10000 } } };
		const replies: CitySample[] = [];
		const city = new CityWorld(state, reply => replies.push(reply));
		city.act('upload', { at: 10 });
		city.advanceTo(150);
		const anchor = replies[0];
		const initial = city.save();
		const control = new CityWorld(JSON.parse(initial));
		control.screen(anchor, 'uploads');
		city.screen(anchor, 'poll');
		city.advanceTo(1000);
		const wave = city.screeningFor(anchor)!;
		expect(wave.opensAt).toBe(1250);
		expect(wave.acknowledged).toBe(3);
		expect(wave.sent).toBe(0);
		expect(new Set(wave.uploads.map(row => row.upload?.handler))).toEqual(new Set(['app', spare.id]));

		const restored = new CityWorld(JSON.parse(city.save()));
		for (const build of [city, restored, control]) build.advanceTo(8000);
		const played = city.screeningFor(anchor)!;
		expect(played).toMatchObject({ delivered: 3, timely: 3, refused: 0 });
		expect(played.sent).toBeGreaterThan(3);
		expect(restored.screeningFor(anchor)).toEqual(played);
		expect(control.screeningFor(anchor)).toMatchObject({ acknowledged: 3, delivered: 0, sent: 0 });
		expect(city.s.score.offered).toBe(0);

		const repaired = new CityWorld(JSON.parse(initial));
		repaired.screen(anchor, 'poll');
		repaired.toggle(gateway.id);
		repaired.advanceTo(600);
		const stopped = repaired.screeningFor(anchor)!;
		expect(stopped.acknowledged).toBe(0);
		const interrupted = stopped.uploads[0];
		repaired.toggle(gateway.id);
		const resend = repaired.retryUpload(interrupted.upload!);
		repaired.advanceTo(8000);
		const recovered = repaired.screeningFor(anchor)!;
		expect(recovered.uploads).toHaveLength(3);
		expect(recovered.uploads[0]).toMatchObject({ id: interrupted.id, upload: { id: resend, ok: true }, delivered: true });
		expect(recovered).toMatchObject({ acknowledged: 1, delivered: 1 });
	});

	it('carries a readiness callback on its own lead and completes only the later film read', () => {
		const layout = referenceCity();
		layout.appTemplate = { upload: lookupGrid('object'), play: lookupGrid('object') };
		const app = layout.units.find(unit => unit.id === 'app')!;
		const store = layout.units.find(unit => unit.id === 'object')!;
		expect(cityWire(layout, store, app)).toBe('');
		const state = cityInitial(layout, []);
		state.screeningProfile = { creators: 1, uploadEveryMs: 50, openAfterMs: 1100, fallbackAfterMs: 4000,
			rendition: 'Preview', pickup: { checkEveryMs: 500, checks: 16, dueMs: { Preview: 6000, HD: 10000 } } };
		const rows: CitySample[] = [];
		const city = new CityWorld(state, row => rows.push(row));
		city.act('upload', { at: 10 });
		city.advanceTo(150);
		const anchor = rows[0];
		city.screen(anchor, 'notice-and-poll');
		city.advanceTo(3010);
		const read = (world: CityWorld) => world.screeningFor(anchor)!;
		expect(read(city)).toMatchObject({ sent: 0, notices: 0, delivered: 0 });
		expect(read(city).uploads[0].pickup?.notice).toEqual({ readyAt: 3009 });

		const saved = city.save();
		const restored = new CityWorld(JSON.parse(saved));
		const cut = new CityWorld(JSON.parse(saved));
		const separated = new CityWorld(JSON.parse(saved));
		const callback = layout.cables.find(cable => cable.from === store.id && cable.to === app.id)!;
		cut.toggle(callback.id);
		cut.advanceTo(3100);
		cut.toggle(callback.id);
		expect(read(cut)).toMatchObject({ missedNotices: 1, sent: 0 });

		restored.advanceTo(3020);
		expect(read(restored)).toMatchObject({ notices: 1, sent: 1, delivered: 0 });
		const lookup = layout.cables.find(cable => cable.from === app.id && cable.to === store.id)!;
		separated.advanceTo(3020);
		separated.toggle(lookup.id);
		for (const world of [city, restored, cut, separated]) world.advanceTo(5000);
		expect(read(restored)).toEqual(read(city));
		expect(read(restored)).toMatchObject({ sent: 1, notices: 1, delivered: 1, fallbacks: 0 });
		expect(read(cut)).toMatchObject({ notices: 0, missedNotices: 1, fallbacks: 1, sent: 1, delivered: 1 });
		expect(read(separated)).toMatchObject({ notices: 1, delivered: 0 });
	});

	it('grades a locally produced empty list against the caller’s actual page', () => {
		const layout = referenceCity();
		layout.appTemplate = { feed: roofGrid({ 4: { kind: 'in', direction: 0 }, 5: { kind: 'empty', direction: 0 } }) };
		const rows: CitySample[] = [];
		const city = new CityWorld(cityInitial(layout, []), row => rows.push(row));
		const first = city.act('feed', { at: 20 });
		city.act('message', { at: 100 });
		const later = city.act('feed', { at: 300 });
		city.advanceTo(600);
		const initial = rows.find(row => row.id === first)!;
		const stale = rows.find(row => row.id === later)!;
		expect(initial).toMatchObject({ ok: true, quality: 'On time', feed: { expected: [], returned: [] },
			units: ['fiber', 'gateway', 'app'], timing: { query: 0 }, roof: { trace: { empty: true } } });
		expect(stale).toMatchObject({ ok: true, quality: 'Stale', feed: { expected: [1], returned: [] },
			units: initial.units, timing: initial.timing, ms: initial.ms });
	});

	it('releases both Merge lanes once across a checkpoint and keeps the measured Pack and Reply', () => {
		const layout = referenceCity();
		const app = layout.units.find(unit => unit.id === 'app')!;
		const bulletins = install(layout, layout.sites[0], 'writer', { x: 1750, y: 352 }, 'yard-bulletins')!;
		expect(cityWire(layout, app, bulletins)).toBe('');
		app.roofSize = { width: 4, height: 6 };
		const grid = roofGrid({
			1: { kind: 'read', direction: 3, source: 'writer' },
			4: { kind: 'in', direction: 0 },
			5: { kind: 'splitter', direction: 0, found: 3, miss: 1 },
			6: belt(1), 9: belt(0), 10: belt(1),
			12: { kind: 'pack', direction: 1 }, 13: { kind: 'merge', direction: 2 },
			14: { kind: 'filter', direction: 1, found: 2, miss: 0 },
			15: { kind: 'read', direction: 0, source: 'headline-primary' }, 16: reply, 17: belt(3), 18: belt(2),
		}, app.roofSize);
		layout.appTemplate = { briefing: grid };
		const template = structuredClone(layout);
		const state = cityInitial(layout, []);
		state.owners = { read: 'writer', publish: 'writer', message: bulletins.id, briefing: bulletins.id };
		const rows: CitySample[] = [];
		const city = new CityWorld(state, row => rows.push(row));
		city.act('message', { at: 12 });
		city.act('publish', { at: 40 });
		const ticket = city.act('briefing', { at: 400, promiseMs: 240 });
		expect(city.advanceToModule(app.id, 'briefing', 415)).toMatchObject({ id: ticket, index: 4 });
		city.advanceTo(490);
		const lostRows: CitySample[] = [];
		const lost = new CityWorld(JSON.parse(city.save()), row => lostRows.push(row));
		lost.toggle(layout.cables.find(cable => cable.from === app.id && cable.to === 'writer')!.id);
		for (let at = 491; at < 660 && city.s.roofSplits[ticket]?.arrivals.length === 0; at++)
			city.advanceTo(at);
		expect(city.s.roofSplits[ticket].arrivals).toHaveLength(1);
		expect(city.waitingForLane(app.id, 'briefing', grid, 13)).toBe(1);
		const resumedRows: CitySample[] = [];
		const resumed = new CityWorld(JSON.parse(city.save()), row => resumedRows.push(row));
		for (const world of [city, resumed, lost]) {
			world.advanceTo(1000);
			expect(Object.keys(world.s.roofSplits)).toHaveLength(0);
		}
		expect(city.waitingForLane(app.id, 'briefing', grid, 13)).toBe(0);
		const complete = rows.find(row => row.id === ticket)!;
		expect(complete).toMatchObject({ quality: 'On time', feed: { expected: [1], returned: [1] },
			headline: { expected: 2, returned: 2 }, timing: { query: 200 } });
		const calls = complete.roof!.branches!.flatMap(lane => lane.trace.steps.flatMap(step => step.call ? [step.call] : []));
		expect(calls).toHaveLength(2);
		expect(calls).toEqual(expect.arrayContaining([
			expect.objectContaining({ source: 'writer', value: '1', cargo: 'feed page' }),
			expect.objectContaining({ source: 'headline-primary', value: '2', cargo: 'headline edition' }),
		]));
		expect(Math.max(...calls.map(call => call.start))).toBeLessThan(Math.min(...calls.map(call => call.end)));
		const merged = Math.max(...complete.roof!.branches!.map(lane => lane.arrivedAt));
		expect(complete.roof!.trace.steps).toMatchObject([
			{ index: 13, arrive: merged, end: merged, merge: { received: 2, total: 2 } },
			{ index: 12, arrive: merged, pack: { received: 2, total: 2, strokes: 1 } },
			{ index: 16 },
		]);
		expect(resumedRows).toEqual([complete]);
		expect(resumedRows[0].roof?.grid).toBe(resumed.net.units.get(app.id)?.programs?.feed);
		expect(lostRows).toHaveLength(1);
		expect(lostRows[0]).toMatchObject({ id: ticket, quality: 'Failed', detail: 'Lane 2 · Return path unavailable.' });
		function replay(program: Grid, operation: 'briefing' | 'read' = 'briefing') {
			const layout = structuredClone(template);
			layout.appTemplate = { [operation]: program };
			const settings = cityInitial(layout, []);
			settings.owners = state.owners;
			const rows: CitySample[] = [];
			const world = new CityWorld(settings, row => rows.push(row));
			world.act('message', { at: 12 });
			world.act('publish', { at: 40 });
			const ticket = world.act(operation, { at: 400, promiseMs: 240 });
			world.advanceTo(1000);
			return rows.find(row => row.id === ticket);
		}
		const combined = grid.with(12, reply).with(13, { kind: 'pack', direction: 2 }).with(16, null);
		const legacy = combined.with(5, { kind: 'filter', direction: 0, found: 3, miss: 1, split: true });
		expect(replay(legacy)).toMatchObject({
			quality: complete.quality, ms: complete.ms, timing: complete.timing,
			feed: complete.feed, headline: complete.headline,
		});
		expect(replay(combined)).toMatchObject({ quality: 'Failed', detail: expect.stringContaining('Merge before Pack') });
		const editions = grid.with(15, { kind: 'read', direction: 0, source: 'reader' });
		expect(replay(editions, 'read')).toMatchObject({
			quality: 'On time', headline: { expected: 2, returned: 2 },
			roof: { trace: { steps: [{ merge: { total: 2 } }, { packed: '2' }, { index: 16 }] } },
		});
	});

	it('packages two independent reads, preserving the admitted circuit and both datasets across a checkpoint', () => {
		const layout = referenceCity();
		const app = layout.units.find(unit => unit.id === 'app')!;
		const posts = install(layout, layout.sites[0], 'writer', { x: 1750, y: 352 }, 'fleet-bulletins')!;
		expect(cityWire(layout, app, posts)).toBe('');
		const fitted = roofGrid({
			0: { kind: 'read', direction: 3, source: 'writer', found: 2 },
			4: intake, 6: belt(0), 7: { kind: 'read', direction: 0, source: 'headline-primary' },
			9: reply, 10: { kind: 'pack', direction: 2 },
		});
		layout.appTemplate = { briefing: fitted };
		const state = cityInitial(layout, []);
		state.owners = { read: 'writer', publish: 'writer', message: posts.id, briefing: posts.id };
		const rows: CitySample[] = [];
		const city = new CityWorld(state, row => rows.push(row));
		city.act('message', { at: 12 });
		city.act('publish', { at: 40 });
		const ticket = city.act('briefing', { at: 400, promiseMs: 400, reader: 'Sal' });
		city.advanceTo(461);
		const restoredRows: CitySample[] = [];
		const restored = new CityWorld(JSON.parse(city.save()), row => restoredRows.push(row));
		restored.net.units.get(app.id)!.programs!.feed = fitted.with(10, reply);
		const unpacked = restored.act('briefing', { at: 900 });
		const late = city.act('briefing', { at: 900, promiseMs: 200, reader: 'Sal' });
		city.advanceTo(1_500);
		restored.advanceTo(1_500);
		const complete = rows.find(row => row.id === ticket)!;
		const resumed = restoredRows.find(row => row.id === ticket)!;
		expect(complete).toMatchObject({ quality: 'On time', feed: { expected: [1], returned: [1] },
			headline: { expected: 2, returned: 2, stale: false } });
		expect(complete.units).toContain(posts.id);
		expect(complete.units).toContain('writer');
		expect(resumed).toEqual(complete);
		expect(complete.roof?.trace.steps.filter(step => step.call).map(step => step.call!.source)).toEqual(['writer', 'headline-primary']);
		expect(restoredRows.find(row => row.id === unpacked)).toMatchObject({
			quality: 'Failed', detail: 'The briefing needs both records in Pack.',
		});
		expect(rows.find(row => row.id === late)).toMatchObject({ quality: 'Late', ms: complete.ms,
			timing: complete.timing, feed: complete.feed, headline: complete.headline });
	});

	it('fits one collection handler whose requested sections and scope determine the result', () => {
		const layout = referenceCity();
		const app = layout.units.find(unit => unit.id === 'app')!;
		const posts = install(layout, layout.sites[0], 'writer', { x: 1750, y: 352 }, 'fleet-notices')!;
		expect(cityWire(layout, app, posts)).toBe('');
		layout.feedAudience = { authors: { Museum: ['Lee'], Archive: ['Sam'] } };
		const collection = roofGrid({
			0: { kind: 'read', direction: 3, source: 'writer', found: 2 },
			4: intake, 6: belt(1),
			8: reply, 9: { kind: 'pack', direction: 2 },
			10: { kind: 'filter', direction: 1, condition: 'headline-requested', found: 1, miss: 2 },
			14: { kind: 'read', direction: 1, source: 'headline-primary' },
		});
		const article = lookupGrid('writer');
		layout.appTemplate = { feed: collection, read: article };
		const state = cityInitial(layout, []);
		state.owners = { read: 'writer', publish: 'writer', message: posts.id, feed: posts.id };
		const receipts: CitySample[] = [];
		const city = new CityWorld(state, sample => receipts.push(sample));
		city.act('message', { author: 'Museum', at: 4 });
		city.act('message', { author: 'Archive', at: 145 });
		city.act('publish', { at: 250 });
		city.advanceTo(500);
		const postsOnly = { sections: 'posts', scope: 'following' } as const;
		const bundled = { sections: 'posts-and-headline', scope: 'following' } as const;
		const follow = (at: number) => city.act('feed', { at, reader: 'Lee', collection: postsOnly, manual: false });
		const open = follow(500);
		const newsletter = follow(725);
		const briefing = city.act('feed', { at: 950, reader: 'Lee', collection: bundled, promiseMs: 400, manual: false });
		const publicPage = city.act('feed', { at: 1240, reader: 'Lee', collection: { ...postsOnly, scope: 'public' } });
		const currentArticle = city.act('read', { at: 1450 });
		const emptyBriefing = city.act('feed', { at: 1620, reader: 'Visitor', collection: bundled, promiseMs: 400 });
		city.advanceTo(2000);
		const row = (id: number) => receipts.find(sample => sample.id === id)!;
		expect(row(open)).toMatchObject({ quality: 'On time', feed: { expected: [1], returned: [1] },
			units: ['fiber', 'gateway', 'app', posts.id] });
		expect(row(newsletter)).toMatchObject({ ms: row(open).ms, feed: row(open).feed, units: row(open).units });
		expect(row(briefing)).toMatchObject({ quality: 'On time', feed: row(open).feed,
			headline: { expected: 2, returned: 2 }, units: ['fiber', 'gateway', 'app', posts.id, 'writer'] });
		expect(row(open).roof?.grid).toBe(row(briefing).roof?.grid);
		expect(row(publicPage).feed).toEqual({ expected: [2, 1], returned: [2, 1] });
		expect(row(emptyBriefing)).toMatchObject({ quality: 'On time', feed: { expected: [], returned: [] }, headline: { returned: 2 } });
		expect(row(emptyBriefing).roof?.trace.empty).toBeUndefined();
		expect(state.score.collections).toEqual({ posts: { offered: 2, timely: 2 }, 'posts-and-headline': { offered: 1, timely: 1 } });
		expect(row(currentArticle)).toMatchObject({ quality: 'On time', headline: { returned: 2 } });

		const host = city.net.units.get(app.id)!;
		host.programs!.read = lookupGrid('reader');
		const fromReplica = city.act('read', { at: 2080 });
		const oldTicket = city.act('replica', { at: 2210 });
		const headlineLead = layout.cables.find(cable => cable.from === app.id && cable.to === 'writer')!;
		city.toggle(headlineLead.id);
		const stillOpen = follow(2290);
		const failed = city.act('feed', { at: 2510, reader: 'Lee', collection: bundled });
		city.advanceTo(2900);
		expect(row(fromReplica)).toMatchObject({ quality: 'Stale', headline: { expected: 2, returned: 1 } });
		expect(row(oldTicket)).toMatchObject({ quality: row(fromReplica).quality, units: row(fromReplica).units, ms: row(fromReplica).ms });
		expect(row(stillOpen)).toMatchObject({ quality: 'On time', feed: row(open).feed, feedRegression: false });
		expect(row(failed).quality).toBe('Failed');
	});

	it('gives stacked Node.js floors independent CPU lanes and one host power state', () => {
		const layout = referenceCity();
		layout.sites[0].hosting = 'owned';
		layout.appTemplate = { read: lookupGrid('writer') };
		const receipts: CitySample[] = [];
		const world = new CityWorld(cityInitial(layout, []), row => receipts.push(row));
		const host = world.net.units.get('app')!;
		const fit = host.programs!.read!;
		const lease = world.hourly;
		expect(world.setNodeFloors(host.id, 3)).toBe(true);
		expect(world.hourly - lease).toBe(16);
		for (let i = 0; i < 3; i++) world.act('read', { at: 100 });
		world.advanceTo(117);
		const roof = world.mountedProgram(host, 'read')!;
		expect(roof.grid).toBe(fit);
		expect(roof.floorStates?.map(lane => lane.traces.length)).toEqual([1, 1, 1]);
		expect(world.setNodeFloors(host.id, 2)).toBe(true);
		expect(world.s.fleets[host.id].copies.map(pod => pod.phase)).toEqual(['ready', 'ready', 'draining']);
		world.advanceTo(400);
		expect(receipts.map(row => row.roof?.pod).sort()).toEqual([1, 2, 3]);
		expect(receipts.every(row => row.ok && row.roof?.grid === fit)).toBe(true);
		const resumed = CityWorld.load(world.save());
		expect(resumed?.installedSlots(host.id)).toBe(2);
		world.toggle(host.id);
		expect(world.s.fleets[host.id].copies).toHaveLength(0);
	});

	it('publishes both lookups at the SQL commit boundary and cancels interrupted work across a checkpoint', () => {
		const layout = referenceCity();
		const app = layout.units.find(unit => unit.id === 'app')!;
		app.level = 2;
		const authors = install(layout, layout.sites[0], 'writer', { x: 1750, y: 352 }, 'authors')!;
		expect(cityWire(layout, app, authors)).toBe('');
		const old = { id: 0, desk: 'Dawn', printed: false, byline: 'Lee' };
		const edit = { id: 0, desk: 'Night', printed: true };
		const order = [{ field: 'id' }];
		const columns = ['id', 'desk', 'printed', 'byline'];
		layout.linkedSchema = {
			ticketFields: ['desk'], reference: 'byline', optional: true, pageOrder: order,
			root: { id: 'writer', title: 'Articles', primary: 'id', columns, index: { group: 'desk', order },
				storable: { id: 'number', desk: 'string', printed: 'boolean', byline: 'string' }, optionalColumns: ['byline'],
				rows: [old, { id: 2, desk: 'Magazine', printed: true }] },
			related: { id: authors.id, title: 'Authors', primary: 'name', columns: ['name'], rows: [{ name: 'Lee' }] },
		};
		layout.appTemplate = { 'linked-write': lookupGrid('root-table'), 'linked-read': roofGrid({
			0: { kind: 'read', direction: 3, source: 'root-table', found: 0, miss: 0 },
			4: { kind: 'query', direction: 3, lookup: { field: 'desk', from: 'ticket', key: 'desk' } },
			8: intake, 5: { kind: 'pack', direction: 0 }, 6: reply,
		}) };
		const page = (desk: string, ...items: Row[]): RecordOffer => ({
			request: { address: { desk }, root: columns, related: [], take: 1 },
			expected: { items: items.map(root => ({ root })) },
		});
		const rows: CitySample[] = [], replay: CitySample[] = [], lost: CitySample[] = [];
		const state = cityInitial(layout, []);
		state.pools.writer = ConnectionPool.fresh(1, 150);
		const city = new CityWorld(state, row => rows.push(row));
		city.setTableIndex('writer', true);
		const saving = city.act('linked-write', { at: 0, edit });
		city.act('linked-read', { at: 0, record: page('Night', edit) });
		city.advanceTo(31);
		expect(state.sqlWork.writer.waiting).toHaveLength(1);
		const checkpoint = city.save();
		const resumed = new CityWorld(JSON.parse(checkpoint), row => replay.push(row));
		const reset = new CityWorld(JSON.parse(checkpoint), row => lost.push(row));
		reset.toggle('writer');
		reset.toggle('writer');
		for (const world of [city, resumed, reset]) world.advanceTo(200);
		expect(replay).toEqual(rows);
		expect(rows[0]).toMatchObject({ committed: true, timing: { query: 16 } });
		expect(rows[1]).toMatchObject({ quality: 'On time', timing: { wait: 12, query: 3 } });
		expect(rows[1].roof?.trace.steps.find(step => step.call)?.call?.start).toBe(rows[0].sqlCommit!.committedAt);
		expect(lost).toHaveLength(2);
		expect(lost.find(row => row.id === saving)).toMatchObject({ quality: 'Failed', committed: false });
		reset.act('linked-read', { at: 210, record: page('Dawn', old) });
		reset.advanceTo(400);
		expect(lost[2].quality).toBe('On time');
		const restored = new CityWorld(JSON.parse(city.save()), row => rows.push(row));
		restored.act('linked-write', { at: 210, edit: { ...edit, printed: 'yes' } });
		restored.act('linked-read', { at: 360, record: page('Dawn') });
		restored.act('linked-read', { at: 540, record: page('Night', edit) });
		restored.advanceTo(740);
		expect(rows[2]).toMatchObject({ committed: false, quality: 'Failed', detail: expect.stringContaining('printed') });
		expect(rows.slice(3).map(row => row.quality)).toEqual(['On time', 'On time']);
		expect(layout.linkedSchema.root.rows[0]).toEqual(old);

		const receipts: CitySample[] = [];
		const cut = new CityWorld(JSON.parse(checkpoint), row => receipts.push(row));
		const lead = layout.cables.find(cable => cable.from === app.id && cable.to === 'writer')!;
		cut.scheduleOutage({ target: lead.id, start: rows[0].sqlCommit!.committedAt + 1, end: 100 });
		cut.advanceTo(200);
		expect(receipts.find(row => row.id === saving)).toMatchObject({
			committed: true, quality: 'Failed', detail: 'Acknowledgement lost after commit.',
		});
		cut.act('linked-read', { at: 210, record: page('Night', edit) });
		cut.advanceTo(400);
		expect(receipts.at(-1)).toMatchObject({ quality: 'On time', records: { returned: page('Night', edit).expected } });
	});

	it('keeps a submitted snapshot independent of a later edit to a separately stored record', () => {
		const layout = referenceCity();
		const app = layout.units.find(unit => unit.id === 'app')!;
		const profiles = install(layout, layout.sites[0], 'writer', { x: 1750, y: 352 }, 'profiles')!;
		expect(cityWire(layout, app, profiles)).toBe('');
		const author = { id: 0, name: 'Ava', badge: 'blue' };
		const row = { id: 1, profile_id: 0, headline: 'First edition' };
		const draft = { ...row, id: 2 };
		layout.linkedSchema = {
			root: { id: 'writer', title: 'Editions', primary: 'id', rows: [row, draft],
				columns: ['id', 'profile_id', 'headline', 'copy_id', 'copy_name', 'copy_badge'],
				storable: { id: 'number', profile_id: 'number', headline: 'string', copy_id: 'number', copy_name: 'string', copy_badge: 'string' },
				optionalColumns: ['profile_id', 'copy_id', 'copy_name', 'copy_badge'] },
			related: { id: profiles.id, title: 'Profiles', primary: 'id', rows: [author], columns: ['id', 'name', 'badge'],
				storable: { id: 'number', name: 'string', badge: 'string' }, optionalColumns: ['badge'] },
			ticketFields: ['id'], reference: 'profile_id', embedded: { id: 'copy_id', name: 'copy_name', badge: 'copy_badge' },
		};
		const save = lookupGrid('root-table');
		const open = roofGrid({
			0: { kind: 'read', direction: 3, source: 'root-table', found: 2 }, 4: intake, 6: belt(0),
			7: { kind: 'read', direction: 0, source: 'related-table', miss: 1, lookup: { field: 'id', from: 'row', key: 'profile_id' } },
			9: reply, 10: { kind: 'pack', direction: 2 },
		});
		app.programs = { 'linked-read': open, 'linked-write': save.with(0, { ...save[0]!, copyRelated: true }) };
		const receipts: CitySample[] = [], restored: CitySample[] = [];
		const city = new CityWorld(cityInitial(layout, []), sample => receipts.push(sample));
		city.act('linked-write', { at: 0, edit: row, mutation: { target: 'root', component: author } });
		city.advanceTo(25);
		const resumed = new CityWorld(JSON.parse(city.save()), sample => restored.push(sample));
		const newer = { id: 0, name: 'Ava Lin' };
		for (const world of [city, resumed]) {
			const program = world.net.units.get(app.id)!.programs!;
			program['linked-write'] = lookupGrid('related-table');
			world.act('linked-write', { at: 150, edit: newer, mutation: { target: 'related' } });
			world.act('linked-write', { at: 300, edit: row, mutation: { target: 'root', component: newer } });
			for (const [id, person] of [[1, author], [2, newer]] as const) world.act('linked-read', {
				at: 350 + id * 150, record: { request: { address: { id }, root: ['headline'], related: ['id', 'name', 'badge'] },
					expected: { root: { headline: row.headline }, related: person } },
			});
			world.advanceTo(900);
		}
		expect(restored).toEqual(receipts);
		expect(receipts[0]).toMatchObject({ committed: true, savedRow: { copy_id: 0, copy_badge: 'blue' } });
		expect(receipts[0].savedRow).not.toHaveProperty('profile_id');
		expect(receipts[1]).toMatchObject({ committed: true, sqlCommit: { writer: profiles.id }, savedRow: newer });
		expect(receipts[2]).toMatchObject({ committed: false, quality: 'Failed', detail: expect.stringContaining('different record type') });
		expect(receipts.slice(3).map(sample => sample.quality)).toEqual(['On time', 'On time']);
		expect(receipts[3].units).not.toContain(profiles.id);
		expect(receipts[4].units).toContain(profiles.id);
	});

	it('uses only a returned row to bind a later table Call, even when checkpointed mid-call', () => {
		const layout = referenceCity();
		const app = layout.units.find(unit => unit.id === 'app')!;
		const authors = install(layout, layout.sites[0], 'writer', { x: 1750, y: 352 }, 'authors')!;
		expect(cityWire(layout, app, authors)).toBe('');
		layout.linkedSchema = {
			root: { id: 'writer', title: 'Articles', primary: 'id', columns: ['id', 'headline', 'author_id'], rows: [
				{ id: 121, headline: 'Engines', author_id: 0 }, { id: 122, headline: 'Editorial' }, { id: 123, headline: 'Draft', author_id: 99 },
			] },
			related: { id: authors.id, title: 'Authors', primary: 'id', columns: ['id', 'name'], rows: [
				{ id: 0, name: 'Ada' }, { id: 121, name: 'Eve' }, { id: 1, name: 'Ada' },
			] },
			ticketFields: ['id'], reference: 'author_id', optional: true,
		};
		const grid = roofGrid({
			0: { kind: 'read', direction: 3, source: 'root-table', found: 2 },
			4: intake, 6: { kind: 'filter', direction: 1, source: 'stamp', match: 'related', found: 0, miss: 1 },
			7: { kind: 'read', direction: 0, source: 'related-table', miss: 1, lookup: { field: 'id', from: 'row', key: 'author_id' } },
			9: reply, 10: { kind: 'pack', direction: 2 },
		});
		layout.appTemplate = { 'linked-read': grid };
		const full: RecordOffer = {
			request: { address: { id: 121 }, root: ['headline'], related: ['name'] },
			expected: { root: { headline: 'Engines' }, related: { name: 'Ada' } },
		};
		const rows: CitySample[] = [], savedRows: CitySample[] = [], lostRows: CitySample[] = [];
		const city = new CityWorld(cityInitial(layout, []), row => rows.push(row));
		city.act('linked-read', { at: 400, promiseMs: 300, record: full });
		city.advanceTo(575);
		const saved = new CityWorld(JSON.parse(city.save()), row => savedRows.push(row));
		const lost = new CityWorld(JSON.parse(city.save()), row => lostRows.push(row));
		lost.toggle(layout.cables.find(cable => cable.from === app.id && cable.to === authors.id)!.id);
		saved.net.units.get(app.id)!.programs!['linked-read'] = grid.with(7, {
			...grid[7]!, lookup: { field: 'id', from: 'ticket', key: 'id' },
		});
		saved.act('linked-read', { at: 900, promiseMs: 300, record: full });
		city.act('linked-read', { at: 900, promiseMs: 270, record: full });
		city.act('linked-read', { at: 1400, record: {
			request: { ...full.request, address: { id: 122 } }, expected: { root: { headline: 'Editorial' }, related: null },
		} });
		city.act('linked-read', { at: 1800, record: {
			request: { ...full.request, address: { id: 123 } }, expected: { root: { headline: 'Draft' }, related: { name: 'Ada' } },
		} });
		city.act('linked-read', { at: 2200, record: {
			request: { ...full.request, related: [] }, expected: { root: { headline: 'Engines' } },
		} });
		for (const world of [city, saved, lost]) world.advanceTo(2700);
		const [first, late, optional, dangling, projection] = rows;
		const calls = first.roof!.trace.steps.flatMap(step => step.call ? [step.call] : []);
		expect(calls).toHaveLength(2);
		expect(calls[1].depart).toBeGreaterThan(calls[0].returned);
		expect(calls[1].lookup).toMatchObject({ from: 'row', key: 'author_id', value: 0, matches: 1 });
		expect(first).toMatchObject({ quality: 'On time', timing: { query: 200 }, records: { returned: full.expected } });
		expect(late).toMatchObject({ quality: 'Late', ms: first.ms, timing: first.timing, records: first.records! });
		expect(savedRows[0]).toEqual(first);
		expect(savedRows[1]).toMatchObject({ quality: 'Incorrect', ms: first.ms, records: { returned: { related: { name: 'Eve' } } } });
		expect(lostRows[0]).toMatchObject({ quality: 'Failed', detail: 'Return path unavailable.' });
		expect(optional).toMatchObject({ quality: 'On time', timing: { query: 100 }, records: { returned: { related: null } } });
		expect(dangling).toMatchObject({ quality: 'Failed', timing: { query: 200 } });
		expect(projection).toMatchObject({ quality: 'On time', timing: { query: 100 }, records: { returned: { root: { headline: 'Engines' } } } });
		expect(projection.units).not.toContain(authors.id);
	});

	it('returns a bounded SQL set as separate packets and packs references in the original page order', () => {
		const layout = referenceCity();
		const app = layout.units.find(unit => unit.id === 'app')!;
		const authors = install(layout, layout.sites[0], 'writer', { x: 1750, y: 352 }, 'authors')!;
		expect(cityWire(layout, app, authors)).toBe('');
		const lead = layout.cables.find(cable => cable.from === app.id && cable.to === authors.id)!;
		layout.linkedSchema = {
			root: { id: 'writer', title: 'Articles', primary: 'id', columns: ['id', 'desk', 'author_id'], rows: [
				{ id: 1, desk: 'Travel', author_id: 0 }, { id: 2, desk: 'Travel' }, { id: 3, desk: 'Travel', author_id: 0 },
				{ id: 4, desk: 'Travel', author_id: 2 }, { id: 5, desk: 'Science', author_id: 2 },
			] },
			related: { id: authors.id, title: 'Authors', primary: 'id', columns: ['id', 'name'], rows: [
				{ id: 2, name: 'Mina' }, { id: 0, name: 'Ada' },
			] },
			ticketFields: ['desk'], reference: 'author_id', optional: true, pageOrder: [{ field: 'id', descending: true }],
		};
		const serial = roofGrid({
			0: { kind: 'read', direction: 3, source: 'root-table', found: 2, lookup: { field: 'desk', from: 'ticket', key: 'desk' } },
			4: intake, 6: belt(0),
			7: { kind: 'read', direction: 0, source: 'related-table', miss: 1, lookup: { field: 'id', from: 'row', key: 'author_id' } },
			9: reply, 10: { kind: 'pack', direction: 2 },
		});
		const batch = serial.with(7, { ...serial[7]!, lookup: { ...serial[7]!.lookup!, mode: 'batch' } });
		const latest: RecordOffer = {
			request: { address: { desk: 'Travel' }, root: ['id'], related: ['name'], take: 4 },
			expected: { items: [
				{ root: { id: 4 }, related: { name: 'Mina' } }, { root: { id: 3 }, related: { name: 'Ada' } },
				{ root: { id: 2 }, related: null }, { root: { id: 1 }, related: { name: 'Ada' } },
			] },
		};
		function start(grid: typeof serial, promiseMs = 360, offer = latest) {
			const state = cityInitial(structuredClone(layout), []);
			state.layout.appTemplate = { 'linked-read': grid };
			const rows: CitySample[] = [];
			const city = new CityWorld(state, row => rows.push(row));
			city.act('linked-read', { at: 400, promiseMs, record: offer });
			return { city, rows };
		}
		const oneByOne = start(serial), together = start(batch), relaxed = start(serial, 650);
		for (const { city } of [oneByOne, together, relaxed]) city.advanceTo(1000);
		const [each] = oneByOne.rows, [set] = together.rows;
		expect(each).toMatchObject({ quality: 'Late', timing: { query: 400 }, records: { returned: latest.expected } });
		expect(set).toMatchObject({ quality: 'On time', timing: { query: 203 }, records: { returned: latest.expected } });
		expect(relaxed.rows[0]).toMatchObject({ quality: 'On time', ms: each.ms, timing: each.timing, records: each.records! });
		const call = set.roof!.trace.steps.find(step => step.call?.lookup?.keys)?.call;
		expect(call?.lookup).toMatchObject({ input: [2, 0, null, 0], keys: [2, 0], receivedKeys: [0, 2], queries: 1, packets: 2 });
		const separate = batch.with(6, { kind: 'query', direction: 0, lookup: batch[7]!.lookup })
			.with(7, { ...batch[7]!, lookup: undefined });
		const prepared = start(separate);
		prepared.city.advanceTo(1000);
		const [stamped] = prepared.rows;
		const stampStep = stamped.roof!.trace.steps.find(step => step.index === 6)!;
		expect(stamped).toMatchObject({ quality: set.quality, ms: set.ms, timing: set.timing, records: set.records! });
		expect(stamped.roof!.trace.steps.find(step => step.call?.lookup?.keys)?.call?.lookup).toEqual(call?.lookup);
		const pendingQuery = start(separate).city;
		pendingQuery.advanceTo(stampStep.end + 1);
		const resumedQuery: CitySample[] = [];
		new CityWorld(JSON.parse(pendingQuery.save()), row => resumedQuery.push(row)).advanceTo(1000);
		expect(resumedQuery[0]).toEqual(stamped);
		const cars = together.city.packets.legs.filter(leg => leg.cable === lead.from + '>' + lead.to && leg.reply && leg.key === set.id);
		expect(cars.map(leg => leg.t1 - leg.t0)).toEqual([lead.latency, lead.latency]);
		expect(cars[1].t1 - cars[0].t1).toBe(2);
		const inFlight = start(batch).city;
		inFlight.advanceTo(cars[0].t1 + 1);
		const arrived: CitySample[] = [], interrupted: CitySample[] = [];
		const checkpoint = inFlight.save();
		const restored = new CityWorld(JSON.parse(checkpoint), row => arrived.push(row));
		const cut = new CityWorld(JSON.parse(checkpoint), row => interrupted.push(row));
		cut.toggle(lead.id);
		restored.advanceTo(1000);
		cut.advanceTo(1000);
		expect(arrived[0]).toEqual(set);
		expect(interrupted[0]).toMatchObject({ quality: 'Failed', detail: 'SQL reply train interrupted · 1 row arrived.' });
		expect(interrupted[0].records?.returned).toBeUndefined();
		const outgoing = set.roof!.trace.replyTrain!;
		expect(outgoing.cars.map(car => car.value)).toEqual(['4', '3', '2', '1']);
		const fiber = layout.cables.find(cable => cable.from === 'fiber' && cable.to === 'gateway')!;
		for (const car of outgoing.cars) {
			const flights = together.city.packets.legs.filter(leg => leg.id === car.packet);
			expect(flights.map(leg => [leg.from, leg.to, leg.t1 - leg.t0])).toEqual([
				['gateway', 'app', 3], ['fiber', 'gateway', fiber.latency],
			]);
		}
		const loadedTrain = start(batch).city;
		loadedTrain.advanceTo(outgoing.cars[0].arrived! + 1);
		const resumeOutput: CitySample[] = [], loseOutput: CitySample[] = [];
		const outputSave = loadedTrain.save();
		new CityWorld(JSON.parse(outputSave), row => resumeOutput.push(row)).advanceTo(1000);
		const outputCut = new CityWorld(JSON.parse(outputSave), row => loseOutput.push(row));
		outputCut.toggle(fiber.id);
		outputCut.advanceTo(1000);
		expect(resumeOutput).toEqual([set]);
		expect(loseOutput).toHaveLength(1);
		expect(loseOutput[0]).toMatchObject({ quality: 'Failed', roof: { trace: { replyTrain: { failed: true } } } });
		expect(loseOutput[0].roof?.trace.replyTrain?.cars.filter(car => car.arrived !== undefined)).toHaveLength(1);
		expect(loseOutput[0].records?.returned).toBeUndefined();
		const one: RecordOffer = { request: { ...latest.request, take: 1 }, expected: { items: [
			{ root: { id: 4 }, related: { name: 'Mina' } },
		] } };
		const singleton = start(serial, 650, one), batchedSingleton = start(batch, 650, one);
		for (const { city } of [singleton, batchedSingleton]) city.advanceTo(1000);
		expect(batchedSingleton.rows[0].ms - singleton.rows[0].ms).toBe(10);
		expect(batchedSingleton.rows[0].timing?.query).toBe(singleton.rows[0].timing?.query);
	});

	it('lets a read deadline release the caller while preserving the original SQL work and late reply across a save', () => {
		const layout = referenceCity();
		const app = layout.units.find(unit => unit.id === 'app')!;
		app.level = 3;
		const feed = lookupGrid('writer', 'reader');
		const article = lookupGrid('reader', 'writer');
		app.programs = {
			feed: feed.with(0, { ...feed[0]!, waitForReadMs: 106, refusalOnMiss: true }),
			read: article.with(0, { ...article[0]!, waitForReadMs: 40, refusalOnMiss: true }),
		};
		const state = cityInitial(layout, []);
		state.owners = { feed: 'writer', read: 'writer', message: 'writer' };
		const rows: CitySample[] = [], restoredRows: CitySample[] = [], cutRows: CitySample[] = [];
		const world = new CityWorld(state, row => rows.push(row));
		world.act('message', { at: 20 });
		world.advanceTo(500);
		const numbers = Array.from({ length: 3 }, () => world.act('feed', { at: 600, promiseMs: 360 }));
		world.advanceTo(640);
		const checkpoint = world.save();
		const restored = new CityWorld(JSON.parse(checkpoint), row => restoredRows.push(row));
		const lost = new CityWorld(JSON.parse(checkpoint), row => cutRows.push(row));
		const lead = layout.cables.find(cable => cable.from === 'app' && cable.to === 'reader')!;
		lost.toggle(lead.id);
		const next = world.act('feed', { at: 650, promiseMs: 360 });
		expect(restored.act('feed', { at: 650, promiseMs: 360 })).toBe(next);
		const headline = world.act('read', { at: 1000, promiseMs: 360 });
		expect(restored.act('read', { at: 1000, promiseMs: 360 })).toBe(headline);
		for (const city of [world, restored, lost]) city.advanceTo(1500);
		const actual = rows.filter(row => row.operation !== 'message');
		expect(restoredRows).toEqual(actual);
		expect(new Set(actual.map(row => row.id)).size).toBe(5);
		const tied = actual.find(row => row.id === numbers[0])!;
		expect(tied.roof?.trace.steps.find(step => step.call)?.call).toMatchObject({ found: true, source: 'reader' });
		expect(tied.roof?.trace.steps.find(step => step.call)?.call?.timeout).toBeUndefined();
		const queued = actual.find(row => row.id === numbers[2])!;
		expect(queued.units).toContain('writer');
		expect(queued.roof?.trace.steps.find(step => step.call)?.call?.timeout).toEqual({ ms: 106, target: 'reader' });
		expect(queued.feed?.returned).toEqual([1]);
		expect(world.packets.legs.some(leg => leg.key === queued.id && leg.cable === 'app>reader' && leg.reply)).toBe(true);
		expect(world.s.readDeadlineMeters.reader.lateReplies).toBeGreaterThan(0);
		expect(lost.s.readDeadlineMeters.reader.lateReplies).toBe(0);
		expect(cutRows).toHaveLength(3);
		expect(cutRows[0]).toMatchObject({ quality: 'On time', feed: { returned: [1] } });
		expect(cutRows[0].roof?.trace.steps.find(step => step.call)?.call?.timeout?.ms).toBe(106);
		const edition = actual.find(row => row.id === headline)!;
		expect(edition).toMatchObject({ quality: 'On time', headline: { returned: 1 } });
		expect(edition.roof?.trace.steps.find(step => step.call)?.call?.timeout?.target).toBe('writer');
		expect(world.s.readDeadlineMeters.writer).toEqual({ expired: 1, lateReplies: 1 });
	});

	it('recovers Kafka readiness after producer and subscriber interruptions without replaying the file read', () => {
		const layout = referenceCity();
		layout.appTemplate = { upload: lookupGrid('object'), play: lookupGrid('object') };
		const app = layout.units.find(unit => unit.id === 'app')!;
		const store = layout.units.find(unit => unit.id === 'object')!;
		const log = layout.units.find(unit => unit.role === 'log')!;
		expect(cityWire(layout, store, log)).toBe('');
		expect(cityWire(layout, log, app)).toBe('');
		const publisher = layout.cables.find(cable => cable.from === store.id && cable.to === log.id)!;
		const subscriber = layout.cables.find(cable => cable.from === log.id && cable.to === app.id)!;
		const state = cityInitial(layout, []);
		state.screeningProfile = { creators: 1, uploadEveryMs: 50, openAfterMs: 1100, rendition: 'Preview',
			pickup: { checkEveryMs: 500, checks: 16, dueMs: { Preview: 6000, HD: 10000 } } };
		const rows: CitySample[] = [];
		const city = new CityWorld(state, row => rows.push(row));
		city.act('upload', { at: 10 });
		city.advanceTo(150);
		const anchor = rows[0];
		city.screen(anchor, 'log-notice');
		const read = (world: CityWorld) => world.screeningFor(anchor)!;
		const topic = (world: CityWorld) => world.s.logs[log.id].readyFilms;
		city.advanceTo(3010);
		expect(read(city)).toMatchObject({ logged: 0, sent: 0 });
		const publishing = city.save();
		const outbox = new CityWorld(JSON.parse(publishing));
		const retryPublish = new CityWorld(JSON.parse(publishing));
		const consumer = new CityWorld(JSON.parse(publishing));
		const restart = new CityWorld(JSON.parse(publishing));
		const expired = new CityWorld(JSON.parse(publishing));
		outbox.toggle(publisher.id);
		outbox.advanceTo(3200);
		expect(read(outbox)).toMatchObject({ logged: 0, sent: 0 });
		outbox.toggle(publisher.id);
		retryPublish.advanceTo(3013);
		retryPublish.toggle(publisher.id);
		retryPublish.advanceTo(3200);
		expect(topic(retryPublish)?.next).toBe(1);
		expect(read(retryPublish).uploads[0].pickup?.publication?.confirmed).toBeUndefined();
		retryPublish.toggle(publisher.id);
		consumer.advanceTo(3013);
		consumer.toggle(subscriber.id);
		consumer.advanceTo(3200);
		expect(read(consumer)).toMatchObject({ logged: 1, sent: 0 });
		expect(topic(consumer)?.offsets[app.id]).toBeUndefined();
		consumer.advanceTo(4000);
		consumer.toggle(subscriber.id);
		expect(topic(consumer)?.flights[app.id]).toBeUndefined();
		consumer.advanceTo(4001);
		expect(topic(consumer)?.flights[app.id]?.offset).toBe(1);
		restart.toggle(app.id);
		restart.advanceTo(3200);
		expect(read(restart)).toMatchObject({ logged: 1, sent: 0 });
		restart.toggle(app.id);

		city.advanceTo(3022);
		expect(read(city)).toMatchObject({ logged: 1, notices: 1, delivered: 0 });
		expect(topic(city)?.offsets[app.id]).toBeUndefined();
		const replay = new CityWorld(JSON.parse(city.save()));
		const overlapping = new CityWorld(JSON.parse(city.save()));
		expect(overlapping.screen(anchor, 'log-notice')).toBe(2);
		expect(overlapping.screeningFor(anchor)?.id).toBe(2);
		expect(overlapping.screeningFor(anchor, 1)?.id).toBe(1);
		expect(overlapping.screeningFor(read(city).uploads[0].upload!, 2)?.id).toBe(1);
		replay.toggle(subscriber.id);
		replay.advanceTo(3200);
		expect(topic(replay)?.offsets[app.id]).toBeUndefined();
		replay.toggle(subscriber.id);

		for (const world of [city, outbox, retryPublish, consumer, restart, replay]) {
			world.advanceTo(10_000);
			expect(read(world)).toMatchObject({ logged: 1, notices: 1, delivered: 1, sent: 1, missedNotices: 0 });
			expect(read(world).uploads[0].pickup?.publication?.confirmed).toBe(true);
			expect(topic(world)?.next).toBe(1);
			expect(topic(world)?.offsets[app.id]).toBe(1);
		}
		expect(read(replay).uploads[0].pickup?.notice?.replays).toBe(1);

		expired.toggle(subscriber.id);
		expired.advanceTo(24_001);
		expect(read(expired)).toMatchObject({ missedNotices: 1, sent: 0, delivered: 0 });
		const original = read(expired).uploads[0].upload!;
		expired.watchFilm(original, 'Preview');
		expired.watchFilm(original, 'Preview');
		expired.advanceTo(25_000);
		expect(read(expired)).toMatchObject({ missedNotices: 1, sent: 1, delivered: 1, timely: 0 });
		expect(read(expired).uploads[0].pickup?.last?.film?.address).toEqual(read(expired).uploads[0].pickup?.address);
	});

	it('shares a constrained worker across reachable stores without favoring layout order', () => {
		const layout = referenceCity();
		layout.appTemplate = { upload: lookupGrid('object') };
		const dock = layout.units.find(unit => unit.id === 'app')!;
		const worker = layout.units.find(unit => unit.id === 'worker')!;
		const archive = install(layout, layout.sites[0], 'object', { x: 1760, y: 352 }, 'ship-archive')!;
		expect(cityWire(layout, dock, archive)).toBe('');
		expect(cityWire(layout, archive, worker)).toBe('');
		expect(cityWire(layout, worker, archive)).toBe('');
		const city = new CityWorld(cityInitial(layout, []));
		city.setEncoderAssignment('worker', 'Preview');
		for (const [at, store] of [[10, 'object'], [30, 'object'], [50, archive.id]] as const)
			city.act('upload', { at, upload: { order: 1, started: at, store } });
		city.advanceTo(1004);
		expect(city.inspect('worker')).toContainEqual(['From store', 'object']);
		const restored = new CityWorld(JSON.parse(city.save()));
		restored.advanceTo(2007);
		expect(restored.inspect('worker')).toContainEqual(['From store', archive.id]);
		expect(restored.waitingForEncoder('object', 'Preview')).toBe(1);
		restored.advanceTo(3010);
		expect(restored.s.objects[archive.id].films?.[1].Preview?.delivered).toBe(3009);
		expect(restored.waitingForEncoder(archive.id, 'HD')).toBe(1);
	});

	it('advances the shared clock and keeps payloads off dedicated controllers on every registered floor', () => {
		const advance = vi.spyOn(Engine.prototype, 'advanceTo');
		try {
			for (const group of [campaign, workshopBoards]) {
				for (const shift of group) {
					advance.mockClear();
					const result = shift.measure(shift.card.start, 37);
					expect(advance.mock.contexts.some(clock => clock instanceof Engine && clock.now > 0), shift.key).toBe(true);
					expect(result.checks.every(check => Number.isFinite(check.value)), shift.key).toBe(true);
					// A placement command may have its own link. Application
					// requests and their replies belong to the serving machines.
					const controlOnly = (pad: number) => {
						const gear = result.fitted?.[pad];
						return !!gear?.controller && !gear.host;
					};
					const misrouted = result.marks.find(m => m.from !== undefined && m.from !== m.pad &&
						m.notice !== 'command' && (controlOnly(m.from) || controlOnly(m.pad)));
					expect(misrouted, shift.key).toBeUndefined();
				}
			}
		} finally {
			advance.mockRestore();
		}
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

		// A module sits on its host's roof and moves with it.
		const intake = floor.mount('app', 'in', { col: 0, row: 0 }, 'right', 'intake');
		const roof = buildings.nodejs.roof;
		if (!roof) throw new Error('Node.js carries a roof');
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
				{ id: 'nodejs', type: 'nodejs', at: { u: 6, v: 0 }, settings: { level: 1, autoscale: 4 } },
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
				{ id: 'nodejs', type: 'nodejs', at: { u: 10, v: -3 } },
				{ id: 'nodejs-2', type: 'nodejs', at: { u: 10, v: 3 } },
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
			{ at: 400, command: { kind: 'mount', id: 'nodejs-3/0,1', host: 'nodejs-3', type: 'in', cell: { col: 0, row: 1 }, direction: 'right' } },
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
		// The floor decided the service: its buildings are the machines, its cables the routes, its roof the program.
		const third = coarse.world.board.nodes.find(n => n.id === 'nodejs-3');
		expect(third?.kind).toBe('app');
		expect(third?.program?.grid.filter(Boolean)).toEqual([{ kind: 'in', direction: 0 }]);
		expect(coarse.world.board.links.map(([a, b]) => a + '>' + b)).toEqual(
			['modem>nginx', 'nginx>nodejs-2', 'nodejs>postgresql', 'nodejs-2>postgresql', 'nginx>nodejs-3', 'nodejs-3>postgresql']);
		expect(coarse.world.meters.value('uptime')).toBeGreaterThan(90);
		// The floor refuses what it would refuse anywhere: a taken spot, ports that do not match.
		expect(coarse.place('postgresql', { u: 16, v: 0 })).toBe('That spot is taken');
		expect(coarse.connect('postgresql', 'modem')).toBe('Those ports do not fit');
		// A saved attempt resumes exactly.
		const half = LiveFloor.replay(floorSetup, journal.slice(0, 2), 600.25);
		const resumed = LiveFloor.restore(floorSetup, JSON.parse(JSON.stringify(half.checkpoint())));
		for (const { at, command } of journal.slice(2)) {
			resumed.advanceTo(at);
			expect(resumed.run(command)).toBeUndefined();
		}
		resumed.advanceTo(2500);
		expect(result(resumed)).toEqual(result(coarse));
	});
});
