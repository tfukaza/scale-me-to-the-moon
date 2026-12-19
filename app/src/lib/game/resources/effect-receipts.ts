export interface EffectReceipt<T> {
	readonly id: number;
	readonly value: T;
}

/** Bind a key to its original input and commit the effect with its receipt. */
export class EffectReceipts<T> {
	private readonly receipts = new Map<string, EffectReceipt<T>>();
	private next = 1;

	constructor(private readonly same: (left: T, right: T) => boolean) {}

	find(key: string) { return this.receipts.get(key); }

	apply(key: string, value: T, commit: () => boolean) {
		const prior = this.find(key);
		if (prior) return this.same(prior.value, value) ? { receipt: prior, reused: true } : undefined;
		if (!commit()) return;
		const receipt = { id: this.next++, value };
		this.receipts.set(key, receipt);
		return { receipt, reused: false };
	}
}
