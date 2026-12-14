/** TTL starts when the fill reaches this cache. Map order is the eviction order. */
export interface Cached { expires: number; available?: number }
interface Meter { expired: number; evicted: number }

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

export function fill<K, V extends Cached>(items: Map<K,V>, key: K, value: V, at: number, capacity: number, meter?: Meter) {
	for (const [k, entry] of items) {
		if (live(entry.expires, at)) continue;
		items.delete(k);
		if (meter) meter.expired++;
	}
	items.delete(key);
	items.set(key, value);
	while (items.size > capacity && items.size) {
		items.delete(items.keys().next().value!);
		if (meter) meter.evicted++;
	}
}
