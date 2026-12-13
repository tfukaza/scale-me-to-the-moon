import { Connections } from '../../../factory/connections';
import { ConnectionPool } from '../../../factory/connection-pool';
import { DatabaseWindow } from '../../../factory/database-window';
import type { Incident } from '../../../factory/incidents';
import { Records, newStorage } from '../../../factory/records';
import { RequestLinks } from '../../../factory/request-links';
import type { BufferedWrite, Hop, WebEvent } from '../../../factory/request-path';
import type { Board, Machine } from '../../../factory/topology';
import type { Trace } from '../../../factory/workload';
import { Faults } from '../../engine/faults';
import type { CacheItems, CacheMeter, Capacity, Host, MachineState, WriteBuffer } from '../../engine/kernel';
import type { Station } from '../../engine/station';
import { Stations } from '../../engine/stations';
import { webStation } from '..';

let nextId = 1;
export function makeTrace(kind: Trace['kind'] = 'read', key = 0, start = 0): Trace {
	return { id: nextId++, kind, key, start, steps: [], path: [], version: 0, expected: 1, ms: 0, ok: false };
}

function entry<K, V>(map: Map<K, V>, key: K, make: () => V) {
	let value = map.get(key);
	if (value === undefined) map.set(key, value = make());
	return value;
}

/**
 * The smallest host the stations run on: every machine serves a request the moment it arrives, events run in
 * time order, and outcomes are collected for the test to read.
 */
export function makeFloor(board: Board, stationOf: (node: Machine) => Station = webStation, online = (_id: string) => true) {
	const graph = new Connections(board);
	const storage = newStorage();
	const records = new Records(storage);
	const queue: { at: number; order: number; event: WebEvent }[] = [];
	const finished: Trace[] = [];
	const hops: Hop[] = [];
	const lost: BufferedWrite[] = [];
	const replied: string[] = [];
	const caches = new Map<string, CacheItems>(), meters = new Map<string, CacheMeter>();
	const buffers = new Map<string, WriteBuffer>(), cursors = new Map<string, number>();
	let order = 0;
	const host: Host = {
		board, graph, records, receipts: new Map(), sharedPublication: false,
		links: new RequestLinks(board, storage.wires ??= {}, 1000),
		route: () => graph,
		cursor: id => {
			const cursor = cursors.get(id) ?? 0;
			cursors.set(id, cursor + 1);
			return cursor;
		},
		cache: id => entry(caches, id, () => new Map()),
		cacheMeter: id => entry(meters, id, () => ({ hits: 0, misses: 0, expired: 0, evicted: 0 })),
		writeBuffer: id => entry(buffers, id, () => new Map()),
		advanceRecords: at => records.advance(at, board),
		online: id => online(id),
		deadline: () => Infinity,
		schedule: (at, event) => queue.push({ at, order: order++, event }),
		process: (trace, node, at, hop) => {
			hops.push(hop);
			trace.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: 0, operation: hop.reason });
			queue.push({ at, order: order++, event: { kind: 'processed', trace, hop } });
		},
		finish: (trace, at, ok) => {
			trace.ok = ok;
			trace.ms = at - trace.start;
			finished.push(trace);
		},
		replied: cable => replied.push(cable.from + '>' + cable.to),
		lost: (_cache, writes) => lost.push(...writes),
	};
	const stations = new Stations(host, stationOf);
	const machine = (id: string) => {
		const found = graph.machine(id);
		if (!found) throw new Error('No machine ' + id);
		return found;
	};
	return {
		host, stations, finished, hops, lost, replied, records, machine,
		cache: (id: string) => host.cache(id),
		buffer: (id: string) => entry(buffers, id, () => new Map()),
		/** Runs every scheduled event, earliest first. Returns the time of the last one. */
		run() {
			let now = 0;
			while (queue.length) {
				queue.sort((a, b) => a.at - b.at || a.order - b.order);
				const next = queue.shift()!;
				now = next.at;
				stations.dispatch(next.at, next.event);
			}
			return now;
		},
		/** Sends one request in at the public source and runs it to its end. */
		request(kind: Trace['kind'] = 'read', key = 0, at = 0) {
			const trace = makeTrace(kind, key, at);
			stations.enter(trace, machine('clients'), at);
			this.run();
			return trace;
		},
	};
}

/** Capacity with real pools and processors, counting what stations report. */
export function makeCapacity(incident: Incident | null = null, patienceMs = 2000) {
	const states = new Map<string, MachineState>(), pools = new Map<string, ConnectionPool>();
	const opened = new Map<string, number>(), windows = new Map<string, DatabaseWindow>();
	const refusals = { connectionRefusals: 0, poolTimeouts: 0 };
	let second = 0;
	const capacity: Capacity = {
		faults: new Faults(() => incident),
		machine: id => entry(states, id, () => ({ free: 0, processed: 0, forwarded: 0, arrivals: 0, incoming: 0, cache: new Map() })),
		second: () => second,
		patience: trace => trace.start + patienceMs,
		pool: (caller, db, shape) => entry(pools, caller + '>' + db, () => new ConnectionPool(shape.pool, shape.waitMs)),
		activeConnections: (db, at) => {
			let busy = 0;
			for (const [key, pool] of pools) if (key.endsWith('>' + db)) busy += pool.inUse(at);
			return busy;
		},
		opened: db => opened.get(db) ?? 0,
		open: db => { opened.set(db, (opened.get(db) ?? 0) + 1); },
		window: db => entry(windows, db, () => new DatabaseWindow()),
		refused: (_trace, reason) => { refusals[reason]++; },
		pooled: () => {},
	};
	return { capacity, refusals, setSecond: (value: number) => { second = value; } };
}
