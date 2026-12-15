/** Hourly cohorts measured in host-equivalents. A ready host supplies two pods. */
export interface ServiceDemand {
	output: 'records' | 'files';
	workerShare: number;
	deadline: number;
	cacheable: number;
	pause?: { first: number; last: number; hours: number };
}
export interface ServiceCapacity {
	api: boolean;
	workerFraction: number;
	buffer: number;
	publish: boolean;
	offload: number;
	throughput: number;
	daily: number;
}
export class ServiceFlow {
	private readonly pending: { hour: number; amount: number }[] = [];
	private peak = 0;
	private depth = 0;
	private submitted = 0;
	private finished = 0;
	private published = 0;
	/** Portions of an hourly cohort may be published in different hours. */
	onPublish?: (arrival: number, hour: number, amount: number) => void;
	private oldest = 0;
	private rejected = 0;
	private expired = 0;
	constructor(
		private readonly demand: ServiceDemand,
		private readonly line: ServiceCapacity,
	) {}
	get daily() {
		return this.line.daily;
	}
	step(hour: number, offered: number, ready: number) {
		const fraction = this.demand.workerShare;
		const accepted = this.line.api
			? Math.min(
					offered,
					(ready * this.line.throughput * (1 - this.line.workerFraction)) /
						((1 - fraction) * (1 - this.line.offload)),
				)
			: 0;
		let budget = (ready * this.line.throughput * this.line.workerFraction) / fraction;
		const pause = this.demand.pause,
			day = Math.floor(hour / 24) + 1;
		if (pause && day >= pause.first && day <= pause.last && hour % 24 < pause.hours) budget = 0;
		while (this.pending.length) {
			const first = this.pending[0],
				age = hour - first.hour;
			this.oldest = Math.max(this.oldest, age);
			if (age > this.demand.deadline) {
				this.expired += first.amount;
				this.depth -= first.amount;
				this.pending.shift();
			} else break;
		}
		this.submitted += offered;
		const incoming = this.line.buffer
			? Math.min(accepted, Math.max(0, budget + this.line.buffer - this.depth))
			: Math.min(accepted, budget);
		this.rejected += offered - incoming;
		if (incoming > 0) {
			this.pending.push({ hour, amount: incoming });
			this.depth += incoming;
		}
		while (this.pending.length && budget > 0) {
			const first = this.pending[0];
			const done = Math.min(first.amount, budget);
			this.finished += done;
			if (this.line.publish) {
				this.published += done;
				this.onPublish?.(first.hour, hour, done);
			}
			first.amount -= done;
			budget -= done;
			this.depth -= done;
			if (first.amount < 1e-8) this.pending.shift();
		}
		if (this.depth < 1e-8) this.depth = 0;
		this.peak = Math.max(this.peak, this.depth);
		return accepted;
	}
	report() {
		return {
			delivered: this.submitted ? (100 * this.published) / this.submitted : 0,
			processed: this.finished,
			peak: this.peak,
			oldest: this.oldest,
			rejected: this.rejected,
			expired: this.expired,
			pending: this.depth,
			published: this.published,
		};
	}
}
