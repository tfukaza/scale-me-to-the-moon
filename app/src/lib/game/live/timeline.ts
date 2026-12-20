import { nextRandomState } from '../world';

/**
 * Something that happens to a running service for a while. Every level draws from these same kinds; what an
 * event does is decided here and in the live model, never by the level that lists it.
 */
export type LiveEvent =
	/** Requests of class `cls` (every class when unset) arrive `factor` times as often. */
	| { readonly kind: 'burst'; readonly cls?: string; readonly factor: number; readonly forMs: number; readonly label?: string }
	/** Building `target` loses power: it holds nothing and takes nothing until it returns. A zone's id as `target` takes down every machine standing in the zone. */
	| { readonly kind: 'outage'; readonly target: string; readonly forMs: number; readonly label?: string }
	/** `share` of class `cls`'s requests ask for the same key. */
	| { readonly kind: 'hotKey'; readonly cls: string; readonly share: number; readonly forMs: number; readonly label?: string }
	/** The cable between buildings `from` and `to` loses `share` of what crosses it, either way. */
	| { readonly kind: 'loss'; readonly from: string; readonly to: string; readonly share: number; readonly forMs: number; readonly label?: string }
	/** The provider takes back every building rented as spot capacity: each is without power until it returns. */
	| { readonly kind: 'reclaim'; readonly forMs: number; readonly label?: string };

/** A site on the deck, in tiles: every machine whose center stands inside it shares its power. */
export interface Zone {
	readonly id: string;
	readonly label: string;
	readonly from: { readonly u: number; readonly v: number };
	readonly to: { readonly u: number; readonly v: number };
}
export function inZone(zone: Zone, u: number, v: number) {
	return u >= zone.from.u && u <= zone.to.u && v >= zone.from.v && v <= zone.to.v;
}

/**
 * A level's events, as data. `events` happen at their times and, with `loopMs`, again every `loopMs` after.
 * `random` adds events drawn from a weighted table, about `meanGapMs` apart, from the attempt's seed.
 */
export interface Timeline {
	readonly loopMs?: number;
	readonly events: readonly { readonly at: number; readonly event: LiveEvent }[];
	readonly random?: {
		/** No random event before this time, so the player sees the service settle first. */
		readonly afterMs?: number;
		readonly meanGapMs: number;
		readonly table: readonly { readonly weight: number; readonly event: LiveEvent }[];
	};
}

/** One happening of an event: from `start` until `end`, in simulated ms. */
export interface Occurrence {
	readonly start: number;
	readonly end: number;
	readonly event: LiveEvent;
}

/** FNV-1a of the stream name, mixed with the seed, as the engine names its streams. */
function streamSeed(seed: number, name: string) {
	let hash = (0x811c9dc5 ^ seed) >>> 0;
	for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 0x01000193) >>> 0;
	return hash;
}

/**
 * Every occurrence of a timeline, worked out from the timeline and the seed alone. It keeps no state that a save
 * needs: a restored attempt asks the same questions and gets the same answers. Occurrences are listed in start
 * order and extended on demand, so an open-ended run can ask about any time.
 */
export class Schedule {
	private readonly list: Occurrence[] = [];
	/** Start of the next loop not yet listed. */
	private loop = 0;
	/** Random-draw state and the time of the next random event not yet listed. */
	private randomState: number;
	private nextRandom: number;
	/** Everything starting before this time is listed. */
	private horizon = 0;

	constructor(readonly timeline: Timeline, seed: number) {
		this.randomState = streamSeed(seed, 'events');
		const random = timeline.random;
		this.nextRandom = random && random.meanGapMs > 0 && random.table.length ? (random.afterMs ?? 0) + this.gap() : Infinity;
		if (timeline.loopMs !== undefined && !(timeline.loopMs > 0)) throw new RangeError('Invalid loop');
	}

	private draw() {
		this.randomState = nextRandomState(this.randomState);
		return this.randomState / 4294967296;
	}
	/** Exponential gaps, cut at a fifth and three times the mean so events neither bunch nor vanish. */
	private gap() {
		const mean = this.timeline.random!.meanGapMs;
		return Math.min(3 * mean, Math.max(mean / 5, -Math.log(1 - this.draw()) * mean));
	}
	private pick() {
		const table = this.timeline.random!.table;
		let total = 0;
		for (const row of table) total += row.weight;
		let roll = this.draw() * total;
		for (const row of table) if ((roll -= row.weight) < 0) return row.event;
		return table[table.length - 1].event;
	}

	/** Lists every occurrence that starts before `until`. */
	private extend(until: number) {
		if (until <= this.horizon) return;
		const { events, loopMs } = this.timeline;
		const fresh: Occurrence[] = [];
		const period = loopMs ?? Infinity;
		while (this.loop < until && this.loop !== Infinity) {
			for (const { at, event } of events) {
				const start = this.loop + at;
				fresh.push({ start, end: start + event.forMs, event });
			}
			this.loop = loopMs === undefined ? Infinity : this.loop + period;
		}
		while (this.nextRandom < until) {
			const event = this.pick();
			fresh.push({ start: this.nextRandom, end: this.nextRandom + event.forMs, event });
			this.nextRandom += this.gap();
		}
		this.horizon = until;
		if (!fresh.length) return;
		for (const o of fresh) this.list.push(o);
		this.list.sort((a, b) => a.start - b.start || a.end - b.end);
	}

	/** Drops occurrences over before `before`. Nothing asks about them again; the list stays bounded. */
	forget(before: number) {
		let write = 0;
		for (let i = 0; i < this.list.length; i++) if (this.list[i].end > before) this.list[write++] = this.list[i];
		this.list.length = write;
	}

	/** Occurrences in force at some moment of [from, until). Reuses `into`. */
	overlapping(from: number, until: number, into: Occurrence[] = []) {
		this.extend(until);
		into.length = 0;
		for (const o of this.list) {
			if (o.start >= until) break;
			if (o.end > from) into.push(o);
		}
		return into;
	}

	/** Occurrences that start in [from, until), for the event ticker. Reuses `into`. */
	starting(from: number, until: number, into: Occurrence[] = []) {
		this.extend(until);
		into.length = 0;
		for (const o of this.list) {
			if (o.start >= until) break;
			if (o.start >= from) into.push(o);
		}
		return into;
	}
}

/** What the ticker says about an event. */
export function describe(event: LiveEvent) {
	if (event.label) return event.label;
	if (event.kind === 'burst') return (event.cls ?? 'Traffic') + ' ×' + event.factor;
	if (event.kind === 'outage') return event.target + ' lost power';
	if (event.kind === 'loss') return 'Packets lost between ' + event.from + ' and ' + event.to;
	if (event.kind === 'reclaim') return 'Spot capacity reclaimed';
	return event.cls + ': everyone wants one key';
}
