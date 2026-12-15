import type { Fitted, Mark, OrderCard, Receipt } from './types';
import type { Port } from './fitting';

type Target<K> = readonly [metric: K, name: string, target: number, max?: boolean, unit?: string];
export interface Fixture<T, K extends string> extends OrderCard {
	sockets: readonly Port<T>[];
	targets: readonly Target<K>[];
}

/** Timestamped observations from a finite run. No animation or second simulation clock. */
export class Slip {
	private readonly marks: Mark[] = [];
	readonly focus = new Map<string, Mark>();
	review?: Receipt['review'];
	constructor(readonly duration: number) {}
	mark(
		at: number,
		pad: number,
		op: Mark['op'],
		key: number,
		text: string,
		from?: number,
		until?: number,
		version?: number,
	) {
		const mark: Mark = { at, pad, op, key, text, from, until, version };
		this.marks.push(mark);
		return mark;
	}
	receipt<K extends string>(
		targets: readonly Target<K>[],
		measured: Record<K, number>,
		fitted?: Fitted[],
	): Receipt {
		const marks = this.marks.sort((a, b) => a.at - b.at);
		return {
			duration: this.duration,
			fitted,
			marks,
			...(this.review ? { review: this.review } : {}),
			checks: targets.map(([key, name, target, max, unit]) => {
				const mark = this.focus.get(key);
				return { name, target, value: measured[key], max, unit, ...(mark ? { focus: marks.indexOf(mark) } : {}) };
			}),
		};
	}
}
