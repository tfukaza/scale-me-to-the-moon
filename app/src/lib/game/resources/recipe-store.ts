/** Keys identify records. Kinds identify the two sockets in a recipe. */
export interface Ingredient<K extends string> {
	readonly id: number;
	readonly kind: K;
	readonly revision: number;
	readonly inputs?: readonly [number, number];
}
type Field<K extends string> = { readonly key: number } | Row<K>;
interface Row<K extends string> extends Ingredient<K> {
	readonly built?: Assembly<K>;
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
		materialized: ReadonlySet<K> = new Set(),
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
			let row: Row<K> = {
				...item,
				fields: types && item.inputs && [field(item.inputs[0], types[0]), field(item.inputs[1], types[1])],
			};
			// Initial inventory was produced before the timed workload.
			if (row.fields && materialized.has(row.kind)) {
				row = { ...row, built: this.resolve(row, new Set(), []) };
			}
			// This order also stages all children before their parents on a write.
			this.rows.set(id, row);
			pending.delete(id);
			return row;
		};
		for (const item of ingredients) build(item.id);
	}

	private resolve(
		field: Field<K>,
		keys: Set<number>,
		strokes: Ingredient<K>[],
		pending?: ReadonlyMap<number, Row<K>>,
		refresh?: Assembly<K>[],
	): Assembly<K> {
		if ('key' in field) {
			keys.add(field.key);
			const row = pending?.get(field.key) ?? this.rows.get(field.key);
			if (!row) throw new RangeError('Missing ingredient');
			return this.resolve(row, keys, strokes, pending, refresh);
		}
		const { fields, built, ...item } = field;
		if (built) return built;
		if (!fields) return item;
		const parts = [
			this.resolve(fields[0], keys, strokes, pending, refresh),
			this.resolve(fields[1], keys, strokes, pending, refresh),
		] as const;
		strokes.push(item);
		const result = { ...item, parts };
		refresh?.push(result);
		return result;
	}

	read(key: number) {
		const keys = new Set<number>();
		const strokes: Ingredient<K>[] = [];
		const product = this.resolve({ key }, keys, strokes);
		return { product, keys: [...keys], strokes };
	}

	/** Tags in this physical record, including its embedded children.
	 * A prepared value is read whole even when its source plan uses keys. */
	references(key: number) {
		const row = this.rows.get(key);
		if (!row) throw new RangeError('Missing ingredient');
		const targets = new Set<number>();
		const visit = (field: Field<K>) => {
			if ('key' in field) targets.add(field.key);
			else if (!field.built && field.fields) {
				visit(field.fields[0]);
				visit(field.fields[1]);
			}
		};
		visit(row);
		return [...targets];
	}

	/** Stage one atomic edit. A copied child replaces its enclosing value.
	 * A tag protects a plan from rewrites. A finished product still
	 * depends on the resolved value behind the tag. */
	prepare(revisions: ReadonlyMap<number, number>) {
		for (const id of revisions.keys()) {
			if (!this.rows.has(id)) throw new RangeError('Missing ingredient');
		}
		const generation = this.generation;
		const pending = new Map<number, Row<K>>();
		const dirty = new Set<number>();
		const reads = new Set<number>();
		const refresh: Assembly<K>[] = [];
		const replace = (v: Field<K>) => ('key' in v ? v : (pending.get(v.id) ?? v));
		for (const [id, row] of this.rows) {
			const revision = revisions.get(id) ?? row.revision;
			const old = row.fields;
			const fields = old && ([replace(old[0]), replace(old[1])] as const);
			const changed = revision !== row.revision;
			if (changed || row.inputs?.some((input) => dirty.has(input))) dirty.add(id);
			if (row.built && dirty.has(id)) {
				// Load this plan and its keys once for the entire batch. Nested
				// prebuilt children are already staged in dependency order.
				reads.add(id);
				const strokes: Ingredient<K>[] = [];
				const updated = { ...row, revision, fields, built: undefined };
				const built = this.resolve(updated, reads, strokes, pending, refresh);
				pending.set(id, { ...updated, built });
			} else if (changed || fields?.[0] !== old?.[0] || fields?.[1] !== old?.[1]) {
				pending.set(id, { ...row, revision, fields });
			}
		}
		return {
			writes: [...pending.keys()],
			reads: [...reads],
			refresh,
			commit: () => {
				if (this.generation !== generation) throw new Error('Stale edit');
				for (const [id, row] of pending) this.rows.set(id, row);
				this.generation++;
			},
		};
	}
}
