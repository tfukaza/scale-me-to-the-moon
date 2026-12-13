/** When a group of copies grows and shrinks on its own. Profile data. */
export interface ScaleRule {
	/** A control period is busy when the load reaches this share of what the group's copies can serve. */
	readonly busyShare: number;
	/** How many busy periods in a row call for one more copy. */
	readonly busyPeriods: number;
	/** A period is quiet when one copy fewer would still run below this share of its capacity. */
	readonly quietShare: number;
	/** How many quiet periods in a row let one copy go. */
	readonly quietPeriods: number;
}

/** Two busy periods add a copy; five quiet ones remove one. */
export const steadyScaling: ScaleRule = { busyShare: 0.85, busyPeriods: 2, quietShare: 0.65, quietPeriods: 5 };

/** Counts a group's busy and quiet control periods in a row, against its rule. */
export class ScaleSignal {
	private busy = 0;
	private quiet = 0;

	constructor(readonly rule: ScaleRule = steadyScaling) {}

	/**
	 * One control period has passed with `load` on `count` copies that serve `capacity` each. `mayShrink` is
	 * false when the group may not lose a copy whatever the load.
	 */
	observe(load: number, count: number, capacity: number, mayShrink = true) {
		this.busy = load > 0 && load >= count * capacity * this.rule.busyShare ? this.busy + 1 : 0;
		this.quiet = mayShrink && load < (count - 1) * capacity * this.rule.quietShare ? this.quiet + 1 : 0;
	}

	/** Whether the load has called for one more copy for long enough. */
	get grow() { return this.busy >= this.rule.busyPeriods; }
	/** Whether the load has been low enough for long enough to let a copy go. */
	get shrink() { return this.quiet >= this.rule.quietPeriods; }
	/** The group acted on `grow`: the count of busy periods starts again. */
	grew() { this.busy = 0; }
	/** The group acted on `shrink`: the count of quiet periods starts again. */
	shrank() { this.quiet = 0; }
	reset() { this.busy = this.quiet = 0; }
}

export type CopyPhase = 'starting' | 'ready' | 'draining';

/** One copy of a machine in a group. Times are simulated ms. */
export interface Copy<S> {
	readonly id: number;
	/** Its place on the floor: the lowest free one when it started. */
	readonly slot: number;
	phase: CopyPhase;
	/** When a starting copy becomes ready, or when a draining one may leave. */
	until: number;
	/** When the work it has accepted ends. A draining copy stays until then. */
	busyUntil: number;
	/** The release it runs. */
	readonly revision: number;
	/** False for a copy of a release that never becomes ready. */
	readonly passesReadiness: boolean;
	/** What the level keeps for each copy, such as its queue and its counters. */
	readonly state: S;
}

/** How many copies a group may hold. A level may change these while the group runs. */
export interface GroupLimits {
	minimum: number;
	maximum: number;
	/** Whether the group changes its own size with the load. */
	auto: boolean;
}

/** What the deployment controller did in one control period. */
export type ControlStep =
	/** Started a copy of the release in service to reach the desired count. */
	| 'start'
	/** Began draining a copy the group no longer needs. */
	| 'drain'
	/** Every ready copy runs the new release: the rollout is complete. */
	| 'rolled'
	/** The new release's copy did not become ready: the previous release stays in service. */
	| 'unready'
	/** Started one extra copy on the new release. */
	| 'surge';

/**
 * A group of copies of one machine behind one address: the controller that starts, readies, drains and replaces
 * them. A copy takes `startupMs` to become ready and, once told to drain, takes no new work and leaves when its
 * grace period and its accepted work are both over. Every autoscaled tier in the game is one of these; how fast
 * it boots, how many it may hold and when it resizes are profile data.
 *
 * Two controllers are offered. `autoscale` adds and removes copies by load alone. `control` keeps a desired
 * count, moves it with the load when the group is automatic, and rolls a new release in one extra copy at a
 * time, keeping the old release when the new one does not become ready.
 */
export class CopyGroup<S> {
	readonly copies: Copy<S>[] = [];
	private readonly signal: ScaleSignal;
	private cursor = 0;
	private nextId = 0;
	private readonly slots = new Set<number>();
	/** How many copies `control` works toward. */
	desired: number;
	/** The release the group has been asked to run. */
	revision = 1;
	private healthyRevision = 1;
	private rolloutHealthy = true;

	constructor(
		readonly policy: GroupLimits,
		readonly startupMs: number,
		private readonly newState: () => S,
		prewarmed = true,
		rule: ScaleRule = steadyScaling,
		private readonly drainMs = 1000,
	) {
		this.signal = new ScaleSignal(rule);
		this.desired = policy.minimum;
		for (let i = 0; i < policy.minimum; i++) this.add(0, prewarmed);
	}

	/** Starts a copy at `now` if the group has room. `surge` allows one copy over the maximum during a rollout. */
	add(now: number, warm = false, revision = this.healthyRevision, passesReadiness = true, surge = false) {
		if (this.copies.length >= this.policy.maximum + Number(surge)) return false;
		let slot = 0;
		while (this.slots.has(slot)) slot++;
		this.slots.add(slot);
		this.copies.push({
			id: ++this.nextId, slot, phase: warm ? 'ready' : 'starting', until: now + this.startupMs, busyUntil: 0,
			revision, passesReadiness, state: this.newState(),
		});
		return true;
	}

