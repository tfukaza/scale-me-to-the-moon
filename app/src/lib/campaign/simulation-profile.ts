import { SimulationRun, type ScheduledAction, type SimulationComponent } from '../game/runtime';
import { webTiming } from '../game/pace';

export const defaultSimulationSeed = 7143;

export interface SimulationPlan {
	readonly component: SimulationComponent<string>;
	readonly interval: number;
	readonly duration: number;
	readonly events?: readonly ScheduledAction<string>[];
	/** Simulated ms played per real ms at 1×. Defaults to one interval every 250 ms. */
	readonly pace?: number;
	/** The speed multipliers the player can choose. */
	readonly speeds?: readonly number[];
}

/** Web plans step in short slices and play slowly enough to follow one request (see `webTiming`). */
export const webInterval = webTiming.interval;
export const webPace = webTiming.pace;
export const webSpeeds = webTiming.speeds;

/** The profile binds scenario inputs to a simulator. Time and playback belong to SimulationRun. */
export interface SimulationProfile<Input> {
	readonly defaultSeed?: number;
	prepare(input: Input, seed: number): SimulationPlan;
}

export function startSimulation<Input>(profile: SimulationProfile<Input>, input: Input, seed = profile.defaultSeed ?? defaultSimulationSeed) {
	const { component, interval, duration, events, pace, speeds } = profile.prepare(input, seed);
	return new SimulationRun(component, interval, duration, events, pace, speeds);
}

export function missingPath(reason: string): SimulationComponent<string> {
	return {
		step() {},
		apply() {},
		metrics: () => ({}),
		evidence: () => [{ title: 'Delivery trace', columns: ['Outcome'], rows: [[reason]], issue: reason }],
	};
}
