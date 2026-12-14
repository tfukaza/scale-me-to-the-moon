import { RowStore, type Order } from './rows';

export type StorageMode = 'replace' | 'append';
export type StateRecord<S extends string> = Readonly<{ id: number; state: S; at: number; source: string }>;
type Version<S extends string> = StateRecord<S> & { readonly version: number };

/** A caller commits once after paying its indexed write cost. A grouped index
 * can retain multiple states per ID while serving the newest with one lookup. */
export class StateRows<S extends string> {
	private readonly rows: RowStore<Version<S>>;
	private readonly newest: Order<Version<S>>[] = [{ field: 'version', descending: true }];
	private readonly snapshots = new Map<number, readonly StateRecord<S>[]>();
	private version = 0;
	constructor(mode: StorageMode = 'replace') {
		this.rows = new RowStore<Version<S>>({
			id: mode === 'append' ? 'version' : 'id',
			group: 'id',
			order: this.newest,
			buckets: 1,
		});
	}

	commit(id: number, state: S, at: number, source: string) {
		this.rows.seed(Object.freeze({ id, state, at, source, version: ++this.version }));
		this.snapshots.delete(id);
	}

	lookup(id: number) {
		return this.rows.read({ field: 'id', value: id, order: this.newest, limit: 1 });
	}

	/** Immutable views share the indexed rows. Only a commit invalidates that ID's view. */
	records(id: number): readonly StateRecord<S>[] {
		const cached = this.snapshots.get(id);
		if (cached) return cached;
		const plan = this.rows.read({ field: 'id', value: id, order: this.newest, limit: Infinity });
		const records = Object.freeze(plan.found.reverse());
		this.snapshots.set(id, records);
		return records;
	}
}
