// Dispatch is non-preemptive. Consumers describe eligible work at the moment a slot opens.
export type Discipline = 'fifo' | 'strict' | 'weighted';
export type Ordering = 'parallel' | 'keyed' | 'serial';
export interface DispatchPolicy {
	discipline: Discipline;
	/** For contested weighted turns only. True picks the preferred class. */
	turns?: readonly boolean[];
	preferred: string;
	ordering: Ordering;
}
export const fifo: DispatchPolicy = { discipline: 'fifo', preferred: '', ordering: 'parallel' };

const defaultTurns = [true, true, false];
export class WorkDispatcher {
	private contested = 0;
	/** Cursor for the next weighted competition. A solo pickup leaves it in place. */
	get nextTurn() { return this.contested; }
	lastTurn = -1;
	private readonly pendingKeys = new Set<string | number>();

	take<T>(
		jobs: Iterable<T>,
		policy: DispatchPolicy,
		eligible: (job: T) => boolean,
		jobClass: (job: T) => string,
		pendingKey?: (job: T) => string | number | undefined,
	): T | undefined {
		let preferred: T | undefined;
		let other: T | undefined;
		this.lastTurn = -1;
		this.pendingKeys.clear();
		for (const job of jobs) {
			if (policy.ordering === 'keyed' && pendingKey) {
				const key = pendingKey(job);
				if (key !== undefined) {
					if (this.pendingKeys.has(key)) continue;
					this.pendingKeys.add(key);
				}
			}
			if (!eligible(job)) continue;
			if (policy.discipline === 'fifo') return job;
			if (jobClass(job) === policy.preferred) preferred ??= job;
			else other ??= job;
			if (preferred !== undefined && other !== undefined) break;
		}
		if (preferred === undefined || other === undefined) return preferred ?? other;
		if (policy.discipline === 'strict') return preferred;
		const sequence = policy.turns?.length ? policy.turns : defaultTurns;
		this.lastTurn = this.contested % sequence.length;
		const next = sequence[this.lastTurn] ? preferred : other;
		this.contested = (this.lastTurn + 1) % sequence.length;
		return next;
	}
}

export function canDispatch(
	ordering: Ordering,
	key: string | number | undefined,
	activeKeys: ReadonlySet<string | number>,
) {
	return (
		ordering === 'parallel' || !activeKeys.size || (ordering === 'keyed' && (key === undefined || !activeKeys.has(key)))
	);
}

/** A serial service can accept a handoff even with zero waiting places.
 * Overflow rejects only the incoming job. Work already admitted stays in FIFO order. */
export function admitToBuffer<J>(waiting: J[], job: J, busy: boolean, capacity = Infinity) {
	if (busy && waiting.length >= capacity) return false;
	waiting.push(job);
	return true;
}
