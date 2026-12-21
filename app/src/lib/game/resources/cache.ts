/** TTL starts when the fill commits. Map order is the eviction order. */
interface Cached { expires: number; available?: number }

export function live(expires: number, at: number) { return at < expires; }

export function lookup<K, V extends Cached>(items: Map<K,V>, key: K, at: number, fifo = false) {
	const entry = items.get(key);
	if (!entry || (entry.available ?? 0) > at) return;
	if (!live(entry.expires, at)) {
		items.delete(key);
		return;
	}
	if (!fifo) { items.delete(key); items.set(key, entry); }
	return entry;
}

export function fill<K, V extends Cached>(items: Map<K,V>, key: K, value: V, at: number, capacity: number) {
	for (const [k, entry] of items) if (!live(entry.expires, at)) items.delete(k);
	items.delete(key);
	items.set(key, value);
	while (items.size > capacity && items.size) items.delete(items.keys().next().value!);
}
