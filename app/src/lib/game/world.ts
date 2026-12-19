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

/** The queue is a stable min-heap. A busy interval can have thousands of
 * requests still to dispatch when each new network or CPU event is added. */
type Scheduled<E> = WorldEvent<E> & { order: number };
function compare<E>(a: Scheduled<E>, b: Scheduled<E>) {
	return a.at - b.at || priority[a.phase ?? 'delivery'] - priority[b.phase ?? 'delivery'] || a.order - b.order;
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
	private order = 0;
	private queue: Scheduled<E>[] = [];
	private state: Omit<WorldState<S, E>, 'events'>;

	constructor(private readonly definition: WorldDefinition<S, E, V>, state: WorldState<S, E>) {
		this.state = this.load(state);
	}

	private load({ events, ...state }: WorldState<S, E>) {
		// Saved events are already ordered. Their positions restore FIFO ties.
		this.queue = events.map((event, order) => ({ ...event, order }));
		this.order = events.length;
		return state;
	}

	get timeMs() { return this.state.timeMs; }
	get nextEventTime() { return this.queue[0]?.at; }
	get nextId() { return this.state.nextId; }
	get randomState() { return this.state.randomState; }
	/** Installed components share this state. Renderers consume snapshot(). */
	get data(): S { return this.state.data; }

	pendingEvents(): WorldEvent<E>[] {
		return this.queue.slice().sort(compare).map(({ order, ...event }) => event);
	}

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
		const events = this.queue;
		const order = this.order++;
		const event: Scheduled<E> = phase === 'delivery' ? { at, value, order } : { at, value, phase, order };
		let i = events.length;
		while (i) {
			const parent = (i - 1) >>> 1;
			if (compare(events[parent], event) <= 0) break;
			events[i] = events[parent];
			i = parent;
		}
		events[i] = event;
	}

	private take() {
		const events = this.queue;
		const event = events[0], tail = events.pop()!;
		if (!events.length) return event;
		let i = 0;
		while (2 * i + 1 < events.length) {
			let child = 2 * i + 1;
			if (child + 1 < events.length && compare(events[child + 1], events[child]) < 0) child++;
			if (compare(events[child], tail) >= 0) break;
			events[i] = events[child];
			i = child;
		}
		events[i] = tail;
		return event;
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
		const events = this.queue;
		try {
			while (events.length) {
				const next = events[0];
				if (next.at > until || (!inclusive && next.at === until && next.phase !== 'boundary')) break;
				const event = this.take();
				this.state.timeMs = event.at;
				this.activePhase = event.phase ?? 'delivery';
				this.definition.handle(this.state.data, event.value, this);
			}
			this.state.timeMs = until;
		} finally {
			this.activePhase = undefined;
			this.advancing = false;
		}
	}

	snapshot(): V { return structuredClone(this.definition.view(this.state.data)); }

	checkpoint(): WorldState<S, E> {
		if (this.advancing) throw new Error('Checkpoint requires a settled world');
		return structuredClone({ ...this.state, events: this.pendingEvents() });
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
		this.state = this.load(structuredClone(checkpoint));
	}
}

export function createWorld<S, E, V>(definition: WorldDefinition<S, E, V>, seed: number) {
	return new SimulationWorld(definition, {
		data: definition.initial(), timeMs: 0, nextId: 1, randomState: seed >>> 0, events: [],
	});
}
