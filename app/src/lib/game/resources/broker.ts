import { canDispatch, fifo, WorkDispatcher, type DispatchPolicy } from '../work-queue';

/** One piece of work as its queue sees it. Times are simulated ms. */
export interface Delivery {
	readonly id: number;
	/** Its class, which a priority discipline prefers or holds back. */
	readonly kind: string;
	/** Work that shares a key is handed out one piece at a time, in order, when the queue orders by key. */
	readonly key: string | number;
	/** A queued record can differ from the key used to serialize deliveries. */
	readonly stockKey?: number;
	readonly version?: number;
	/** The earliest moment the queue may hand it out. */
	eligible: number;
	/** How many times a worker has taken it. */
	attempts: number;
	/** `done` once a worker has confirmed it, `lost` and `dead` when the queue gave up on it. */
	state: 'waiting' | 'working' | 'done' | 'lost' | 'dead';
}

export interface BrokerRules {
	/** How many deliveries may wait at once. */
	readonly capacity: number;
	readonly policy: DispatchPolicy;
	/** When the queue lets go of a delivery: as a worker takes it, or once the worker confirms the work. */
	readonly ack: 'handoff' | 'commit';
	/** How many times one delivery is handed out before it is set aside as a dead letter. */
	readonly deliveries: number;
}

/**
 * A queue that holds work until a worker is free to take it: the held way to be served, where the choice of
 * what runs next is made when a slot opens, not when the work arrives. Every queue of jobs in the game is one of
 * these. Its rules are profile data: how much may wait, in what order it is handed out, when the queue lets go
 * of a delivery and how often it retries one.
 */
export class BrokerQueue<J extends Delivery> {
	/** The deliveries the queue holds, waiting or with a worker, in arrival order. One that ends leaves the list. */
	readonly jobs: J[] = [];
	private readonly dispatcher = new WorkDispatcher();
	private readonly inFlight = new Set<string | number>();

	/** The rules may be replaced while the queue runs: the next handout follows the new ones. */
	constructor(public rules: BrokerRules) {}

	get nextTurn() { return this.dispatcher.nextTurn; }
	get lastTurn() { return this.dispatcher.lastTurn; }

	/** How many deliveries wait, counting those waiting out a retry delay. */
	get depth() {
		let depth = 0;
		for (const job of this.jobs) if (job.state === 'waiting') depth++;
		return depth;
	}

	/** Arrival-order view. Sampling never advances the dispatch policy. */
	readLine(at: number, into: QueueLine) {
		into.policy = this.rules.policy;
		into.sample(at, this.rules.capacity, this.jobs);
	}

	/** Accepts `job` if a place is free. */
	admit(job: J) {
		if (this.depth >= this.rules.capacity) return false;
		job.state = 'waiting';
		this.jobs.push(job);
		return true;
	}

	/** Hands out the next delivery that is due and that `accepts` allows, by the queue's discipline and ordering. */
	take(at: number, accepts?: (job: J) => boolean): J | undefined {
		const { policy } = this.rules;
		this.inFlight.clear();
		for (const job of this.jobs) if (job.state === 'working') this.inFlight.add(job.key);
		const job = this.dispatcher.take(this.jobs, policy,
			job => job.state === 'waiting' && job.eligible <= at && (!accepts || accepts(job)) &&
				canDispatch(policy.ordering, job.key, this.inFlight),
			job => job.kind,
			// Work that has not finished holds its key's place in line, running or not.
			job => job.state === 'waiting' || job.state === 'working' ? job.key : undefined);
		if (!job) return;
		job.attempts++;
		job.state = 'working';
		return job;
	}

	/**
	 * The queue pushes each due delivery, oldest first, to a consumer: `find` names one that is free for it, or
	 * none, and `deliver` is told once the delivery is on its way. Used where the queue chooses the consumer.
	 */
	push<C>(at: number, find: (job: J) => C | undefined, deliver: (job: J, consumer: C) => void) {
		for (const job of this.jobs) {
			if (job.state !== 'waiting' || job.eligible > at) continue;
			const consumer = find(job);
			if (consumer === undefined) continue;
			job.attempts++;
			job.state = 'working';
			deliver(job, consumer);
		}
	}

