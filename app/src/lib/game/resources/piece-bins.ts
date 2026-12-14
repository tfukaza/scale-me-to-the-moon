import type { Piece } from './order';

/** One current object per slot in a keyed package. Taking a part consumes it.
 * A clone is a snapshot and survives the next edit or restart. */
export class PieceBins<K> {
	private readonly bins = new Map<K, Map<number, Piece>>();

	put(key: K, item: Piece) {
		let bin = this.bins.get(key);
		if (!bin) this.bins.set(key, (bin = new Map()));
		const old = bin.get(item.part);
		if (old && old.revision >= item.revision) return false;
		bin.set(item.part, item);
		return true;
	}

	take(key: K, part: number) {
		const bin = this.bins.get(key);
		const item = bin?.get(part);
		if (bin && item) {
			bin.delete(part);
			if (!bin.size) this.bins.delete(key);
		}
		return item;
	}

	takeBox(key: K): Piece[] {
		const bin = this.bins.get(key);
		if (!bin) return [];
		this.bins.delete(key);
		return [...bin.values()];
	}

	clone(key: K): Piece[] {
		const bin = this.bins.get(key);
		return bin ? Array.from(bin.values(), (item) => ({ ...item })) : [];
	}

	clear() {
		this.bins.clear();
	}
}
