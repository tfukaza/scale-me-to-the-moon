import type { StationView } from './playback';
import type { ServiceContacts } from './service-contacts';
import type { RegionalRoute, RegionalStop } from './regional-intake';

/** One physical counter can be served by several Pods on a shared rack.
 * Retain one actual reservation through its stroke. A later refusal can
 * trip the gate without displacing the ticket already under the die. */
export class ServiceCounter {
	private readonly strokes;
	private first = 0;
	private last = -Infinity;
	private phase = -1;
	private overlapsSelection = false;
	private current?: RegionalStop;
	ready = false;
	waiting = false;
	refused = false;
	readonly installed: boolean;

	constructor(
		readonly pad: number, readonly hosts: readonly number[],
		private readonly contacts: ServiceContacts,
	) {
		this.installed = hosts.length > 0;
		// Parallel Pods have separate dies on the rack. At the counter
		// show a whole stroke, then take the next new reservation. Joining
		// a neighbour in mid-stroke made the head jump back onto the paper.
		let free = -Infinity;
		this.strokes = contacts.busy(pad).filter(([start, end]) => {
			if (start < free) return false;
			free = end;
			return true;
		});
	}

	seek(now: number, stations: readonly StationView[], route?: RegionalRoute) {
		this.ready = false;
		for (const i of this.hosts) {
			const rack = stations[i].reservation;
			if (!rack) continue;
			for (const pod of rack.pods)
				if (pod.servicePad === this.pad && pod.ready && !pod.failed) this.ready = true;
		}
		this.waiting = stations[this.pad].waiting.length !== 0;
		this.refused = this.contacts.at(this.pad, now)?.stop.refused ?? false;
		this.current = this.contacts.contact(route, this.pad, now);
		const strokes = this.strokes;
		if (now < this.last) {
			let lo = 0, hi = this.first;
			while (lo < hi) {
				const mid = (lo + hi) >>> 1;
				if (strokes[mid][1] <= now) lo = mid + 1;
				else hi = mid;
			}
			this.first = lo;
		}
		this.last = now;
		this.phase = -1;
		this.overlapsSelection = false;
		while (this.first < strokes.length && strokes[this.first][1] <= now) this.first++;
		const active = strokes[this.first];
		if (!active || active[0] > now) return;
		this.phase = (now - active[0]) / (active[1] - active[0]);
		// Watch gives the selected ticket the entire stroke. Leave out
		// any background turn it displaces, including both partial tails.
		if (route) for (const stop of route.stops) {
			if (stop.pad !== this.pad || stop.start === undefined || stop.end === undefined) continue;
			const end = stop.cutAt ?? stop.end;
			if (stop.start < end && stop.start < active[1] && end > active[0]) {
				this.overlapsSelection = true;
				break;
			}
		}
	}

	selected(tracking: boolean) {
		const stop = this.current;
		return tracking && !!stop && stop.start !== undefined && this.last >= stop.start &&
			this.last < (stop.cutAt ?? stop.end!);
	}

	stroke(now: number, reduced: boolean, tracking: boolean) {
		const stop = tracking && this.current;
		if (stop && stop.start !== undefined && stop.end !== undefined && now >= stop.start &&
			now < (stop.cutAt ?? stop.end)) return reduced ? 0.5 : (now - stop.start) / (stop.end - stop.start);
		if (tracking && this.overlapsSelection) return -1;
		return reduced && this.phase >= 0 ? 0.5 : this.phase;
	}
}
