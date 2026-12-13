import { describe, expect, it } from 'vitest';
import { Factory } from '../engine';
import { cacheFor, newStorage, Records } from '../records';
import { newRequestLink, RequestLinks } from '../request-links';
import { NetworkTrial, emptyNetwork } from '../sandbox-network';
import { copyBoard, link, offers, place, starter } from '../topology';
import { ClickLedger } from '../reporting';
import { newChannel, ReportChannel } from '../report-channel';
import type { Trace } from '../workload';
import { cacheLookup, setCacheLifetime } from '../cache-policy';

const boardWithOneApp = () => {
	const b = starter('connected');
	b.links = b.links.filter(([a, b]) => a !== 'app2' && b !== 'app2');
	return b;
};
describe('request routing and record ownership', () => {
	it('reports every protocol mismatch and sends no application traffic down either wire', () => {
		for (const reverse of [true, false]) {
			const b = boardWithOneApp(),
				lb = b.nodes[1];
			const cache = place(b, 'cache', 400, 50)!;
			b.links = b.links.filter(([a]) => a !== lb.id);
			for (const node of reverse ? [cache, b.nodes[4]] : [b.nodes[4], cache]) link(b, lb, node);
			const f = new Factory(b, offers[0]);
			f.customer('read');
			f.tick('manual');
			expect(f.lastCustomer?.status).toBe(503);
			expect(f.lastCustomer?.steps.at(-1)?.name).toBe(lb.label);
			expect(f.inspectRouting(lb).issues).toHaveLength(2);
			expect(f.flow.has(lb.id + '>' + cache.id)).toBe(false);
		}
	});
	it('fetches on a cache-aside miss and keeps an unexpired hit during a writer disconnect', () => {
		const b = boardWithOneApp(),
			app = b.nodes[2];
		const cache = place(b, 'cache', 400, 50)!;
		link(b, app, cache);
		const f = new Factory(b, offers[0]);
		f.customer('read');
		f.tick('manual');
		expect(f.lastCustomer?.steps.at(-1)?.name).toBe(b.nodes[4].label);
		b.links = b.links.filter(([a, z]) => a !== app.id || z !== 'db1');
		f.customer('read');
		f.tick('manual');
		expect(f.lastCustomer?.steps.at(-1)?.name).toBe(cache.label);
		expect(f.lastCustomer?.ok).toBe(true);
		f.customer('read', undefined, 1);
		f.tick('manual');
		expect(f.lastCustomer?.failure).toContain('No source for key 1');
	});
	it('preserves an existing deadline through hits, edits and a policy change', () => {
		const b = boardWithOneApp(), app = b.nodes[2], db = b.nodes[4];
		const cache = place(b, 'cache', 400, 50)!;
		link(b, app, cache);
		link(b, cache, db);
		const f = new Factory(b, offers[0]);
		f.customer('read');
		f.tick('manual');
		expect(f.lastCustomer?.cacheLookup).toEqual({ outcome: 'cold' });
		const deadline = f.cacheSnapshot(cache.id).lastExpiry;
		setCacheLifetime(cache, 0.5);
		f.customer('edit', 'New headline');
		f.tick('manual');
		f.customer('read');
		f.tick('manual');
		expect(f.lastCustomer).toMatchObject({
			version: 1, expected: 2, stale: true, cacheLookup: { outcome: 'hit', version: 1 },
		});
		expect(f.cacheSnapshot(cache.id).lastExpiry).toBe(deadline);
		expect(cacheLookup(deadline - 1, deadline, 1)).toEqual({ outcome: 'hit', version: 1, remainingMs: 1 });
		expect(cacheLookup(deadline, deadline, 1)).toEqual({ outcome: 'expired', version: 1 });
		while (f.time * 1000 < deadline) f.tick('manual');
		f.customer('read');
		f.tick('manual');
		expect(f.lastCustomer).toMatchObject({
			version: 2, expected: 2, stale: false, cacheLookup: { outcome: 'expired', version: 1 },
		});
		expect(f.cacheSnapshot(cache.id)).toMatchObject({ expired: 1, evicted: 0, resident: 0 });
		f.customer('read');
		f.tick('manual');
		expect(f.lastCustomer?.cacheLookup?.outcome).toBe('expired');
	});
	it('scopes record versions and cached headlines to each writer and key', () => {
		const b = boardWithOneApp(),
			app = b.nodes[2];
		const f = new Factory(b, offers[0]);
		const db = place(b, 'primary', 400, 50)!;
		link(b, app, db);
		for (const [key, headline] of [
			[1, 'First'],
			[2, 'Second'],
		] as const) {
			f.customer('edit', headline, key);
			f.tick('manual');
		}
		f.customer('read', undefined, 1);
		f.tick('manual');
		expect(f.lastCustomer).toMatchObject({ headline: 'First', version: 2, dataset: 'db1' });
		app.writerId = db.id;
		f.customer('read', undefined, 1);
		f.tick('manual');
		expect(f.lastCustomer).toMatchObject({ version: 1, dataset: db.id });
	});
	it('replicates sustained writes and freezes only the disconnected reader', () => {
		const b = boardWithOneApp(),
			db = b.nodes[4];
		const a = place(b, 'replica', 450, 40)!,
			z = place(b, 'replica', 450, 200)!;
		link(b, db, z);
		const r = new Records(newStorage());
		for (let second = 0; second <= 6; second++) {
			if (second === 4) b.links = b.links.filter(([from, to]) => from !== db.id || to !== z.id);
			r.advance(second * 1000, b);
			r.write(db.id, 0, second * 1000);
		}
		expect(r.read(a, 0)?.version).toBe(6);
		expect(r.read(z, 0)?.version).toBe(3);
		link(b, db, z);
		r.advance(7000, b);
		expect(r.read(z, 0)).toEqual(r.read(a, 0));
	});
	it('preserves warm cache, queued work and later replica updates across a save', () => {
		const b = boardWithOneApp();
		const reader = place(b, 'replica', 400, 50)!;
		link(b, b.nodes[2], reader);
		link(b, b.nodes[2], place(b, 'cache', 550, 50)!);
		const f = new Factory(b, offers[0]);
		f.customer('edit', 'Updated');
		f.tick();
		f.customer('read');
		const snapshot = JSON.parse(JSON.stringify(f.checkpoint()));
		expect(snapshot.scheduled.length).toBeGreaterThan(0);
		expect(snapshot.storage.pending.length).toBeGreaterThan(0);
		const resumed = new Factory(copyBoard(b), offers[0]);
		resumed.restore(snapshot);
		for (let i = 0; i < 4; i++) {
			f.tick();
			resumed.tick();
		}
		expect(resumed.checkpoint()).toEqual(f.checkpoint());
	});
	it('retains a committed edit if its acknowledgement is lost and reuses its receipt on retry', () => {
		const b = boardWithOneApp();
		const f = new Factory(b, offers[0]);
		// Delay this request until its commit and its reply straddle a tick boundary.
		const saved = f.checkpoint();
		saved.scheduled.push({
			at: 956,
			value: { kind: 'start', op: 'edit', key: 1, manual: true, token: 'publish-1' },
		});
		f.restore(saved);
		f.tick('manual');
		const cable = b.links.find(([a, z]) => a === 'app1' && z === 'db1')!;
		b.links = b.links.filter((c) => c !== cable);
		f.tick('manual');
		expect(f.lastCustomer).toMatchObject({ ok: false, committed: true, version: 2 });
		link(b, b.nodes[2], b.nodes[4]);
		f.customer('edit', undefined, 1, 'publish-1');
		f.tick('manual');
		expect(f.lastCustomer).toMatchObject({ ok: true, version: 2, expected: 2 });
	});
	it('makes deadlines relative to arrival and preserves FIFO reservations between seconds', () => {
		const b = boardWithOneApp(),
			wire = b.links[0];
		const memory = { [wire[2]!]: { ...newRequestLink(), bandwidth: 2 } };
		const first = new RequestLinks(b, memory, 1000);
		expect(first.send(wire[0], wire[1], 990, 1990)).toBe(1490);
		const second = new RequestLinks(b, memory, 2000);
		expect(second.send(wire[0], wire[1], 1000, 2000)).toBe(1990);
		expect(second.send(wire[0], wire[1], 1001, 2001)).toBeNull();
	});
	it('selects one cache owner regardless of cable order and uses the same owner in the sandbox', () => {
		const b = boardWithOneApp(),
			app = b.nodes[2];
		const caches = [place(b, 'cache', 400, 30)!, place(b, 'cache', 400, 180)!];
		for (const c of caches) link(b, app, c);
		const owner = cacheFor(caches, 8)!;
		expect(cacheFor(caches.reverse(), 8)).toBe(owner);
		const trial = new NetworkTrial();
		expect(trial.second({ board: b, time: 0, incident: null, webSlots: new Map([['app1', 2]]) }, net => {
			net.admit(8, 1, 'read', 0);
			net.admit(8, 2, 'read', 500);
		}).reads).toBe(2);
		expect(trial.memory.caches[owner.id]).toHaveLength(1);
	});
	it('counts a duplicate reporting delivery once across two sinks', () => {
		const ledger = new ClickLedger(),
			a = new ReportChannel(newChannel(), true, 'A', 'a'),
			b = new ReportChannel(newChannel(), true, 'B', 'b');
		b.delivered.push(1);
		ledger.process({ mode: 'inline', buffer: 0 }, 1, 1, true, true, 1, false, {
			route: a,
			channels: [a, b],
		});
		expect(ledger.counted).toBe(1);
	});
});

