import { ModelRun, type PlayableModel, type ScheduledAction } from '../game/model-run';
import { webTiming } from '../game/pace';

export const defaultSimulationSeed = 7143;

export interface RunTiming {
	readonly interval: number;
	readonly duration: number;
}
export interface SimulationPlan extends RunTiming {
	readonly model: PlayableModel;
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

/** The profile binds scenario inputs to a model. How long it runs and how fast it plays belong to the plan. */
export interface SimulationProfile<Input> {
	readonly defaultSeed?: number;
	prepare(input: Input, seed: number): SimulationPlan;
}

export function startSimulation<Input>(profile: SimulationProfile<Input>, input: Input, seed = profile.defaultSeed ?? defaultSimulationSeed) {
	const { model, interval, duration, events, pace, speeds } = profile.prepare(input, seed);
	return new ModelRun(model, interval, duration, events, pace, speeds);
}

/** A plan with nothing to play: the installation lacks the path the workload needs. */
export function missingPath(reason: string): PlayableModel {
	return {
		advanceTo() {},
		metrics: () => ({}),
		evidence: () => [{ title: 'Delivery trace', columns: ['Outcome'], rows: [[reason]], issue: reason }],
	};
}
