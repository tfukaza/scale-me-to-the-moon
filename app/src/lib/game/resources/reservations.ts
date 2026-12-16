/** FIFO reservations in simulated milliseconds. Idle lanes are available immediately. */
export class Reservations<K> {
	private readonly ends = new Map<K, number>();
	free(key: K) { return this.ends.get(key) ?? 0; }
	reserve(key: K, arrival: number, work: number) {
		const start = Math.max(arrival, this.free(key));
		const end = start + work;
		if (!Number.isFinite(end) || end <= start)
			throw new RangeError('A service reservation needs positive, finite work.');
		this.ends.set(key, end);
		return start;
	}
}
