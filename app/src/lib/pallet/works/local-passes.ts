import type { Mark } from './types';

type Reservation = NonNullable<Mark['hostVisit']>;

/** Index a recorded run once. A reservation can have both an intake and
 * a tool stroke. A continuation can have a wait and a work observation.
 * Both pairs refer to the same reservation even on a backwards seek. */
export class LocalPasses {
	readonly next = new Map<Reservation, Reservation>();
	readonly previous = new Map<Reservation, Reservation>();
	readonly prints = new Set<Reservation>();

	constructor(marks: readonly Mark[]) {
		const latest = new Map<NonNullable<Mark['request']>, Mark>();
		const completed = new Map<string, Reservation>();
		for (const m of marks) {
			const visit = m.hostVisit;
			if (m.op === 'reply' && m.product === 'rendered' && m.cpu !== undefined) {
				const owner = completed.get(this.printKey(m, m.at));
				if (owner) this.prints.add(owner);
			}
			if (!visit || !m.localWorkKind || m.op !== 'work') continue;
			if (m.cpu !== undefined) completed.set(this.printKey(m, visit.end), visit);
			const slip = m.request ?? m.inFlight;
			if (!slip) continue;
			const prior = latest.get(slip);
			const before = prior?.hostVisit;
			if (prior && before && prior.pad === m.pad && prior.key === m.key &&
				prior.localWorkKind === m.localWorkKind && before.lane === visit.lane &&
				before.end === visit.arrived && before !== visit) {
				this.next.set(before, visit);
				this.previous.set(visit, before);
			}
			latest.set(slip, m);
		}
	}

	private printKey(m: Mark, end: number) {
		return m.pad + '/' + m.cpu + '/' + m.key + '/' + end;
	}
}
