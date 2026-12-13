interface Service {
	durationMs: number;
	complete(at: number): void;
}

/** One non-preemptive processor. The caller schedules completion on its world clock. */
export class ServiceQueue<Job> {
	private readonly waiting: Job[] = [];
	private head = 0;
	private active?: Service;

	constructor(
		private readonly begin: (job: Job, at: number) => Service,
		private readonly scheduleCompletion: (at: number) => void,
	) {}

	get depth() { return this.waiting.length - this.head + Number(this.active !== undefined); }

	enqueue(job: Job, at: number) {
		this.waiting.push(job);
		if (!this.active) this.startNext(at);
	}

	complete(at: number) {
		if (!this.active) throw new Error('No running job to complete');
		// Keep the processor busy while the completion adds follow-up jobs.
		this.active.complete(at);
		this.active = undefined;
		if (this.head < this.waiting.length) this.startNext(at);
	}

	private startNext(at: number) {
		const job = this.waiting[this.head++];
		if (this.head === this.waiting.length) this.waiting.length = this.head = 0;
		else if (this.head >= 64 && this.head * 2 >= this.waiting.length) {
			this.waiting.splice(0, this.head);
			this.head = 0;
		}
		const service = this.begin(job, at);
		if (!Number.isFinite(service.durationMs) || service.durationMs <= 0)
			throw new RangeError('Service duration must be positive and finite');
		this.active = service;
		this.scheduleCompletion(at + service.durationMs);
	}
}
