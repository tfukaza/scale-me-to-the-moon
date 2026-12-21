/**
 * Named locks taken by reservation: whoever asks gets each lock in arrival order, decided the moment they ask, and
 * holds it for a fixed time. Only when each lock is next free is kept.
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
