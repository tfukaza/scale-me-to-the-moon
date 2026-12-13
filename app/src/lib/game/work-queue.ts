// Dispatch is non-preemptive. Consumers describe eligible work at the moment a slot opens.
export type Discipline = 'fifo' | 'strict' | 'weighted';
export type Ordering = 'parallel' | 'keyed' | 'serial';
export interface DispatchPolicy {
	discipline: Discipline;
	preferred: string;
	ordering: Ordering;
}
export const fifo: DispatchPolicy = { discipline: 'fifo', preferred: '', ordering: 'parallel' };

export class WorkDispatcher {
	private contested = 0;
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
		const next = this.contested === 2 ? other : preferred;
		this.contested = (this.contested + 1) % 3;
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
