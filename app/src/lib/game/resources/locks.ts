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

/**
 * Named locks taken by reservation: whoever asks gets each lock in arrival order, decided the moment they ask, and
 * holds it for a fixed time. Only when each lock is next free is kept. This is `LockTable` for a model that settles
 * service on arrival rather than holding waiters, the way a processor's reserved lanes pair with a held queue.
 */
/** Simulated ms one counter increment holds its row lock: the UPDATE and its commit. */
export const rowLockMs = 15;
export class LockReservations {
	private readonly free = new Map<string, number>();

	/**
	 * Takes `lock` as soon as it is free after `ready` and holds it for `hold`, returning when it is let go. Whoever
	 * would get it only after `deadline` gives up instead and takes nothing.
	 */
	reserve(lock: string, ready: number, hold: number, deadline: number) {
		const acquired = Math.max(ready, this.free.get(lock) ?? 0);
		if (acquired > deadline) return;
		this.free.set(lock, acquired + hold);
		return acquired + hold;
	}

	/** When `lock` is next free, or 0 if nobody has taken it. */
	freeAt(lock: string) { return this.free.get(lock) ?? 0; }

	/** The locks still held at `at`, for a checkpoint. One that is free again needs no memory. */
	save(at: number): [string, number][] {
		const held: [string, number][] = [];
		for (const entry of this.free) if (entry[1] > at) held.push(entry);
		return held;
	}
	restore(held: readonly (readonly [string, number])[] = []) {
		this.free.clear();
		for (const [lock, free] of held) this.free.set(lock, free);
	}
}
