/** What a database did over recent simulated seconds: the evidence for "too many connections or too little CPU?". */
export interface DatabaseActivity {
	/** Queries that reached the database, per second. */
	readonly asked: number;
	/** Queries it finished, per second. */
	readonly answered: number;
	/** Share of its cores' time spent running queries, 0–100. */
	readonly coresBusy: number;
	/** Average query speed as a share of full speed, 0–100. Below 100 means busy connections are getting in each other's way. */
	readonly speed: number;
}

/**
 * Rolling per-second database activity, bucketed by simulated second like `CacheWindow`. Bounded to `span`
 * buckets, so it never grows with the run.
 */
export class DatabaseWindow {
	private readonly seconds: Int32Array;
	private readonly asked: Uint32Array;
	private readonly answered: Uint32Array;
	private readonly coreMs: Float64Array;
	private readonly speedSum: Float64Array;

	/** Queries are recorded at the second they start, up to the queue deadline ahead, so keep room past the read span. */
	constructor(readonly span = 6) {
		this.seconds = new Int32Array(span).fill(-1);
		this.asked = new Uint32Array(span);
		this.answered = new Uint32Array(span);
		this.coreMs = new Float64Array(span);
		this.speedSum = new Float64Array(span);
	}

	save() {
		return { span: this.span, seconds: [...this.seconds], asked: [...this.asked], answered: [...this.answered],
			coreMs: [...this.coreMs], speedSum: [...this.speedSum] };
	}

	static restore(saved: ReturnType<DatabaseWindow['save']>) {
		const window = new DatabaseWindow(saved.span);
		window.seconds.set(saved.seconds);
		window.asked.set(saved.asked);
		window.answered.set(saved.answered);
		window.coreMs.set(saved.coreMs);
		window.speedSum.set(saved.speedSum);
		return window;
	}

	private bucket(second: number) {
		const i = second % this.span;
		if (this.seconds[i] !== second) {
			this.seconds[i] = second;
			this.asked[i] = this.answered[i] = 0;
			this.coreMs[i] = this.speedSum[i] = 0;
		}
		return i;
	}

	/** A query reached the database at `second`. */
	ask(second: number) {
		this.asked[this.bucket(second)]++;
	}

	/** A query started at `second`, ran `coreMs` on one core at `efficiency` (0–1) of full speed. */
	serve(second: number, coreMs: number, efficiency: number) {
		const i = this.bucket(second);
		this.answered[i]++;
		this.coreMs[i] += coreMs;
		this.speedSum[i] += efficiency;
	}

	/** Activity per second over the `span` seconds ending at `second`, for a database with `cores` cores. */
	read(second: number, cores: number, span = 3): DatabaseActivity {
		let asked = 0, answered = 0, coreMs = 0, speed = 0, seen = 0;
		for (let i = 0; i < this.span; i++) {
			const at = this.seconds[i];
			if (at <= second - span || at > second) continue;
			seen++;
			asked += this.asked[i];
			answered += this.answered[i];
			coreMs += this.coreMs[i];
			speed += this.speedSum[i];
		}
		const seconds = Math.max(1, Math.min(span, seen || 1));
		return {
			asked: Math.round(asked / seconds),
			answered: Math.round(answered / seconds),
			coresBusy: Math.min(100, Math.round(coreMs / (Math.max(1, cores) * 1000 * seconds) * 100)),
			speed: answered ? Math.round(speed / answered * 100) : 100,
		};
	}
}
