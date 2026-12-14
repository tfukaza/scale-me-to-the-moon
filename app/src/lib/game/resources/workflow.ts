/** Select the scope that must run in order. A request key permits independent work. */
export function groupKey<T>(scope: 'global' | 'record' | 'request', record: T, request: T, global: T) {
	return scope === 'record' ? record : scope === 'global' ? global : request;
}

/** Each destination owns its committed keys. A redelivery can reuse an existing result. */
export function recordEffect<T>(records: Map<string, Set<T>>, store: string, key: T, reuse: boolean) {
	let keys = records.get(store);
	if (!keys) { keys = new Set<T>(); records.set(store, keys); }
	if (keys.has(key)) return reuse ? 'reused' : 'duplicate';
	keys.add(key);
	return 'committed';
}

export class ConfirmationJoin {
	private readonly records = new Map<number, Set<string>>();
	private readonly required: Set<string>;
	constructor(readonly persistent: boolean, fields: readonly string[]) {
		this.required = new Set(fields);
		if (!this.required.size) throw new RangeError('Missing prerequisites');
	}
	restart() {
		if (!this.persistent) this.records.clear();
	}
	has(key: number, field: string) {
		return this.records.get(key)?.has(field) ?? false;
	}
	commit({ key, field }: { key: number; field: string; at?: number }) {
		if (!this.required.has(field)) return false;
		let facts = this.records.get(key);
		if (!facts) this.records.set(key, facts = new Set());
		if (facts.has(field)) return false;
		facts.add(field);
		return facts.size === this.required.size;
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
