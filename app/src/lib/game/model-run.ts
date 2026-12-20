import type { FloorState } from '../factory/floor-state';
import type { PlannedEvent, RunEvent } from '../factory/monitor';
import type { ClientView } from './resources/client';

/** A run without its own pace plays one interval every 250 real ms at 1×. */
const defaultStepRealMs = 250;
const defaultSpeeds: readonly number[] = [1, 2, 4];

// Time is expressed in simulated milliseconds. Rendering and playback speed are external.
export interface ScheduledAction<Action = string> { at: number; action: Action }
export interface RunEvidence {
	title: string;
	columns: readonly string[];
	rows: readonly (readonly string[])[];
	/** Customer observations at this sample, independent of the machine counters. */
	clients?: readonly ClientView[];
	issue?: string;
}
export interface RunVisual {
	label: string;
	detail: string;
	tiles?: readonly string[];
	transfers?: number;
	status?: 'good' | 'waiting' | 'missed';
}

/**
 * A model a host plays. The model owns its engine and its clock: the host says how far to play and reads what the
 * model shows. `advanceTo` is given times that never go back.
 */
export interface PlayableModel {
	readonly live?: object;
	readonly planned?: readonly PlannedEvent[];
	/** Partial readings while the scored report is still accumulating. */
	liveMetrics?(): Readonly<Record<string, number>>;
	/** Plays up to `ms` of the run. */
	advanceTo(ms: number): void;
	/** A timed action of the scenario comes due. It precedes everything else that happens at its moment. */
	apply?(action: string): void;
	metrics(): Readonly<Record<string, number>>;
	/** What happened since the last call, for the measurement's timeline. */
	events?(): readonly RunEvent[];
	evidence?(): readonly RunEvidence[];
	visuals?(): readonly RunVisual[];
	floor?(): FloorState;
	/** How fast the model's packets move, when its plan does not say: web models need a slow pace to be followed. */
	readonly timing?: { readonly pace: number; readonly speeds: readonly number[] };
}

/**
 * `advanceTo` for a model that plays a whole interval at a time: `play(time)` plays the interval that starts at
 * `time`, once the run is asked to go beyond that moment.
 */
export function byInterval(intervalMs: number, play: (time: number) => void): (ms: number) => void {
	let next = 0;
	return ms => {
		for (; next * intervalMs < ms; next++) play(next * intervalMs);
	};
}

/**
 * One play-through of a model: how long it lasts, the interval a host steps and samples it at, the scenario's
 * timed actions and how fast it plays. It has no engine: the model advances its own, and the run only says how far.
 */
export class ModelRun {
	get live() { return this.model.live; }
	private intervals = 0;
	private cursor = 0;
	readonly actions: readonly ScheduledAction[];
	/** Simulated ms played per real ms at 1×. */
	readonly pace: number;
	/** The speed multipliers the player can choose. */
	readonly speeds: readonly number[];
	constructor(private readonly model: PlayableModel, readonly interval: number, readonly duration: number,
		actions: readonly ScheduledAction[] = [], pace?: number, speeds: readonly number[] = defaultSpeeds) {
		this.pace = pace ?? model.timing?.pace ?? interval / defaultStepRealMs;
		this.speeds = pace === undefined && model.timing ? model.timing.speeds : speeds;
		if (!Number.isFinite(interval) || interval <= 0 || duration <= 0 || !Number.isSafeInteger(duration / interval))
			throw new Error('Invalid simulation interval');
		if (actions.some(event => !Number.isFinite(event.at) || event.at < 0 || event.at >= duration || !Number.isInteger(event.at / interval)))
			throw new Error('Event outside the simulation clock');
		// Actions of one moment keep the order the scenario lists them in.
		this.actions = [...actions].sort((a, b) => a.at - b.at);
	}
	/** How far the model has been played. */
	get time() { return this.intervals * this.interval; }
	get done() { return this.time >= this.duration; }
	advanceTo(at: number) {
		if (!Number.isSafeInteger(at / this.interval) || at < this.time || at > this.duration)
			throw new RangeError('Time outside the run or between workload intervals');
		while (this.time < at) {
			for (; this.cursor < this.actions.length && this.actions[this.cursor].at <= this.time; this.cursor++)
				this.model.apply?.(this.actions[this.cursor].action);
			this.intervals++;
			this.model.advanceTo(this.time);
		}
	}
	step() { if (!this.done) this.advanceTo(this.time + this.interval); }
	finish() { this.advanceTo(this.duration); }
	events() { return this.model.events?.() ?? []; }
	get planned() { return this.model.planned; }
	liveSnapshot() { return !this.done && this.model.liveMetrics ? this.model.liveMetrics() : this.snapshot(); }
	snapshot() { return structuredClone(this.model.metrics()); }
	evidence() { return this.model.evidence?.(); }
	visuals() { return this.model.visuals?.(); }
	floor() { return this.model.floor?.(); }
}
