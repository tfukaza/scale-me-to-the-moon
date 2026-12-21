/** TTL starts when the fill commits. Map order is the eviction order. */
interface Cached { expires: number; available?: number }

export function live(expires: number, at: number) { return at < expires; }

/** Told of each copy a cache discards: `expired` when it went stale, `evicted` to make room. */
export type Dropped<K> = (key: K, why: 'expired' | 'evicted') => void;

export function lookup<K, V extends Cached>(items: Map<K,V>, key: K, at: number, fifo = false, dropped?: Dropped<K>) {
	const entry = items.get(key);
	if (!entry || (entry.available ?? 0) > at) return;
	if (!live(entry.expires, at)) {
		items.delete(key);
		dropped?.(key, 'expired');
		return;
	}
	if (!fifo) { items.delete(key); items.set(key, entry); }
	return entry;
}

export function fill<K, V extends Cached>(items: Map<K,V>, key: K, value: V, at: number, capacity: number, dropped?: Dropped<K>) {
	for (const [k, entry] of items) if (!live(entry.expires, at)) { items.delete(k); dropped?.(k, 'expired'); }
	items.delete(key);
	items.set(key, value);
	while (items.size > capacity && items.size) {
		const oldest = items.keys().next().value!;
		items.delete(oldest);
		dropped?.(oldest, 'evicted');
	}
}