it('keeps a sandbox hop still in flight tied to the cable it was sent on', () => {
	const b = boardWithOneApp();
	const firstWire = b.links.find(([from]) => from === 'clients')!;
	const memory = emptyNetwork();
	memory.wires[firstWire[2]!] = { ...newRequestLink(), bandwidth: 2 };
	const trial = new NetworkTrial(memory), webSlots = new Map([['app1', 2]]);
	expect(trial.second({ board: b, time: 0, incident: null, webSlots }, net => net.admit(3, 1, 'read', 990)).reads).toBe(0);
	b.links = b.links.filter((c) => c !== firstWire);
	link(b, b.nodes[0], b.nodes[1]);
	expect(trial.second({ board: b, time: 1, incident: null, webSlots }).reads).toBe(0);
	expect(memory.lastTrace?.failure).toContain('Cable cut');
});

it('promotes only an initialized reader and copies its last applied records', () => {
	const b = boardWithOneApp(),
		db = b.nodes[4],
		replica = place(b, 'replica', 410, 75)!;
	const r = new Records(newStorage());
	r.advance(0, b);
	expect(r.promote(replica)).toBe(false);
	r.write(db.id, 1, 0, 'Saved');
	r.advance(2000, b);
	r.write(db.id, 1, 2100, 'Still replicating');
	expect(r.promote(replica)).toBe(true);
	expect(replica.kind).toBe('primary');
	expect(r.read(replica, 1)).toEqual({ version: 2, headline: 'Saved' });
	expect(r.read(db, 1)?.version).toBe(3);
});

