import { fill, lookup } from '../resources/cache';
import { defaultCachePolicy } from '../service/cache-policy';
import type { Hop } from '../service/request-path';
import type { Machine } from '../service/topology';
import type { Trace } from '../service/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Station } from '../engine/station';
import { serveInTurn } from './processor';
import { raiseEvent } from './trigger';

/**
 * A key-value cache such as Redis. It keeps copies of rows in memory and answers the statements it is sent, like any
 * store: a select finds the copy of the request's key or misses, an insert keeps the row the request carries, an apply
 * keeps it unless the copy is newer, and a delete drops the copy. A Query that is not set fetches for an empty tray and
 * keeps the row of a loaded one. The cache never asks a database for anything: whoever calls it fills it. Copies
 * expire after the TTL, the least recently used go when it is full, and a power loss takes them all.
 */
export class CacheStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, cache: Machine, at: number, _hop: Hop, k: Kernel) {
		const s = t.statement;
		if (s?.access && s.access !== 'get') return k.path.reject(t, at, 'This cache reads by key.');
		const verb = s?.verb ?? (t.walk?.loaded || t.kind === 'edit' ? 'insert' : 'select');
		const key = (s?.table ?? '') + '/' + t.key;
		const items = k.cache(cache.id);
		const step = t.steps.at(-1)!;
		delete t.results;
		if (verb === 'delete') {
			items.delete(key);
			step.operation = 'Cache delete · key ' + t.key;
			return k.path.reply(t, at);
		}
		if (verb === 'select') {
			const item = lookup(items, key, at, cache.cachePolicy?.eviction === 'fifo', this.dropped(cache, at, k));
			k.lookup?.(t, !!item, cache.id, at);
			if (!item) {
				step.operation = 'Cache miss · key ' + t.key;
				return k.path.reply(t, at, true);
			}
			t.version = item.record.version;
			t.dataset = item.dataset;
			t.got = item.record.rows ?? 1;
			t.result = item.record.values;
			step.operation = 'Cache hit · key ' + t.key;
			return k.path.reply(t, at);
		}
		// A save keeps the row the tray carries: the one the customer sent, or the one a store answered with.
		const values = t.body ?? t.result;
		if (values === undefined && t.version === undefined)
			return k.path.reject(t, at, 'This Query saves a row, and the request carries none.');
		const version = t.version ?? 1, held = items.get(key);
		if (verb === 'apply' && held && at < held.expires && held.record.version >= version) {
			step.operation = 'Cache keeps its newer copy · key ' + t.key;
			return k.path.reply(t, at);
		}
		const policy = cache.cachePolicy ?? defaultCachePolicy;
		const record = { version, ...(values ? { values } : {}), ...(t.got && t.got > 1 ? { rows: t.got } : {}) };
		fill(items, key, { record, dataset: t.dataset ?? s?.table ?? '', expires: at + policy.ttl * 1000 }, at, policy.entries, this.dropped(cache, at, k));
		step.operation = 'Cache set · key ' + t.key;
		k.path.reply(t, at);
	}

	/** Its copies are gone. */
	powerLost(cache: Machine, _at: number, k: Kernel) {
		k.cache(cache.id).clear();
	}

	/** Reports each copy the cache discards to the triggers listening to it, or nothing when none is. */
	private dropped(cache: Machine, at: number, k: Kernel) {
		if (!k.graph.listeners(cache.id).length) return undefined;
		return (key: string, why: 'expired' | 'evicted') =>
			raiseEvent(k, cache, { source: cache.id, name: why, key: Number(key.slice(key.lastIndexOf('/') + 1)), depth: 0 }, at);
	}
}
