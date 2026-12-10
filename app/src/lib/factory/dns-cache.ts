interface CachedAddress {
	address: string | undefined;
	expires: number;
}

/** Each client cohort holds its address independently of the serving path. */
export class DnsCache {
	private readonly entries: CachedAddress[];
	private nextCohort = 0;

	constructor(count: number, initialAddress?: string, spread = 0) {
		this.entries = Array.from({ length: count }, (_, i) => ({
			address: initialAddress,
			expires: Math.floor((spread * i) / count),
		}));
	}

	lookup(now: number, ttl: number, resolve: () => string | undefined, expiryTolerance = 0) {
		const entry = this.entries[this.nextCohort];
		this.nextCohort = (this.nextCohort + 1) % this.entries.length;
		if (now < entry.expires - expiryTolerance) return entry.address;
		const address = resolve();
		if (address !== undefined) {
			entry.address = address;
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