it('serves warm read-through entries after the origin cable fails and isolates a new origin', () => {
	const board = boardWithOneApp();
	const app = board.nodes.find(n => n.id === 'app1')!;
	const writer = board.nodes.find(n => n.id === 'db1')!;
	const cache = place(board, 'cache', 400, 50)!;
	expect(link(board, app, cache)).toBe(true);
	expect(link(board, cache, writer)).toBe(true);
	const memory = emptyNetwork(), trial = new NetworkTrial(memory), webSlots = new Map([[app.id, 1]]);
	const read = (time: number, id: number) =>
		trial.second({ board, time, incident: null, webSlots }, net => net.admit(0, id, 'read', 0)).reads;
	expect(read(0, 1)).toBe(1);
	board.links = board.links.filter(([from,to]) => from !== cache.id || to !== writer.id);
	expect(read(1, 31)).toBe(1);
	expect(memory.lastTrace?.steps.some(step => step.operation === 'Cache hit')).toBe(true);
	const newWriter = place(board, 'primary', 808, 180)!;
	expect(link(board, cache, newWriter)).toBe(true);
	cache.writerId = newWriter.id;
	expect(read(2, 62)).toBe(1);
	expect(memory.lastTrace).toMatchObject({ dataset: newWriter.id });
	expect(memory.lastTrace?.steps.some(step => step.operation === 'Cache miss')).toBe(true);
});

it('shows replication reservations and waits for a slow cable to finish transferring the copy', () => {
	const board = boardWithOneApp();
	const writer = board.nodes.find(n => n.id === 'db1')!;
	const reader = place(board, 'replica', 820, 180)!;
	expect(link(board, writer, reader)).toBe(true);
	const wire = board.links.at(-1)![2]!;
	const memory = emptyNetwork();
	const storage = memory.storage = newStorage();
	const records = new Records(storage);
	records.seed(writer.id, 0, {version: 2});
	memory.wires[wire] = { ...newRequestLink(), bandwidth: 1, buffer: 0 };
	const trial = new NetworkTrial(memory);
	const begin = (time: number) => trial.second({ board, time, incident: null, webSlots: new Map([['app1',1]]) });
	begin(0);
	begin(2);
	expect(trial.network.links.flow.get(writer.id + '>' + reader.id)).toBe(1);
	expect(memory.wires[wire].slots[0]).toMatchObject({start:2000,end:3000});
	expect(records.read(reader, 0)).toBeUndefined();
	begin(3);
	expect(records.read(reader, 0)?.version).toBe(2);
});

it('preserves acknowledged dataset identity and reports loss when recovering a lagging writer', () => {
	const board = boardWithOneApp();
	const writer = board.nodes.find(n => n.id === 'db1')!;
	const app = board.nodes.find(n => n.id === 'app1')!;
	const reader = place(board, 'replica', 820, 180)!;
	link(board, writer, reader);
	link(board, app, reader);
	const records = new Records(newStorage());
	records.seed(writer.id, 0, {version: 2});
	records.advance(0, board);
	records.advance(2000, board);
	records.write(writer.id, 0, 2100);
	records.observeReply({ id: 1, key:0, kind:'edit', start:2100, dataset:writer.id, committed:true,
		version:3, expected:2, steps:[], ms:20, ok:true });
	expect(records.failover(board, reader, writer.id)).toBe(true);
	expect(records.read(reader, 0)?.version).toBe(2);
	expect(records.state.lastFailover?.lost).toEqual([{key:0, acknowledged:3, recovered:2}]);
	expect(records.state.acknowledged?.[0][writer.id]).toBe(3);
	expect(reader.datasetId).toBe(writer.id);
	expect(records.write(reader.id, 0, 2200).version).toBe(4);
});