	/**
	 * A ready copy stops at once, the one with `id` if given. The group starts a replacement when it is left
	 * under its minimum. Returns the copy that stopped, whose accepted work is lost.
	 */
	crash(now: number, id?: number) {
		const index = this.copies.findIndex(copy => copy.phase === 'ready' && (id === undefined || copy.id === id));
		if (index < 0) return;
		const copy = this.copies[index];
		this.copies.splice(index, 1);
		this.slots.delete(copy.slot);
		if (this.copies.length < this.policy.minimum) this.add(now);
		return copy;
	}

	/** Moves each copy through its life at `now`: a started one becomes ready, a drained one leaves. */
	advance(now: number) {
		for (let i = this.copies.length - 1; i >= 0; i--) {
			const copy = this.copies[i];
			if (copy.phase === 'draining' && now >= copy.until && now >= copy.busyUntil) {
				this.slots.delete(copy.slot);
				this.copies.splice(i, 1);
			} else if (copy.phase === 'starting' && copy.passesReadiness && now >= copy.until) copy.phase = 'ready';
		}
	}

	/** Asks for a new release. `healthy` says whether its copies will become ready. */
	deploy(healthy: boolean) {
		this.revision++;
		this.rolloutHealthy = healthy;
		// Superseded candidates never served traffic and can be removed immediately.
		for (let i = this.copies.length - 1; i >= 0; i--) {
			const copy = this.copies[i];
			if (copy.phase !== 'starting' || copy.revision === this.healthyRevision) continue;
			this.slots.delete(copy.slot);
			this.copies.splice(i, 1);
		}
	}

	private drain(copy: Copy<S>, now: number) {
		copy.phase = 'draining';
		copy.until = now + this.drainMs;
	}

	/** Sets the desired count by hand and starts or drains copies to match it. */
	setDesired(count: number, now: number) {
		this.desired = Math.max(1, Math.min(count, this.policy.maximum));
		const active = this.copies.filter(copy => copy.phase !== 'draining' && copy.passesReadiness);
		for (let i = active.length; i < this.desired; i++) this.add(now);
		for (let i = active.length - 1; i >= this.desired; i--) this.drain(active[i], now);
	}

	private get ready() {
		let ready = 0;
		for (const copy of this.copies) if (copy.phase === 'ready') ready++;
		return ready;
	}

	/** Whether a ready copy can be drained without going under the minimum. */
	canDrain() {
		return this.ready > this.policy.minimum;
	}

	/** Drains the newest ready copy if the group can spare one. */
	drainOne(now: number) {
		if (!this.canDrain()) return false;
		this.drain(this.copies.findLast(copy => copy.phase === 'ready')!, now);
		return true;
	}

	/**
	 * One control period of the deployment controller, with `load` offered and each copy serving `capacity`.
	 * Returns what it did, if anything.
	 */
	control(load: number, capacity: number, now: number): ControlStep | undefined {
		const ready = this.copies.filter(copy => copy.phase === 'ready');
		const pending = this.copies.some(copy => copy.phase === 'starting' && copy.passesReadiness);
		const rolling = this.healthyRevision !== this.revision;
		if (this.policy.auto && !pending && !rolling) {
			this.signal.observe(load, this.desired, capacity);
			if (this.signal.grow && this.desired < this.policy.maximum) {
				this.desired++;
				this.signal.grew();
			} else if (this.signal.shrink && this.desired > 1) {
				this.desired--;
				this.signal.shrank();
			}
		}
		let active = 0;
		for (const copy of this.copies) if (copy.phase !== 'draining' && copy.passesReadiness) active++;
		const old = ready.find(copy => copy.revision !== this.revision);
		if (active < this.desired && !pending && this.add(now, false, this.healthyRevision, true, rolling)) return 'start';
		if (ready.length > this.desired) {
			this.drain(old ?? ready[ready.length - 1], now);
			return 'drain';
		}
		if (!rolling || pending || ready.length < this.desired) return;
		if (!old) {
			this.healthyRevision = this.revision;
			return 'rolled';
		}
		const candidate = this.copies.find(copy => copy.revision === this.revision && copy.phase === 'starting');
		if (candidate) return now >= candidate.until ? 'unready' : undefined;
		if (this.add(now, false, this.revision, this.rolloutHealthy, true)) return 'surge';
	}

	/** The next ready copy in turn, for an address that spreads requests evenly. */
	next() {
		const size = this.copies.length;
		for (let i = 0; i < size; i++) {
			this.cursor = (this.cursor + 1) % size;
			const copy = this.copies[this.cursor];
			if (copy.phase === 'ready') return copy;
		}
	}

	/**
	 * One control period of the plain autoscaler: starts a copy when the ready ones have been busy for long
	 * enough and none is starting, and drains the newest when they have been quiet for long enough.
	 */
	autoscale(load: number, capacity: number, now: number): 'grow' | 'shrink' | undefined {
		if (!this.policy.auto) return;
		const ready = this.ready;
		this.signal.observe(load, ready, capacity, ready > this.policy.minimum);
		if (this.signal.grow && !this.copies.some(copy => copy.phase === 'starting') && this.add(now)) {
			this.signal.grew();
			return 'grow';
		}
		if (this.signal.shrink) {
			this.drain(this.copies.findLast(copy => copy.phase === 'ready')!, now);
			this.signal.shrank();
			return 'shrink';
		}
	}
}
