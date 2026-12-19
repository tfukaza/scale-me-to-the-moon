import { createWorld, nextRandomState, type Phase, type SimulationWorld, type WorldEvent } from '../world';
import { Traffic } from '../traffic';
import { LinkLosses, type LinkLoss } from './link-loss';

/**
 * What runs on an engine. The engine owns the clock, the event queue, ids, random draws and the packet record.
 * A model says what happens at each moment of it.
 */
export interface Model<E, C = undefined> {
	/** Interval `index` begins: plan its arrivals and read the installation. What it returns is handed to `close`. */
	open(index: number): C;
	/** Interval `index` ends: sample its statistics. This runs before anything else that happens at that time. */
	close(index: number, carried: C): void;
	/** A scheduled event comes due at `at`. */
	handle(at: number, event: E): void;
}

export interface EngineOptions<E> {
	/** How long a statistics interval lasts. A simulated second unless set. */
	readonly intervalMs?: number;
	/** How long a graded run lasts. An open-ended floor has none. */
	readonly durationMs?: number;
	readonly linkLoss?: readonly LinkLoss[];
	/** Commands known before the run starts, such as a scripted fault. At equal times they precede an interval's opening. */
	readonly commands?: readonly { readonly at: number; readonly event: E }[];
}

/** The two ends of an interval, as events of the same queue as everything else. */
type Tick<C> = { readonly clock: 'open' } | { readonly clock: 'close'; readonly index: number; readonly carried: C };

export interface EngineSave<E, C> {
	now: number;
	nextId: number;
	nextMessageId?: number;
	random: number;
	streams?: [string, number][];
	events: WorldEvent<E | Tick<C>>[];
}

function isTick<E extends object, C>(event: E | Tick<C>): event is Tick<C> {
	return 'clock' in event;
}

/** FNV-1a over the name, mixed with the seed, so each named stream starts somewhere of its own. */
function streamSeed(seed: number, name: string) {
	let hash = (0x811c9dc5 ^ seed) >>> 0;
	for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 0x01000193) >>> 0;
	return hash;
}

/**
 * The one clock every model runs on. Time moves by `advanceTo(ms)` at any granularity: an interval opens and
 * closes as two events of the queue, so stopping inside one changes no outcome. Stopping exactly at the end of
 * an interval leaves it closed and the next one not begun, so a command applied there precedes the next opening's
 * arrivals. `S` is the plain state a model keeps per machine, keyed by machine id.
 */
export class Engine<E extends object, C = undefined, S = unknown> {
	/** Every packet movement of the run, for the floor to play back. */
	readonly traffic = new Traffic();
	readonly linkLoss: LinkLosses;
	readonly intervalMs: number;
	readonly durationMs?: number;
	private readonly world: SimulationWorld<Map<string, S>, E | Tick<C>, number>;
	private readonly streams = new Map<string, number>();
	private closedCount = 0;
	private begun = false;

	constructor(private readonly model: Model<E, C>, private readonly seed: number, options: EngineOptions<E> = {}) {
		this.intervalMs = options.intervalMs ?? 1000;
		this.durationMs = options.durationMs;
		this.linkLoss = new LinkLosses(options.linkLoss ?? [], name => this.stream(name));
		if (!(this.intervalMs > 0) || !Number.isFinite(this.intervalMs)) throw new RangeError('Invalid interval');
		if (this.durationMs !== undefined && !(this.durationMs > 0)) throw new RangeError('Invalid duration');
		this.world = createWorld<Map<string, S>, E | Tick<C>, number>({
			initial: () => new Map(),
			handle: (_, event, world) => {
				if (!isTick(event)) return this.model.handle(world.timeMs, event);
				if (event.clock === 'open') return this.open();
				this.close(event.index, event.carried);
			},
			view: states => states.size,
		}, seed);
		for (const { at, event } of options.commands ?? []) this.world.apply(event, at);
		this.world.apply({ clock: 'open' });
	}

