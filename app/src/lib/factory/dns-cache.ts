interface CachedAddress {
	readonly cohort: number;
	address: string | undefined;
	issued: number;
	expires: number;
}

/** Each client cohort holds its address independently of the serving path. */
export class DnsCache {
	private readonly entries: CachedAddress[];
	private nextCohort = 0;

	constructor(count: number, initialAddress?: string, spread = 0) {
		this.entries = Array.from({ length: count }, (_, i) => ({
			cohort: i,
			address: initialAddress,
			issued: 0,
			expires: Math.floor((spread * i) / count),
		}));
	}

	/** The slot just visited. Read immediately, before another lookup can reuse it. */
	get lastEntry(): Readonly<CachedAddress> {
		return this.entries[(this.nextCohort || this.entries.length) - 1];
	}

	// A scheduled visit and issued + TTL can round to adjacent doubles.
	// Allow only that rounding gap by default, never a whole service interval.
	lookup(now: number, ttl: number, resolve: () => string | undefined, expiryTolerance = Math.abs(now) * Number.EPSILON) {
		const entry = this.entries[this.nextCohort];
		this.nextCohort = (this.nextCohort + 1) % this.entries.length;
		if (entry.expires - now > expiryTolerance) return entry.address;
		const address = resolve();
		if (address !== undefined) {
			entry.address = address;
			entry.issued = now;
			entry.expires = now + ttl;
		}
		return address;
	}

	checkpoint() {
		return { nextCohort: this.nextCohort, entries: this.entries.map(entry => ({ ...entry })) };
	}

	restore(state: ReturnType<DnsCache['checkpoint']>) {
		this.nextCohort = state.nextCohort;
		for (let i = 0; i < this.entries.length; i++) Object.assign(this.entries[i], state.entries[i]);
	}
}
