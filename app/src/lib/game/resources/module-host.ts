import { Reservations } from './reservations';

interface Window {
	readonly start: number;
	readonly end: number;
}

/** One reserved lane per installed module. Arrivals are submitted in clock
 * order. An offline interval discards queued work and ends active service. */
export class ModuleHost<T> {
	private readonly lanes = new Reservations<number>();
	readonly size: number;
	constructor(
		private readonly sockets: readonly (T | undefined)[],
		private readonly outages: readonly Window[],
		private readonly floors: 1 | 2 = 1,
	) {
		this.size = floors * sockets.reduce((n, op) => n + Number(op !== undefined), 0);
	}
	down(at: number) {
		return this.outages.some(({ start, end }) => start <= at && at < end);
	}
	/** A local wire terminates on one specific CPU. Only unconstrained
	 * arrivals can spill across equivalent workers on the platform. */
	reserve(needed: T, arrival: number, duration: number, target?: number) {
		if (!this.size || this.down(arrival)) return 'offline' as const;
		let cpu = -1,
			free = Infinity;
		// The roof occupies the first row of lanes, including its empty
		// sockets. An idle roof takes external calls before a lower copy.
		const width = this.sockets.length;
		for (let index = 0; index < width * this.floors; index++) {
			if (index === width && free <= arrival) break;
			if (target !== undefined && index !== target) continue;
			if (this.sockets[index % width] !== needed) continue;
			const available = this.lanes.free(index);
			if (available < free) {
				cpu = index;
				free = available;
			}
		}
		if (cpu < 0) return 'unsupported' as const;
		// A worker cannot start queued work after it has gone offline.
		// Jobs ending exactly at failure lose their completion too.
		let cutoff = Infinity;
		for (const { start } of this.outages) if (start > arrival) cutoff = Math.min(cutoff, start);
		const start = Math.max(arrival, free);
		const requested = start + duration;
		const finish = Math.min(requested, cutoff);
		// A queued request cancelled before service owns no CPU interval.
		if (start < cutoff) this.lanes.reserve(cpu, arrival, finish - start);
		return { cpu, start, finish, interrupted: cutoff <= requested };
	}
}
