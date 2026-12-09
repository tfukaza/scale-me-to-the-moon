import type { Offer } from './topology';
export function rate(second: number, offer: Offer, trial: boolean) {
	const wave = Math.sin(second * 0.73) * 3 + Math.sin(second * 1.91) * 2;
	if (trial && second >= 15 && second < 45) return Math.round(offer.peak + wave);
	return Math.round(26 + Math.sin(second * 0.27) * 5 + wave);
}
export interface Trace {
	manual?: boolean;
	failure?: string;
	headline?: string;
	id: number;
	kind: 'read' | 'edit' | 'author';
	key: number;
	start: number;
	steps: { name: string; wait: number }[];
	version: number;
	expected: number;
	ms: number;
	ok: boolean;
}
export interface Entry {
	time: number;
	tag: string;
	text: string;
	trace?: Trace;
}
export class Timeline {
	private events: { at: number; run: () => void }[] = [];
	schedule(at: number, run: () => void) {
		let i = this.events.length;
		while (i > 0 && this.events[i - 1].at > at) i--;
		this.events.splice(i, 0, { at, run });
	}
	advance(until: number) {
		while (this.events.length && this.events[0].at <= until) this.events.shift()!.run();
	}
}
