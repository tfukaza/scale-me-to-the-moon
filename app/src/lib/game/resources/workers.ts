/** Something a slot can draw work from, such as a `BrokerQueue`. */
export interface WorkSource<J> {
	take(at: number, accepts?: (job: J) => boolean): J | undefined;
}

/** One place where one piece of work runs at a time. */
export interface WorkerSlot<J, Q extends WorkSource<J>> {
	/** The machine the slot belongs to, and its place among that machine's slots. */
	readonly node: string;
	readonly index: number;
	/** The queues it draws from, in the order it tries them. */
	readonly sources: readonly Q[];
	job?: J;
	/** The queue the work under way came from. */
	owner?: Q;
	started: number;
	due: number;
	/** The work under way ends at `due` unfinished: its machine loses power then. */
	cut?: boolean;
}

/**
 * The slots of a floor's workers. A free slot asks its queues for work in order and keeps what it is given
 * until that work is due. A slot that is reserved for one queue, or lends itself to a second when the first is
 * empty, differs only in the queues it lists. Times are simulated ms.
 */
export class WorkerSlots<J, Q extends WorkSource<J>> {
	readonly slots: WorkerSlot<J, Q>[] = [];
	private workedMs = 0;
	private cursor = 0;

	/** Gives machine `node` `count` more slots, numbered on from the ones it has. */
	add(node: string, sources: readonly Q[], count = 1) {
		let index = 0;
		for (const slot of this.slots) if (slot.node === node) index++;
		for (let i = 0; i < count; i++) this.slots.push({ node, index: index++, sources, started: 0, due: 0 });
	}

	/**
	 * Takes away the last `count` slots at `at`. Work under way on one is handed to `back`, which decides what
	 * becomes of it; `slot.due - at` is how much of it was left.
	 */
	remove(count: number, at: number, back: (job: J, slot: WorkerSlot<J, Q>, owner: Q) => void) {
		for (let i = 0; i < count && this.slots.length; i++) {
			const slot = this.slots.pop()!;
			if (slot.job === undefined) continue;
			this.workedMs += Math.min(at, slot.due) - slot.started;
			back(slot.job, slot, slot.owner!);
		}
	}

	/** Takes away one slot, wherever it stands, at `at`. Work under way on it is handed to `back`. */
	release(slot: WorkerSlot<J, Q>, at: number, back: (job: J, slot: WorkerSlot<J, Q>, owner: Q) => void) {
		const slots = this.slots;
		let write = 0;
		for (let read = 0; read < slots.length; read++) if (slots[read] !== slot) slots[write++] = slots[read];
		if (write === slots.length) return;
		slots.length = write;
		if (slot.job === undefined) return;
		this.workedMs += Math.min(at, slot.due) - slot.started;
		back(slot.job, slot, slot.owner!);
	}

	/**
	 * Stops the work under way on each slot for which `lost` says so, at `at`: what it was writing to went away.
	 * The slot is free at once, and `lost` decides what becomes of the work.
	 */
	interrupt(at: number, lost: (job: J, slot: WorkerSlot<J, Q>, owner: Q) => boolean) {
		for (const slot of this.slots) {
			if (slot.job === undefined || !lost(slot.job, slot, slot.owner!)) continue;
			this.workedMs += Math.min(at, slot.due) - slot.started;
			slot.job = slot.owner = undefined;
		}
	}

	/** Frees every slot whose work is due by `at`, in slot order, and hands each piece of work to `done`. */
	finish(at: number, done: (job: J, slot: WorkerSlot<J, Q>, owner: Q) => void) {
		for (const slot of this.slots) {
			if (slot.job === undefined || slot.due > at) continue;
			const job = slot.job, owner = slot.owner!;
			this.workedMs += slot.due - slot.started;
			slot.job = slot.owner = undefined;
			done(job, slot, owner);
		}
	}

	/**
	 * Gives each free slot, in slot order, the next piece of work one of its queues hands it. `accepts` says
	 * whether a slot can do a piece of work, and `start` returns how long the work will take.
	 */
	dispatch(at: number, accepts: (slot: WorkerSlot<J, Q>, job: J) => boolean,
		start: (job: J, slot: WorkerSlot<J, Q>, owner: Q) => number,
		routing: 'first' | 'last' | 'round-robin' = 'first') {
		// Walk each eligible slot once. A wake with no delivery does not
		// advance round robin. Busy slots never block a ready peer.
		const size = this.slots.length;
		const offset = routing === 'round-robin' ? this.cursor : 0;
		for (let n = 0; n < size; n++) {
			const index = routing === 'last' ? size - n - 1 : (offset + n) % size;
			const slot = this.slots[index];
			if (slot.job !== undefined) continue;
			for (const source of slot.sources) {
				const job = source.take(at, job => accepts(slot, job));
				if (job === undefined) continue;
				slot.job = job;
				slot.owner = source;
				slot.started = at;
				slot.due = at + start(job, slot, source);
				if (routing === 'round-robin') this.cursor = (index + 1) % size;
				break;
			}
		}
	}

	/**
	 * Starts `job` on the first free slot of `among`, trying them in turn from position `from`: the way a queue
	 * that chooses the consumer spreads its deliveries. Returns the slot, or nothing when all are busy.
	 */
	place(among: readonly WorkerSlot<J, Q>[], from: number, job: J, owner: Q, at: number, duration: number) {
		for (let offset = 0; offset < among.length; offset++) {
			const slot = among[(from + offset) % among.length];
			if (slot.job !== undefined) continue;
			slot.job = job;
			slot.owner = owner;
			slot.started = at;
			slot.due = at + duration;
			return slot;
		}
	}

	/** How long the slots have worked in all by `at`, counting the work under way. */
	workedBy(at: number) {
		let worked = this.workedMs;
		for (const slot of this.slots) if (slot.job !== undefined) worked += Math.min(at, slot.due) - slot.started;
		return worked;
	}
}
