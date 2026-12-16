import type { ReplayScale } from '../../game/pace';
import type { Mark } from './types';

interface Parcel {
	readonly key: number;
	readonly loaded: boolean;
	readonly arrival: number;
	readonly start: number;
	readonly end: number;
	readonly slot: number;
}

/** The installed adapter owns a parcel from admission through serialization.
 * The printer's counterfoils have a different lifetime, ending on reply.
 * Discard animation has no reservation and never creates a fiber pulse. */
export class SenderTrace {
	readonly places: (Parcel | undefined)[];
	readonly spills: Parcel[] = [];
	private readonly events: Parcel[] = [];
	private first = 0;
	screen = -Infinity;

	constructor(count: number, marks: readonly Mark[], pad: number, private readonly pace: ReplayScale) {
		this.places = Array(count);
		for (const m of marks) {
			if (m.pad !== pad || (!m.adapter && m.bufferFull !== 'sender')) continue;
			const arrival = pace.screenAt(m.at);
			this.events.push({
				key: m.key,
				loaded: m.version !== undefined,
				arrival,
				start: m.adapter ? pace.screenAt(m.adapter.start) : arrival,
				end: m.adapter ? pace.screenAt(m.adapter.end) : arrival + 850,
				slot: m.adapter?.slot ?? -1,
			});
		}
	}

	seek(now: number) {
		const screen = now < 0 ? -Infinity : this.pace.screenAt(now);
		if (screen < this.screen) this.first = 0;
		this.screen = screen;
		this.places.fill(undefined);
		this.spills.length = 0;
		while (this.first < this.events.length && this.events[this.first].end <= screen) this.first++;
		for (let i = this.first; i < this.events.length; i++) {
			const parcel = this.events[i];
			if (parcel.arrival > screen) break;
			if (parcel.end <= screen) continue;
			if (parcel.slot >= 0) this.places[parcel.slot] = parcel;
			else if (this.spills.length < 6) this.spills.push(parcel);
		}
	}
}
