/**
 * Wakes a model once at each moment it has asked for, however many of its own things fall due then. A model
 * whose work is held in queues runs one round per such moment, in an order of its own, instead of one event
 * per thing.
 */
export class Wakes {
	private readonly asked = new Set<number>();

	constructor(private readonly schedule: (at: number) => void) {}

	/** Asks for a round at `time`. Asking twice for one moment gives one round. */
	at(time: number) {
		if (!Number.isFinite(time) || this.asked.has(time)) return;
		this.asked.add(time);
		this.schedule(time);
	}

	/** The round of `time` has begun: something that falls due at this same moment gets a round of its own. */
	begin(time: number) {
		this.asked.delete(time);
	}
}
