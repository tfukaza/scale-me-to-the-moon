import { fill, lookup } from '../resources/cache';
import { cacheIsLive, cacheLookup, defaultCachePolicy } from '../service/cache-policy';
import type { InstalledHop } from '../service/connections';
import { datasetFor, machineDataset, writerFor, type StoredRecord } from '../service/records';
import type { Hop } from '../service/request-path';
import { cacheWrites, defaultFlushMs, type Machine } from '../service/topology';
import { saving, type Trace } from '../service/workload';
import { landFlight, type Capacity, type Kernel } from '../engine/kernel';
import type { Message, ReplyContext, Station } from '../engine/station';
import { serveInTurn } from './processor';
import { raiseEvent } from './trigger';
import { routeStore, selfFetching, send, stores, towards } from './routing';

/**
 * A key-value cache. It answers reads from the copies it holds and reports a miss otherwise; a read-through
 * cache then fetches the record itself. Edits reach it as its write policy says: set after the commit, written
 * through to the database, or buffered and written behind. It keeps everything in memory only.
 */
export class CacheStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, cache: Machine, at: number, hop: Hop, k: Kernel) {
		const app = k.graph.machine(hop.app!);
		if (!app) return k.path.fail(t, at, 'Calling app removed.');
		if (saving(t)) return this.write(t, cache, at, k);
		if (hop.set && t.dataset) {
			// The caller read the record elsewhere and hands it over to keep, like a Redis SET after a miss.
			this.keep(cache, t.dataset, t.key, { version: t.version, ...(t.got && t.got > 1 ? { rows: t.got } : {}), ...(t.result ? { values: t.result } : {}) }, at, k);
			t.steps.at(-1)!.operation = 'Cache set · key ' + t.key;
			return k.path.reply(t, at);
		}
		// A read-through cache fetches its own misses; otherwise the calling app queries its store (cache-aside).
		const source = selfFetching(k, cache) ? cache : app;
		const dataset = datasetFor(source, stores(k, source), k.board, t.key);
		const items = k.cache(cache.id);
		const key = (dataset ?? '') + '/' + t.key;
		while (items.size > (cache.cachePolicy ?? defaultCachePolicy).entries) items.delete(items.keys().next().value!);
		// A write-behind cache always serves the edits it has not written yet, even if their copy was evicted.
		const buffered = k.writeBuffer?.(cache.id).get(key);
		const held = items.get(key);
		if (buffered && (!held || !cacheIsLive(held.expires, at) || held.record.version < buffered.record.version))
			this.keep(cache, buffered.dataset, t.key, buffered.record, at, k);
		const item = items.get(key);
		t.cacheLookup = item ? cacheLookup(at, item.expires, item.record.version) : { outcome: 'cold' };
		if (item && t.cacheLookup.outcome === 'hit') {
			lookup(items, key, at, cache.cachePolicy?.eviction === 'fifo');
			t.version = item.record.version; t.dataset = item.dataset;
			t.got = item.record.rows ?? 1;
			t.result = item.record.values;
			t.steps.at(-1)!.operation = 'Cache hit · key ' + t.key;
			k.lookup?.(t, true, cache.id, at);
			k.path.reply(t, at);
		} else {
			if (item) items.delete(key);
			t.steps.at(-1)!.operation = t.cacheLookup.outcome === 'expired'
				? 'Cache miss · expired key ' + t.key : 'Cache miss · key ' + t.key;
			k.lookup?.(t, false, cache.id, at);
			if (source === app) return k.path.reply(t, at, undefined, true);
			if (cache.coalesce) {
				// One fetch per key: whoever misses while it is under way waits for it and looks again.
				const flight = cache.id + '|' + key, under = k.flights.get(flight);
				if (under) {
					t.steps.at(-1)!.operation = 'Wait for the fetch of key ' + t.key + ' under way';
					under.waiting.push({ trace: t, hop, since: at });
					return;
				}
				k.flights.set(flight, { leader: t.id, cache: cache.id, waiting: [] });
				t.flight = flight;
			}
			routeStore(k, t, cache, at, cache.id);
		}
	}

	/** A record this cache fetched for itself comes back from the database: it keeps a copy. */
	returned(t: Trace, cache: Machine, at: number, reply: ReplyContext, link: InstalledHop, k: Kernel) {
		const fill = reply.fill;
		if (fill && !t.failure && fill.cache === link.from) this.keep(cache, fill.dataset, fill.key, fill.record, at, k);
		if (t.flight) landFlight(k, t.flight, at);
		return false;
	}

	receive(message: Message, cache: Machine, at: number, k: Kernel) {
		if (message.kind === 'fill') {
			const { fill, cable } = message;
			this.keep(cache, fill.dataset, fill.key, fill.record, at, k);
			const ack = k.path.transport.transfer(cable, at, message.deadline ?? Infinity, true);
			if (ack !== null) k.schedule(ack.due, { kind: 'fillAck', cable, fill, dropped: ack.dropped, droppedPacket: ack.packet });
			return true;
		}
		if (message.kind !== 'evict' || !k.online(cache.id, at)) return false;
		k.cache(cache.id).delete(message.fill.dataset + '/' + message.fill.key);
		return true;
	}

	/** A flushed edit did not reach the database: the cache keeps it for its next flush unless a newer edit replaced it. */
	undelivered(message: Message, cache: Machine, _at: number, k: Kernel) {
		if (message.kind !== 'flush') return false;
		const buffer = k.writeBuffer?.(cache.id);
		if (!buffer) return false;
		const { write } = message, key = write.dataset + '/' + write.key;
		const newer = buffer.get(key);
		if (!newer || newer.record.version < write.record.version) buffer.set(key, write);
		return true;
	}

	/** Writes the buffered edits of a write-behind cache when its flush interval ends. */
	wake(cache: Machine, at: number, k: Kernel) {
		if (cacheWrites(cache) !== 'behind' || at % (cache.flushMs ?? defaultFlushMs) !== 0) return;
		const buffer = k.writeBuffer?.(cache.id);
		if (!buffer?.size || !k.online(cache.id, at)) return;
		// Repeated edits of a record were coalesced on arrival, so each buffered edit is sent once.
		for (const [key, write] of buffer) {
			const next = towards(k, cache, write.writer);
			if (next && send(k, k.graph.hop(cache.id, next.id), at, cable => ({ kind: 'flush', write, cache: cache.id, cable })))
				buffer.delete(key);
		}
	}

	/** Its copies are gone, and so are the edits it accepted but had not written. */
	powerLost(cache: Machine, at: number, k: Kernel) {
		k.cache(cache.id).clear();
		for (const [id, flight] of [...k.flights]) if (flight.cache === cache.id) landFlight(k, id, at);
		k.writeBuffer?.(cache.id).clear();
	}

	/** An edit that reaches the cache: a write-through SET, a write through the cache to its database, or a write-behind. */
	private write(t: Trace, cache: Machine, at: number, k: Kernel) {
		if (t.committed) {
			this.keep(cache, t.dataset!, t.key, { version: t.version, ...(t.body ? { values: t.body } : {}) }, at, k);
			t.steps.at(-1)!.operation = 'Cache set · key ' + t.key;
			return k.path.reply(t, at);
		}
		if (cacheWrites(cache) === 'through') return routeStore(k, t, cache, at, cache.id);
		const writer = writerFor(cache, stores(k, cache), t.key);
		const buffer = k.writeBuffer?.(cache.id);
		if (!writer || !buffer)
			return k.path.reject(t, at, cache.label + ' writes edits behind but has no cable to a primary database to write them to.');
		const dataset = machineDataset(writer, k.board) ?? writer.id;
		const record: StoredRecord = { version: k.records.reserveVersion(writer.id, t.key), ...(t.body ? { values: t.body } : {}) };
		buffer.set(dataset + '/' + t.key, { writer: writer.id, dataset, key: t.key, record });
		this.keep(cache, dataset, t.key, record, at, k);
		t.dataset = dataset;
		t.committed = true;
		t.version = record.version;
		t.steps.at(-1)!.operation = 'Buffered edit · key ' + t.key;
		k.path.reply(t, at);
	}

	/** Stores a copy of a record, dropping expired copies first and the oldest ones when the cache is full. */
	private keep(cache: Machine, dataset: string, recordKey: number, record: StoredRecord, at: number, k: Kernel) {
		const policy = cache.cachePolicy ?? defaultCachePolicy;
		const items = k.cache(cache.id);
		const key = dataset + '/' + recordKey;
		fill(items, key, { record, dataset, expires: at + policy.ttl * 1000 }, at, policy.entries, this.dropped(cache, at, k));
	}

	/** Reports each copy the cache discards to the triggers listening to it, or nothing when none is. */
	private dropped(cache: Machine, at: number, k: Kernel) {
		if (!k.graph.listeners(cache.id).length) return undefined;
		return (key: string, why: 'expired' | 'evicted') =>
			raiseEvent(k, cache, { source: cache.id, name: why, key: Number(key.slice(key.lastIndexOf('/') + 1)), depth: 0 }, at);
	}
}
