/** FIFO reservations in simulated milliseconds. Idle lanes are available immediately. */
export class Reservations<K> {
	private readonly ends = new Map<K, number>();
	free(key: K) { return this.ends.get(key) ?? 0; }
	reserve(key: K, arrival: number, work: number) {
		const start = Math.max(arrival, this.free(key));
		this.ends.set(key, start + work);
		return start;
	}
}
