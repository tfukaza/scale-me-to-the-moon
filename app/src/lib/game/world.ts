/**
 * All world timestamps are in simulated milliseconds. Events at the same phase and time are FIFO.
 *
 * A `boundary` event closes the interval that ends at its time, such as a simulated second: it runs before
 * everything else at that time, and `advanceBefore` includes it, so a caller that stops at a boundary finds the
 * interval already closed and the next one not yet begun.
 */
export type Phase = 'boundary' | 'command' | 'delivery' | 'deadline' | 'sample';
const priority: Record<Phase, number> = { boundary: 0, command: 1, delivery: 2, deadline: 3, sample: 4 };

export function nextRandomState(state: number) {
	return (Math.imul(state, 1664525) + 1013904223) >>> 0;
}

export interface WorldEvent<E> {
	at: number;
	value: E;
	phase?: Phase;
}

export interface WorldState<S, E> {
	timeMs: number;
	randomState: number;
	nextId: number;
	data: S;
	events: WorldEvent<E>[];
}

export interface EventScheduler<E> {
	schedule(at: number, event: E, phase?: Phase): void;
}

export interface WorldDefinition<S, E, V> {
	initial(): S;
	handle(state: S, event: E, world: SimulationWorld<S, E, V>): void;
	view(state: S): V;
}

export class SimulationWorld<S, E, V> {
	private activePhase?: Phase;
	private advancing = false;
	private head = 0;

	constructor(private readonly definition: WorldDefinition<S, E, V>, private state: WorldState<S, E>) {}

	get timeMs() { return this.state.timeMs; }
	get nextId() { return this.state.nextId; }
	get randomState() { return this.state.randomState; }
	/** Installed components share this state. Renderers consume snapshot(). */
	get data(): S { return this.state.data; }

	pendingEvents() { return this.state.events.slice(this.head); }

	random() {
		this.state.randomState = nextRandomState(this.state.randomState);
		return this.state.randomState / 4294967296;
	}

	allocateId() { return this.state.nextId++; }

	apply(command: E, at = this.timeMs) { this.schedule(at, command, 'command'); }

	schedule(at: number, value: E, phase: Phase = 'delivery') {
		if (!Number.isFinite(at) || at < this.timeMs) throw new RangeError('Event precedes the world clock');
		if (at === this.timeMs && this.activePhase && priority[phase] < priority[this.activePhase])
			throw new RangeError('Event precedes the active phase');
		const events = this.state.events;
		let lo = this.head, hi = events.length;
		while (lo < hi) {
			const mid = (lo + hi) >>> 1;
			const other = events[mid];
			if (other.at < at || (other.at === at && priority[other.phase ?? 'delivery'] <= priority[phase])) lo = mid + 1;
			else hi = mid;
		}
		const event: WorldEvent<E> = phase === 'delivery' ? { at, value } : { at, value, phase };
		if (lo === events.length) events.push(event);
		else events.splice(lo, 0, event);
	}

	advanceTo(until: number) { this.drain(until, true); }

	/**
	 * Stops before the commands and deliveries at `until`, so a caller can install the next interval's commands
	 * first. Boundary events at `until` do run: they belong to the interval that ends there.
	 */
	advanceBefore(until: number) { this.drain(until, false); }

	private drain(until: number, inclusive: boolean) {
		if (!Number.isFinite(until) || until < this.timeMs) throw new RangeError('Invalid world advance');
		if (this.advancing) throw new Error('World is already advancing');
		this.advancing = true;
		const events = this.state.events;
		try {
			while (this.head < events.length) {
				const next = events[this.head].at;
				if (next > until || (!inclusive && next === until && events[this.head].phase !== 'boundary')) break;
				const event = events[this.head++];
				this.state.timeMs = event.at;
				this.activePhase = event.phase ?? 'delivery';
				this.definition.handle(this.state.data, event.value, this);
			}
			this.state.timeMs = until;
		} finally {
			if (this.head === events.length) events.length = 0;
			else if (this.head) events.splice(0, this.head);
			this.head = 0;
			this.activePhase = undefined;
			this.advancing = false;
		}
	}

	snapshot(): V { return structuredClone(this.definition.view(this.state.data)); }

	checkpoint(): WorldState<S, E> {
		if (this.advancing) throw new Error('Checkpoint requires a settled world');
		return structuredClone(this.state);
	}

	restore(checkpoint: WorldState<S, E>) {
		if (this.advancing) throw new Error('Cannot restore while advancing');
		if (!Number.isFinite(checkpoint.timeMs) || checkpoint.timeMs < 0 ||
			!Number.isSafeInteger(checkpoint.nextId) || checkpoint.nextId < 1 ||
			!Number.isInteger(checkpoint.randomState) || checkpoint.randomState < 0 || checkpoint.randomState > 0xffffffff)
			throw new Error('Invalid world checkpoint');
		let at = checkpoint.timeMs, rank = -1;
		for (const event of checkpoint.events) {
			const phase = event.phase ?? 'delivery';
			if (!Object.hasOwn(priority, phase) || !Number.isFinite(event.at) || event.at < at ||
				(event.at === at && priority[phase] < rank)) throw new Error('Invalid saved event order');
			at = event.at;
			rank = priority[phase];
		}
		this.state = structuredClone(checkpoint);
	}
}

export function createWorld<S, E, V>(definition: WorldDefinition<S, E, V>, seed: number) {
	return new SimulationWorld(definition, {
		data: definition.initial(), timeMs: 0, nextId: 1, randomState: seed >>> 0, events: [],
	});
}