	/** The worker confirmed the delivery, whatever became of the work. */
	settle(job: J) {
		job.state = 'done';
		this.forget(job);
	}

	/** Withdraws a delivery nobody is waiting for any more, such as a request whose caller has given up. */
	drop(job: J) {
		job.state = 'lost';
		this.forget(job);
	}

	/**
	 * The attempt ended without a confirmation. A queue that let go at handoff has lost the delivery; one that
	 * waits for confirmation hands it out again from `retryAt`, until it is out of attempts.
	 */
	fail(job: J, retryAt: number): 'retry' | 'lost' | 'dead' {
		if (this.rules.ack === 'handoff' || job.attempts >= this.rules.deliveries) {
			job.state = this.rules.ack === 'handoff' ? 'lost' : 'dead';
			this.forget(job);
			return job.state;
		}
		job.state = 'waiting';
		job.eligible = retryAt;
		return 'retry';
	}

	/** Drops a delivery that has ended, keeping the order of the rest, so the list never outgrows what is in the queue. */
	private forget(job: J) {
		const jobs = this.jobs;
		let write = 0;
		for (let read = 0; read < jobs.length; read++) if (jobs[read] !== job) jobs[write++] = jobs[read];
		jobs.length = write;
	}
}

function queueSample() {
	return Array.from({ length: 8 }, () => ({
		id: -1, stockKey: 0, version: 1, kind: '', delayed: false, from: -1, movedAt: -Infinity, order: 0,
	}));
}

/** Bounded view of the waiting line and the most recent batch of handoffs.
 * Keep the exact origin of each visible job, including non-FIFO departures.
 * Jobs taken immediately never occupy a visible place. */
export class QueueLine {
	/** Installed approach to this queue. Admission itself takes no simulated transit time. */
	intake?: { readonly from: string; readonly cable: string };
	/** Multiple queues share one sorter head, with a gate for each slot. */
	sharedHead = false;
	/** One line can also release a whole batch to parallel consumers. */
	parallelPickup = false;
	policy: Readonly<DispatchPolicy> = fifo;
	lastAdmission = -Infinity;
	lastDispatch = -Infinity;
	admissions = 0;
	departureCount = 0;
	depth = 0;
	capacity = Infinity;
	private current = queueSample();
	private spare = queueSample();
	private readonly positions = new Map<number, number>();
	readonly departures = queueSample();

	get places() { return this.current; }

	recordAdmission(at: number) {
		if (at !== this.lastAdmission) this.admissions = 0;
		this.lastAdmission = at;
		this.admissions++;
	}

	recordDispatch(id: number, at: number) {
		if (at !== this.lastDispatch) this.departureCount = 0;
		this.lastDispatch = at;
		const from = this.positions.get(id);
		if (from === undefined || this.departureCount === this.departures.length) return;
		const departure = this.departures[this.departureCount];
		Object.assign(departure, this.current[from]);
		departure.from = from;
		departure.movedAt = at;
		departure.order = this.departureCount++;
	}

	sample(at: number, capacity: number, jobs: readonly Delivery[]) {
		this.capacity = capacity;
		this.depth = 0;
		let order = 0;
		for (const job of jobs) {
			if (job.state !== 'waiting') continue;
			const i = this.depth++;
			const next = this.spare[i];
			if (!next) continue;
			const from = this.positions.get(job.id) ?? -1;
			next.id = job.id;
			next.stockKey = job.stockKey ?? (typeof job.key === 'number' ? job.key : job.id);
			next.version = job.version ?? 1;
			next.kind = job.kind;
			next.delayed = job.eligible > at;
			if (from === i) {
				// An unrelated event must not restart an in-progress movement.
				const old = this.current[i];
				next.from = old.from;
				next.movedAt = old.movedAt;
				next.order = old.order;
			} else {
				next.from = from;
				next.movedAt = at;
				next.order = from < 0 ? order++ : 0;
			}
		}
		const old = this.current;
		this.current = this.spare;
		this.spare = old;
		this.positions.clear();
		for (let i = 0; i < Math.min(this.depth, this.current.length); i++)
			this.positions.set(this.current[i].id, i);
	}
}
