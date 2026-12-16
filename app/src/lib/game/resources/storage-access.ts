/** Replay of one resolved value, including a copy with a known key. */
export const valueMs = 3;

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
	query(start: string, hops: number, mode: 'scan' | 'index' | 'adjacency', cap = Infinity) {
		let work = 0;
		const read = (v: string) => {
			const list =
				mode === 'scan'
					? new Set(this.edges.flatMap(([a, b]) => (a === v ? [b] : b === v ? [a] : [])))
					: this.neighbors.get(v);
			work +=
				mode === 'scan'
					? this.edges.length
					: Math.min(cap, list?.size ?? 0) +
						(mode === 'index' ? Math.ceil(Math.log2(this.edges.length + 1)) : 1);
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

/** A transaction exposes its writes together. Independent writes expose each completed step. */
export function writeBatch<T>(writes: readonly T[], atomic: boolean, completed: number) {
	return { committed: writes.slice(0, atomic && completed < writes.length ? 0 : completed),
		steps: completed + Number(atomic) };
}
