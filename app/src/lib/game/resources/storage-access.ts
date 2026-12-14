import { RowIndex } from './rows';

export class Relationships {
	private readonly neighbors = new Map<string, Set<string>>();
	private readonly edges: [string, string][] = [];
	connect(a: string, b: string) {
		if (a === b || this.neighbors.get(a)?.has(b)) return;
		this.edges.push([a, b]);
		for (const [x, y] of [
			[a, b],
			[b, a],
		]) {
			if (!this.neighbors.has(x)) this.neighbors.set(x, new Set());
			this.neighbors.get(x)!.add(y);
		}
	}
	query(start: string, hops: number, mode: string, cap = Infinity) {
		let work = 0;
		const read = (v: string) => {
			const list =
				mode === 'SQL scan'
					? new Set(this.edges.flatMap(([a, b]) => (a === v ? [b] : b === v ? [a] : [])))
					: this.neighbors.get(v);
			work +=
				mode === 'SQL scan'
					? this.edges.length
					: Math.min(cap, list?.size ?? 0) +
						(mode === 'SQL index' ? Math.ceil(Math.log2(this.edges.length + 1)) : 1);
			return list;
		};
		const direct = read(start) ?? new Set<string>();
		const counts = new Map<string, number>();
		let front = [...direct];
		const seen = new Set([start, ...direct]);
		for (let i = 1; i < hops; i++) {
			const next: string[] = [];
			for (const v of front) {
				let k = 0;
				for (const w of read(v) ?? []) {
					if (++k > cap) break;
					if (w === start || direct.has(w)) continue;
					if (!seen.has(w)) {
						seen.add(w);
						next.push(w);
					}
					if (i === 1 || !counts.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
				}
			}
			front = next;
		}
		const result =
			hops === 1
				? [...direct]
				: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map((x) => x[0]);
		return { work, result, mutual: counts.get(result[0]) ?? 0 };
	}
}
type EventRow = { id: number; user: number; month: string; time: number };
export function historyRead(group: string, ordered: boolean, size: number) {
	const order = [{ field: 'time', descending: true }, { field: 'id' }] as const;
	const field = group === 'Event' ? 'id' : group === 'User' ? 'user' : 'month';
	const index = new RowIndex<EventRow>({
		id: 'id',
		group: field,
		order: ordered ? order : [{ field: 'id' }],
		buckets: 1,
	});
	const buckets = new Map<string | number, number>();
	for (let i = 0; i < size * 8; i++) {
		const user = i % 8,
			time = Math.floor(i / 8),
			month = user + '/' + Math.floor(time / 30);
		const row = { id: size * 8 - i, user, month, time };
		index.add(row);
		buckets.set(row[field], (buckets.get(row[field]) ?? 0) + 1);
	}
	let rows = 0,
		visits = 0;
	const found: number[] = [];
	for (let month = Math.floor((size - 1) / 30); month >= 0; month--) {
		const query = index.read({
			field: field === 'month' ? 'month' : 'user',
			value: field === 'month' ? '0/' + month : 0,
			order,
			limit: 10 - found.length,
		});
		rows += query.rows;
		visits += field === 'id' ? size * 8 : 1;
		found.push(...query.found.map((r) => r.time));
		if (found.length >= 10 || field !== 'month') break;
	}
	return { rows, visits, largest: Math.max(...buckets.values()), found };
}
export function productRead(
	layout: string,
	kind: string,
	reference: boolean,
	input?: Record<string, string | number>,
) {
	const attributes: Record<string, Record<string, string | number>> = {
		book: { pages: 240, author: 'Ada' },
		laptop: { ram_gb: 16, screen_inches: 14 },
		shirt: { size: 'XL', material: 'Cotton' },
	};
	const record = attributes[kind];
	const saved = layout === 'Book columns' && kind !== 'book' ? {} : (input ?? record);
	const valid = Object.keys(record).every((key) => typeof saved[key] === typeof record[key]);
	const rows = 1 + Number(layout === 'Category tables') + Number(reference);
	return { valid, rows, fields: layout === 'Nullable columns' ? 6 : Object.keys(saved).length };
}

/** Count the writes needed before every product resolves the corrected name. */
export function supplierUpdate(count: number, reference: boolean) {
	const supplier = { name: 'North Mill' };
	const products = Array.from({ length: count }, () => (reference ? supplier : { ...supplier }));
	supplier.name = 'North Works';
	let writes = 1;
	for (const row of products) {
		if (row.name === supplier.name) continue;
		row.name = supplier.name;
		writes++;
	}
	return writes;
}

/** A fault after the first write discards staged changes. Independent writes are already visible. */
export function checkout(transaction: boolean, interrupted: boolean) {
	const committed = { placed: false, reserved: false };
	const working = transaction ? { ...committed } : committed;
	working.placed = true;
	if (!interrupted) {
		working.reserved = true;
		Object.assign(committed, working);
	}
	return { ...committed, steps: 1 + Number(!interrupted) + Number(transaction) };
}
