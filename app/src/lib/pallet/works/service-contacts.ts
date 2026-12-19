import type { AddressLookup } from '../../game/infrastructure/regions';
import type { AddressLog } from './address-trace';
import type { RegionalRoute, RegionalStop } from './regional-intake';
import type { Fitted } from './types';

export interface ServiceContact {
	readonly call: AddressLookup;
	readonly route: RegionalRoute;
	readonly stop: RegionalStop;
}

type Intervals = NonNullable<NonNullable<Fitted['host']>['busy']>;
interface Counter {
	contacts: ServiceContact[];
	through: number[];
	busy: Intervals;
}

const empty: Counter = { contacts: [], through: [], busy: [] };

// A refusal and the loss of a Pod are single instants. Normal release
// hands over to the next reservation at exactly its starting time.
function present(stop: RegionalStop, now: number) {
	if (now < stop.arrive) return false;
	if (stop.refused) return now === stop.arrive;
	return stop.cutAt === undefined ? now < stop.end! : now <= stop.cutAt;
}

/** Index the observations once. Delayed calls can reach a service out of
 * dispatch order, and an incomplete trip may still have used a processor. */
export class ServiceContacts {
	private readonly counters = new Map<number, Counter>();

	constructor(log: AddressLog, until = Infinity) {
		if (!log.routes) return;
		for (const [call, route] of log.routes) for (const stop of route.stops) {
			let counter = this.counters.get(stop.pad);
			if (!counter) {
				counter = { contacts: [], through: [], busy: [] };
				this.counters.set(stop.pad, counter);
			}
			counter.contacts.push({ call, route, stop });
			if (stop.start === undefined || stop.end === undefined) continue;
			const end = Math.min(stop.cutAt ?? stop.end, until);
			if (stop.start < end) counter.busy.push([stop.start, end, stop.slot]);
		}
		for (const { contacts, through, busy } of this.counters.values()) {
			contacts.sort((a, b) => a.stop.arrive - b.stop.arrive);
			busy.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
			for (const { stop } of contacts)
				through.push(Math.max(through.at(-1) ?? -Infinity, stop.cutAt ?? stop.end ?? stop.arrive));
		}
	}

	on(pad: number): readonly ServiceContact[] {
		return this.counters.get(pad)?.contacts ?? empty.contacts;
	}

	busy(pad: number): Intervals {
		return this.counters.get(pad)?.busy ?? empty.busy;
	}

	contact(route: RegionalRoute | undefined, pad: number, now: number) {
		if (route) for (const stop of route.stops) if (stop.pad === pad && present(stop, now)) return stop;
	}

	/** Search only overlapping intervals. Prefer a fault on this instant,
	 * then a working Pod, then a waiting call. Slot is Pod identity, not seat. */
	at(pad: number, now: number, slot?: number) {
		const counter = this.counters.get(pad);
		if (!counter) return;
		const { contacts, through } = counter;
		let lo = 0, hi = contacts.length;
		while (lo < hi) {
			const mid = (lo + hi) >>> 1;
			if (contacts[mid].stop.arrive <= now) lo = mid + 1;
			else hi = mid;
		}
		let work: ServiceContact | undefined, wait: ServiceContact | undefined;
		for (let i = lo - 1; i >= 0 && through[i] >= now; i--) {
			const contact = contacts[i], { stop } = contact;
			if ((slot !== undefined && stop.slot !== slot) || !present(stop, now)) continue;
			if (stop.refused || now === stop.cutAt) return contact;
			if (stop.start! <= now) work ??= contact;
			else wait = contact;
		}
		return work ?? wait;
	}
}
