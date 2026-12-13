/** Cache hits and misses seen over a span of recent simulated seconds. */
export interface CacheReading {
	readonly hits: number;
	readonly misses: number;
}

/**
 * Rolling hit and miss counts for one cache, bucketed by simulated second.
 * Lifetime totals react too slowly to show what the cache is doing right now; this window forgets
 * lookups older than `span` seconds so the floor's hit-ratio bar tracks the current traffic.
 */
export class CacheWindow {
	private readonly seconds: Int32Array;
	private readonly hits: Uint32Array;
	private readonly misses: Uint32Array;

	constructor(readonly span = 3) {
		this.seconds = new Int32Array(span).fill(-1);
		this.hits = new Uint32Array(span);
		this.misses = new Uint32Array(span);
	}

	save() {
		return { span: this.span, seconds: [...this.seconds], hits: [...this.hits], misses: [...this.misses] };
	}

	static restore(saved: ReturnType<CacheWindow['save']>) {
		const window = new CacheWindow(saved.span);
		window.seconds.set(saved.seconds);
		window.hits.set(saved.hits);
		window.misses.set(saved.misses);
		return window;
	}

	record(second: number, hit: boolean) {
		const i = second % this.span;
		if (this.seconds[i] !== second) {
			this.seconds[i] = second;
			this.hits[i] = 0;
			this.misses[i] = 0;
		}
		if (hit) this.hits[i]++;
		else this.misses[i]++;
	}

	/** Lookups in the `span` seconds ending at `second`, inclusive. */
	read(second: number): CacheReading {
		let hits = 0, misses = 0;
		for (let i = 0; i < this.span; i++) {
			const at = this.seconds[i];
			if (at > second - this.span && at <= second) {
				hits += this.hits[i];
				misses += this.misses[i];
			}
		}
		return { hits, misses };
	}
}
