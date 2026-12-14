import { hash } from './rows';
export const strategies = ['Modulo', 'Hash ring', 'Virtual nodes'] as const;
export interface Token {
	end: number;
	owner: number;
}
// Mix the upper bits too. Adjacent short strings otherwise cluster in a few arcs.
export function position(key: string) {
	let x = hash(key);
	x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
	x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
	return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
export function tokens(count: number, strategy: string, expanded: boolean): Token[] {
	const map: Token[] = [];
	for (let i = 0; i < count; i++) {
		map.push({ end: ((i + 1) % count) / count, owner: i });
		if (expanded && (strategy === 'Virtual nodes' || i === 0))
			map.push({ end: (i + (strategy === 'Virtual nodes' ? 1 / (count + 1) : 0.5)) / count, owner: count });
	}
	return map.sort((a, b) => a.end - b.end);
}
export function ownerAt(map: Token[], point: number) {
	return (map.find((t) => t.end >= point) ?? map[0]).owner;
}
export class Ownership {
	readonly before: Token[];
	readonly after: Token[];
	constructor(
		readonly count: number,
		readonly strategy: string,
	) {
		this.before = tokens(count, strategy, false);
		this.after = tokens(count, strategy, true);
	}
	owner(key: string, expanded: boolean) {
		if (this.strategy === 'Modulo') return hash(key) % (this.count + Number(expanded));
		return ownerAt(expanded ? this.after : this.before, position(key));
	}
	distribution(keys: readonly string[]) {
		const loads = Array<number>(this.count + 1).fill(0);
		const moves: string[] = [];
		for (const key of keys) {
			const dest = this.owner(key, true);
			loads[dest]++;
			if (dest !== this.owner(key, false)) moves.push(key);
		}
		return { loads, moves, spread: Math.max(...loads) - Math.min(...loads) };
	}
}
