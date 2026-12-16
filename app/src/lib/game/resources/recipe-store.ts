/** Keys identify records. Kinds identify the two sockets in a recipe. */
export interface Ingredient<K extends string> {
	readonly id: number;
	readonly kind: K;
	readonly revision: number;
	readonly inputs?: readonly [number, number];
}
type Field<K extends string> = { readonly key: number } | Row<K>;
interface Row<K extends string> extends Ingredient<K> {
	readonly fields?: readonly [Field<K>, Field<K>];
}

/** A fully resolved order. Only the root and the tags cost primary-key reads.
 * Repeated ingredients keep their multiplicity even when the lookup is shared. */
export interface Assembly<K extends string> extends Ingredient<K> {
	readonly parts?: readonly [Assembly<K>, Assembly<K>];
}

export class RecipeStore<K extends string> {
	private generation = 0;
	private readonly rows = new Map<number, Row<K>>();

	constructor(
		ingredients: readonly Ingredient<K>[],
		recipes: Readonly<Partial<Record<K, readonly [K, K]>>>,
		linked: ReadonlySet<K>,
	) {
		const byId = new Map(ingredients.map((v) => [v.id, v]));
		if (byId.size !== ingredients.length) throw new RangeError('Duplicate recipe key');
		const pending = new Set<number>();
		const build = (id: number): Row<K> => {
			const existing = this.rows.get(id);
			if (existing) return existing;
			if (pending.has(id)) throw new RangeError('Cyclic recipe');
			const item = byId.get(id);
			if (!item) throw new RangeError('Missing ingredient');
			pending.add(id);
			const types = recipes[item.kind];
			if (!!types !== !!item.inputs) throw new RangeError('Incomplete recipe');
			const field = (key: number, kind: K): Field<K> => {
				const child = build(key);
				if (child.kind !== kind) throw new RangeError('Wrong ingredient');
				return linked.has(kind) ? { key } : child;
			};
			const row: Row<K> = {
				...item,
				fields: types && item.inputs && [field(item.inputs[0], types[0]), field(item.inputs[1], types[1])],
			};
			// This order also stages all children before their parents on a write.
			this.rows.set(id, row);
			pending.delete(id);
			return row;
		};
		for (const item of ingredients) build(item.id);
	}

	read(key: number) {
		const keys = new Set<number>();
		const strokes: Ingredient<K>[] = [];
		const resolve = (field: Field<K>): Assembly<K> => {
			if ('key' in field) {
				keys.add(field.key);
				const row = this.rows.get(field.key);
				if (!row) throw new RangeError('Missing ingredient');
				return resolve(row);
			}
			const { fields, ...item } = field;
			if (!fields) return item;
			const parts = [resolve(fields[0]), resolve(fields[1])] as const;
			strokes.push(item);
			return { ...item, parts };
		};
		return { product: resolve({ key }), keys: [...keys], strokes };
	}

	/** Stage one atomic edit. A copied child replaces its enclosing value.
	 * A tag stops propagation, including inside an embedded subassembly. */
	prepare(revisions: ReadonlyMap<number, number>) {
		for (const id of revisions.keys()) {
			if (!this.rows.has(id)) throw new RangeError('Missing ingredient');
		}
		const generation = this.generation;
		const pending = new Map<number, Row<K>>();
		const replace = (v: Field<K>) => ('key' in v ? v : (pending.get(v.id) ?? v));
		for (const [id, row] of this.rows) {
			const revision = revisions.get(id) ?? row.revision;
			const old = row.fields;
			const fields = old && ([replace(old[0]), replace(old[1])] as const);
			if (revision !== row.revision || fields?.[0] !== old?.[0] || fields?.[1] !== old?.[1])
				pending.set(id, { ...row, revision, fields });
		}
		return {
			writes: [...pending.keys()],
			commit: () => {
				if (this.generation !== generation) throw new Error('Stale edit');
				for (const [id, row] of pending) this.rows.set(id, row);
				this.generation++;
			},
		};
	}
}
