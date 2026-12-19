import type { ReplayScale } from '../../game/pace';
import type { Mark } from './types';

interface Parcel {
	readonly request: Mark['request'];
	selected: boolean;
	readonly key: number;
	readonly loaded: boolean;
	readonly arrival: number;
	readonly start: number;
	readonly end: number;
	readonly slot: number;
}

/** The receiving drawer and printer clear independently. Only a real
 * return can replace an earlier one, even on a new dispatch. */
class ReturnLane {
	private cursor = 0;
	readonly deliveries: Mark[] = [];
	current?: Mark;
	next = Infinity;

	seek(now: number) {
		const list = this.deliveries;
		while (this.cursor && list[this.cursor - 1].at > now) this.cursor--;
		while (this.cursor < list.length && list[this.cursor].at <= now) this.cursor++;
		this.current = list[this.cursor - 1];
		this.next = list[this.cursor]?.at ?? Infinity;
	}
}

/** The installed adapter owns a parcel from admission through serialization.
 * The printer's counterfoils have a different lifetime, ending on reply.
 * Discard animation has no reservation and never creates a fiber pulse. */
export class SenderTrace {
	readonly places: (Parcel | undefined)[];
	readonly spills: Parcel[] = [];
	refused = 0;
	occupied = 0;
	following?: Mark['request'];
	readonly landing?: ReturnLane;
	readonly printer?: ReturnLane;
	private readonly events: Parcel[] = [];
	private first = 0;
	screen = -Infinity;

	constructor(count: number, marks: readonly Mark[], pad: number, private readonly pace: ReplayScale) {
		this.places = Array(count);
		if (marks.some((m) => m.pad === pad && m.op === 'read')) {
			this.landing = new ReturnLane();
			this.printer = new ReturnLane();
		}
		for (const m of marks) {
			if (m.pad !== pad) continue;
			if (m.from !== undefined && m.order && !m.loss && !m.bufferFull && (m.op === 'reply' || m.op === 'drop')) {
				if (m.request?.operation === 'Read') this.landing?.deliveries.push(m);
				else if (m.stage === 'Save receipt') this.printer?.deliveries.push(m);
			}
			if (!m.adapter && m.bufferFull !== 'sender') continue;
			const arrival = pace.screenAt(m.at);
			this.events.push({
				request: m.request,
				selected: false,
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
		this.landing?.seek(now);
		this.printer?.seek(now);
		const screen = now < 0 ? -Infinity : this.pace.screenAt(now);
		if (screen < this.screen) this.first = 0;
		this.screen = screen;
		this.places.fill(undefined);
		this.spills.length = this.refused = this.occupied = 0;
		while (this.first < this.events.length && this.events[this.first].end <= screen) this.first++;
		for (let i = this.first; i < this.events.length; i++) {
			const parcel = this.events[i];
			if (parcel.arrival > screen) break;
			if (parcel.end <= screen) continue;
			parcel.selected = !!parcel.request && parcel.request === this.following;
			if (parcel.slot >= 0) {
				this.places[parcel.slot] = parcel;
				this.occupied++;
			} else {
				this.refused++;
				// Keep the two sprung catches legible, including a selected
				// rejection from anywhere in the wave. No extra send slots.
				if (this.spills.length < 6) this.spills.push(parcel);
				else if (parcel.selected) this.spills[this.spills.length - 1] = parcel;
			}
		}
	}
}
