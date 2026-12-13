/**
 * Named locks, each with a line of waiters. Whoever holds a lock works alone under that name; the next in line
 * holds it the moment it is let go. A queue per key and a single global queue are both this, with one lock per
 * key or one lock for everything.
 */
export class LockTable<T> {
	private readonly lines = new Map<string, T[]>();

	/** Takes `lock` for `who` when it is free. Otherwise `who` joins its line and this returns false. */
	acquire(lock: string, who: T) {
		const line = this.lines.get(lock);
		if (line) {
			line.push(who);
			return false;
		}
		this.lines.set(lock, []);
		return true;
	}

	/** The holder lets go. Returns the next in line, who now holds the lock, or nothing when nobody waited. */
	release(lock: string): T | undefined {
		const line = this.lines.get(lock);
		if (!line) return;
		if (line.length) return line.shift();
		this.lines.delete(lock);
	}

	held(lock: string) { return this.lines.has(lock); }
	/** How many wait behind the holder of `lock`. */
	waiting(lock: string) { return this.lines.get(lock)?.length ?? 0; }
}
