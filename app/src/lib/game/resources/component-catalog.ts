import { RowStore } from './rows';
import { pairBy } from './package-store';

export type Side = 'left' | 'right';
export interface Layout {
	left: 'copy' | 'reference';
	right: 'copy' | 'reference';
	index: Side | 'none';
}
export type Components = Record<Side, readonly number[]>;
export type Link = Record<Side, number>;
type Row = { id: number; left: number; right: number };
export type ComponentChange = { field: Side; id: number; value: number };

/**
 * A catalog row has two independent components. A field contains either a
 * value or a stable key. Membership is supplied by the bill of materials.
 * Search cost counts rows visited, including both inputs to a hash join.
 */
export class ComponentCatalog {
	private readonly rows: RowStore<Row>;
	private readonly masters: Record<Side, number[]>;
	constructor(
		readonly layout: Layout,
		readonly bindings: readonly Link[],
		values: Components,
	) {
		this.masters = { left: [...values.left], right: [...values.right] };
		const byId = { id: 'id', group: 'id', order: [{ field: 'id' }], buckets: 1 } as const;
		this.rows = new RowStore<Row>(byId, layout.index === 'none' ? undefined : { ...byId, group: layout.index });
		for (const [id, refs] of bindings.entries()) {
			const get = (side: Side) => (layout[side] === 'copy' ? values[side][refs[side]] : refs[side]);
			this.rows.seed({ id, left: get('left'), right: get('right') });
		}
	}
	private copies({ field, id }: ComponentChange) {
		if (this.layout[field] === 'reference') return [];
		return this.bindings.flatMap((ref, i) => (ref[field] === id ? [i] : []));
	}
	edits(change: ComponentChange) {
		const copies = this.copies(change);
		return {
			copies,
			writes: 1 + copies.length,
			indexUpdates: this.layout.index === change.field ? copies.length : 0,
		};
	}
	/** Apply the master and its known dependent copies at commit. */
	commit(change: ComponentChange) {
		const { id, field, value } = change;
		this.masters[field][id] = value;
		for (const i of this.copies(change)) this.rows.seed({ ...this.rows.primary.get(i)!, [field]: value });
	}
	snapshot() {
		return { left: [...this.masters.left], right: [...this.masters.right], rows: [...this.rows.primary.values()] };
	}
	find(field: Side, value: number) {
		const indexed = this.layout.index === field;
		const joined = this.layout[field] === 'reference';
		const masters = (side: Side) => this.masters[side].map((value, id) => ({ id, value }));
		const look = joined ? masters(field).filter((m) => m.value === value) : [];
		const keys = joined ? look.map((m) => m.id) : [value];
		let examined = 0,
			joinedRows = joined ? this.masters[field].length : 0;
		let rows: Row[] = [];
		const inspected: number[] = [];
		if (indexed) {
			for (const key of keys) {
				const plan = this.rows.read({ field, value: key, order: [{ field: 'id' }], limit: this.bindings.length });
				examined += plan.rows;
				rows.push(...plan.found);
				inspected.push(...plan.found.map((row) => row.id));
			}
		} else {
			const wanted = new Set(keys);
			for (const row of this.rows.primary.values()) {
				examined++;
				inspected.push(row.id);
				if (wanted.has(row[field])) rows.push(row);
			}
		}
		for (const side of ['left', 'right'] as const) {
			if (this.layout[side] !== 'reference' || !rows.length) continue;
			const input = side === field ? look : masters(side);
			if (side !== field) joinedRows += input.length;
			rows = pairBy(
				rows,
				input,
				(row) => row[side],
				(part) => part.id,
			).map(({ left, right }) => ({ ...left, [side]: right.value }));
		}
		rows.sort((a, b) => a.id - b.id);
		return { rows, examined, joinedRows, indexed, inspected };
	}
}