	private open() {
		const index = this.interval;
		this.begun = true;
		const carried = this.model.open(index);
		this.world.schedule((index + 1) * this.intervalMs, { clock: 'close', index, carried }, 'boundary');
	}
	private close(index: number, carried: C) {
		this.traffic.advance((index + 1) * this.intervalMs);
		this.model.close(index, carried);
		this.closedCount++;
		this.begun = false;
		this.world.apply({ clock: 'open' });
	}

	/** The simulated clock in milliseconds. */
	get now() { return this.world.timeMs; }
	get nextEventTime() { return this.world.nextEventTime; }
	/** The interval the clock stands in. On a boundary this is the one about to begin. */
	get interval() { return Math.floor(this.world.timeMs / this.intervalMs); }
	/** Whether the interval the clock stands in has opened. It has not when the clock rests on a boundary. */
	get opened() { return this.begun; }
	/** How many intervals have closed since this engine was built or restored. */
	get closed() { return this.closedCount; }
	get done() { return this.durationMs !== undefined && this.world.timeMs >= this.durationMs; }
	/** Plain per-machine state, saved and restored with the run. */
	get states() { return this.world.data; }
	/** How many ids have been handed out. */
	get issued() { return this.world.nextId - 1; }

	allocateId() { return this.world.allocateId(); }
	/** The main random stream. */
	random() { return this.world.random(); }
	/** A random stream of its own, so adding a source of draws never shifts the draws of another. */
	stream(name: string) {
		return () => {
			const next = nextRandomState(this.streams.get(name) ?? streamSeed(this.seed, name));
			this.streams.set(name, next);
			return next / 4294967296;
		};
	}
	schedule(at: number, event: E, phase?: Phase) { this.world.schedule(at, event, phase); }
	/** Visits every event of the model still to come, e.g. to tell which requests are in flight. */
	eachPending(visit: (event: E) => void) {
		for (const { value } of this.world.pendingEvents()) if (!isTick(value)) visit(value);
	}
	/** A command takes effect at `at`, before the deliveries of that moment. */
	apply(command: E, at?: number) { this.world.apply(command, at); }

	/**
	 * Runs the simulation up to `until` ms, or to the end of the run if that comes first. An interval that ends
	 * exactly there is closed; the next has not begun. Returns how many intervals closed.
	 */
	advanceTo(until: number) {
		const stop = this.durationMs === undefined ? until : Math.min(until, this.durationMs);
		if (stop <= this.world.timeMs) return 0;
		const closed = this.closedCount;
		this.world.advanceBefore(stop);
		this.traffic.advance(stop);
		return this.closedCount - closed;
	}

	/** The clock, ids, draws and pending events. The model saves `states` and its own totals alongside. */
	checkpoint(): EngineSave<E, C> {
		return {
			now: this.world.timeMs, nextId: this.world.nextId, nextMessageId: this.traffic.nextMessageId, random: this.world.randomState,
			streams: [...this.streams], events: this.world.pendingEvents(),
		};
	}
	/** Continues a saved run. Throws when the save is not a valid one, leaving this engine as it was. */
	restore(saved: EngineSave<E, C>, states: Map<string, S>) {
		const events = [...saved.events];
		// A settled engine always has one end of an interval pending. A save without one was taken between two
		// intervals by a version that did not keep them in the queue: its next interval opens first.
		if (!events.some(({ value }) => isTick(value))) events.unshift({ at: saved.now, value: { clock: 'open' }, phase: 'command' });
		const streams = saved.streams ?? [];
		if (streams.some(([name, state]) => typeof name !== 'string' || !Number.isInteger(state) || state < 0 || state > 0xffffffff))
			throw new Error('Invalid saved random streams');
		this.world.restore({ timeMs: saved.now, nextId: saved.nextId, randomState: saved.random, events, data: states });
		this.traffic.restoreMessageIds(saved.nextMessageId);
		this.streams.clear();
		for (const [name, state] of streams) this.streams.set(name, state);
		this.begun = this.world.pendingEvents().some(({ value }) => isTick(value) && value.clock === 'close');
	}
}
