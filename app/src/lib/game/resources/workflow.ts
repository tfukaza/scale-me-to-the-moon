/** The producer supplies a business key independently of each delivery ID. */
export function deliveryGroup(policy: string, order: number, task: number) {
	return policy === 'Order ID' ? order : policy === 'One group' ? 0 : task;
}

export interface Confirmation {
	at: number;
	key: number;
	field: 'Payment' | 'Stock';
}

/** Single coordinator. A transaction records one fact and claims the release together.
 * A persistent instance represents rows owned by the connected store for this run. */
export class ConfirmationJoin {
	private readonly records = new Map<number, number>();
	constructor(readonly persistent: boolean) {}
	restart() {
		if (!this.persistent) this.records.clear();
	}
	has(key: number, field: Confirmation['field']) {
		return Boolean((this.records.get(key) ?? 0) & (field === 'Payment' ? 1 : 2));
	}
	commit({ key, field }: Confirmation) {
		const prior = this.records.get(key) ?? 0;
		const next = prior | (field === 'Payment' ? 1 : 2);
		this.records.set(key, next);
		return next === 3 && prior !== 3;
	}
}

/** A continuation is held outside the broker until its prerequisite succeeds. */
export class Continuations<T extends { eligible: number; terminal?: string }> {
	private readonly waiting = new Map<number, T>();
	hold(order: number, task: T) {
		task.eligible = Infinity;
		this.waiting.set(order, task);
	}
	resolve(order: number, success: boolean, at: number) {
		const task = this.waiting.get(order);
		if (!task) return;
		this.waiting.delete(order);
		if (success) task.eligible = at;
		else task.terminal = 'Cancelled';
	}
}
