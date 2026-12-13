import type { FloorState } from '../factory/floor-state';
/** A run without its own pace plays one interval every 250 real ms at 1×. */
const defaultStepRealMs = 250;
const defaultSpeeds: readonly number[] = [1, 2, 4];
import { createWorld, type SimulationWorld } from './world';
import { Engine } from './engine/engine';

/** Scale between the animated storage clock and reported latency. */
export const DISPLAY_TIME_SCALE = 100;

type IntervalEvent = { phase: 'start' | 'end'; delta: number };
type IntervalSystem = (time: number, delta: number) => void;

/** Drive installed equipment from the world clock. Existing workloads declare their time unit. */
export class IntervalSystems {
	private readonly systems = { start: [] as IntervalSystem[], end: [] as IntervalSystem[] };
	private readonly world: SimulationWorld<null, IntervalEvent, null>;
	constructor(private readonly millisecondsPerUnit: number, saved?: { time: number }) {
		if (!(millisecondsPerUnit > 0) || !Number.isFinite(millisecondsPerUnit)) throw new RangeError('Invalid time unit');
		this.world = createWorld<null, IntervalEvent, null>({
			initial: () => null,
			handle: (_, event, world) => {
				const time = world.timeMs / millisecondsPerUnit;
				if (saved) saved.time = time;
				for (const system of this.systems[event.phase]) system(time, event.delta);
			},
			view: () => null,
		}, 7143);
		if (saved) this.world.advanceTo(saved.time * millisecondsPerUnit);
	}
	get time() { return this.world.timeMs / this.millisecondsPerUnit; }
	install(system: IntervalSystem, phase: 'start' | 'end' = 'start') { this.systems[phase].push(system); }
	advance(delta: number) {
		if (!Number.isFinite(delta) || delta < 0) throw new RangeError('Invalid simulated duration');
		const end = this.world.timeMs + delta * this.millisecondsPerUnit;
		if (this.systems.start.length) this.world.apply({ phase: 'start', delta });
		this.world.schedule(end, { phase: 'end', delta }, 'sample');
		this.world.advanceTo(end);
	}
}

// Time is expressed in simulated milliseconds. Rendering and playback speed are external.
export interface ScheduledAction<Action> { at: number; action: Action }
export interface RunEvidence {
	title: string;
	columns: readonly string[];
	rows: readonly (readonly string[])[];
	issue?: string;
}
export interface RunVisual {
	label: string;
	detail: string;
	tiles?: readonly string[];
	transfers?: number;
	status?: 'good' | 'waiting' | 'missed';
}
export interface SimulationComponent<Action> {
	events?(): readonly import('../measure/run').RunEvent[];
	practice?(role: string, count: 1 | 5): readonly string[];
	roles?: readonly string[];
	step(time: number): void;
	apply(action: Action): void;
	metrics(): Readonly<Record<string, number>>;
	evidence?(): readonly RunEvidence[];
	visuals?(): readonly RunVisual[];
	floor?(): FloorState;
	/** How fast the model's packets move, when its plan does not say: web models need a slow pace to be followed. */
	readonly timing?: { readonly pace: number; readonly speeds: readonly number[] };
}

/**
 * Hosts a component that is stepped once per interval on the shared engine clock: each interval's opening is one
 * step, and scheduled actions precede the step of their moment. A model that schedules its own events runs on an
 * `Engine` directly and needs no stepping.
 */
export class SimulationRun<Action> {
	private readonly engine: Engine<{ action: Action }>;
	get time() { return this.engine.now; }
	/** Simulated ms played per real ms at 1×. */
	readonly pace: number;
	/** The speed multipliers the player can choose. */
	readonly speeds: readonly number[];
	constructor(private readonly component: SimulationComponent<Action>, readonly interval: number,
		readonly duration: number, events: readonly ScheduledAction<Action>[] = [], pace?: number,
		speeds: readonly number[] = defaultSpeeds) {
		this.pace = pace ?? component.timing?.pace ?? interval / defaultStepRealMs;
		this.speeds = pace === undefined && component.timing ? component.timing.speeds : speeds;
		if (!Number.isFinite(interval) || interval <= 0 || duration <= 0 || !Number.isSafeInteger(duration / interval))
			throw new Error('Invalid simulation interval');
		if (events.some(event => !Number.isFinite(event.at) || event.at < 0 || event.at >= duration || !Number.isInteger(event.at / interval)))
			throw new Error('Event outside the simulation clock');
		this.engine = new Engine<{ action: Action }>({
			open: index => { component.step(index * interval); return undefined; },
			close() {},
			handle: (_, event) => component.apply(event.action),
		}, 7143, { intervalMs: interval, durationMs: duration,
			commands: events.map(event => ({ at: event.at, event: { action: event.action } })) });
	}
	get done() { return this.time >= this.duration; }
	advanceTo(at: number) {
		if (!Number.isSafeInteger(at / this.interval) || at < this.time || at > this.duration)
			throw new RangeError('Time outside the run or between workload intervals');
		this.engine.advanceTo(at);
	}
	step() { if (!this.done) this.advanceTo(this.time + this.interval); }
	finish() { this.advanceTo(this.duration); }
	events() { return this.component.events?.() ?? []; }
	get roles() { return this.component.roles ?? []; }
	practice(role: string, count: 1 | 5) { return this.component.practice?.(role, count) ?? []; }
	snapshot() { return structuredClone(this.component.metrics()); }
	evidence() { return this.component.evidence?.(); }
	visuals() { return this.component.visuals?.(); }
	floor() { return this.component.floor?.(); }
}
