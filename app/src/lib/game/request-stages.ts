/**
 * Two stages every request passes on its way into a service, shared so any model can use them:
 * - a link that sends one packet at a time at its bandwidth, behind a send buffer of fixed size;
 * - a server with a fixed number of threads and an admission limit (running + waiting).
 * Both decide a packet's fate when it arrives. Arrivals must come in time order.
 */

export interface StageTiming {
	readonly start: number;
	readonly end: number;
}

/** When each admitted item came and when it leaves. Counting never forgets, so a model may look back in time. */
class Occupants {
	private readonly arrivals: number[] = [];
	private readonly ends: number[] = [];
	count(at: number) {
		let n = 0;
		for (let i = 0; i < this.ends.length; i++) if (this.arrivals[i] <= at && this.ends[i] > at) n++;
		return n;
	}
	add(arrive: number, end: number) {
		this.arrivals.push(arrive);
		this.ends.push(end);
	}
	/** Drops items gone by `before`, for long runs that will not look back past it. */
	forget(before: number) {
		let write = 0;
		for (let i = 0; i < this.ends.length; i++)
			if (this.ends[i] > before) {
				this.arrivals[write] = this.arrivals[i];
				this.ends[write++] = this.ends[i];
			}
		this.arrivals.length = this.ends.length = write;
	}
}

/**
 * A packet occupies the send buffer from arrival until its last byte is on the wire. A full buffer refuses it.
 */
export class LinkTransmitter {
	private readonly held = new Occupants();
	private free = 0;
	constructor(readonly bytesPerSecond: number, readonly bufferSlots: number) {
		if (!(bytesPerSecond > 0) || !(bufferSlots >= 1)) throw new RangeError('Link needs bandwidth and a buffer');
	}
	/** Time on the wire for a packet of `bytes`, in ms. */
	transmitMs(bytes: number) { return bytes * 1000 / this.bytesPerSecond; }
	/** Packets in the buffer at `at`, including the one being transmitted. */
	occupancy(at: number) { return this.held.count(at); }
	forget(before: number) { this.held.forget(before); }
	/** Queues a packet arriving at `at`. Returns when it starts and finishes transmitting, or undefined if refused. */
	offer(at: number, bytes: number): StageTiming | undefined {
		if (this.held.count(at) >= this.bufferSlots) return undefined;
		const start = Math.max(at, this.free);
		const end = start + this.transmitMs(bytes);
		this.free = end;
		this.held.add(at, end);
		return { start, end };
	}
}

/**
 * Each thread serves one request at a time, first come first served. A request counts against the admission
 * limit while it waits and while it runs; past the limit an arrival is refused.
 */
export class ThreadPool {
	private readonly admitted = new Occupants();
	private readonly threads: number[];
	constructor(threads: number, readonly admissionLimit: number) {
		if (!(threads >= 1) || !(admissionLimit >= 1)) throw new RangeError('Server needs threads and admission slots');
		this.threads = Array.from({ length: threads }, () => 0);
	}
	/** Requests admitted and not finished at `at`. */
	inSystem(at: number) { return this.admitted.count(at); }
	forget(before: number) { this.admitted.forget(before); }
	/** Admits a request arriving at `at` that needs `serviceMs` of one thread. Undefined if refused. */
	admit(at: number, serviceMs: number): StageTiming | undefined {
		if (this.admitted.count(at) >= this.admissionLimit) return undefined;
		let thread = 0;
		for (let i = 1; i < this.threads.length; i++) if (this.threads[i] < this.threads[thread]) thread = i;
		const start = Math.max(at, this.threads[thread]);
		const end = start + serviceMs;
		this.threads[thread] = end;
		this.admitted.add(at, end);
		return { start, end };
	}
}
