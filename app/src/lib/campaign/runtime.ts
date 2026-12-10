import { SimulationRun, type ScheduledAction } from '../game/runtime';
export { SimulationRun, type ScheduledAction, type SimulationComponent } from '../game/runtime';

export interface Dial {
	key: string;
	label: string;
	choices: readonly string[];
	help: string;
	defaultWhenMissing?: string;
	choiceLabels?: Readonly<Record<string, string>>;
	when?: { key: string; value: string };
}
export interface Target { metric: string; threshold: number; maximum?: boolean }
export type Settings = Record<string, string>;
export type Tier = 'New Grad' | 'Junior' | 'Mid-level' | 'Senior' | 'Staff';
export interface Mission {
	id: string; title: string; tier: Tier; objective: string; stack: readonly string[];
	dials: readonly Dial[]; targets: readonly Target[];
	observations?: readonly string[];
	resources?: readonly { href: string; label: string }[];
	gradingVersion?: number;
	measurementVersion?: number;
	events?: readonly ScheduledAction<string>[];
	start(settings: Settings, seed?: number): SimulationRun<string>;
}
export function initialSettings(mission: Mission): Settings {
	return Object.fromEntries(mission.dials.map(dial => [dial.key, dial.choices[0]]));
}
export function completeSettings(mission: Mission, settings: Settings): Settings {
	const completed = { ...settings };
	for (const dial of mission.dials) {
		if (completed[dial.key] === undefined && dial.defaultWhenMissing !== undefined)
			completed[dial.key] = dial.defaultWhenMissing;
	}
	return completed;
}

export function measure(mission: Mission, settings: Settings, seed?: number) {
	settings = completeSettings(mission, settings);
	for (const dial of mission.dials)
		if (!dial.choices.includes(settings[dial.key])) throw new Error('Invalid setting for ' + dial.label);
	const run = mission.start(settings, seed);
	run.finish();
	return score(mission, run);
}
export function score(mission: Mission, run: SimulationRun<string>) {
	const metrics = run.snapshot();
	return { metrics, evidence: run.evidence(), elapsed: run.time, passed: mission.targets.every(target => Number.isFinite(metrics[target.metric])
		&& (target.maximum ? metrics[target.metric] <= target.threshold : metrics[target.metric] >= target.threshold)) };
}

export interface RunCheckpoint {
	mission: string;
	version: number;
	settings: Settings;
	elapsed: number;
	seed?: number;
}
export function checkpointRun(mission: Mission, settings: Settings, run: SimulationRun<string>, seed?: number): RunCheckpoint {
	return { mission: mission.id, version: mission.measurementVersion ?? mission.gradingVersion ?? 1,
		settings: { ...settings }, elapsed: run.time, ...(seed === undefined ? {} : { seed }) };
}

/** Finite missions have a bounded workload and a deterministic design and command schedule.
 * Replaying to the saved boundary restores both pending requests and the component internals. */
export function readRunCheckpoint(mission: Mission, json: string) {
	let saved: RunCheckpoint;
	try { saved = JSON.parse(json); } catch { return; }
	if (saved?.mission !== mission.id || saved.version !== (mission.measurementVersion ?? mission.gradingVersion ?? 1)
		|| !Number.isSafeInteger(saved.elapsed) || saved.elapsed < 0 || !saved.settings) return;
	const settings: Settings = {};
	const completed = completeSettings(mission, saved.settings);
	for (const dial of mission.dials) {
		const value = completed[dial.key];
		if (!dial.choices.includes(value)) return;
		settings[dial.key] = value;
	}
	if (saved.seed !== undefined && !Number.isSafeInteger(saved.seed)) return;
	const run = mission.start(settings, saved.seed);
	if (saved.elapsed > run.duration || saved.elapsed % run.interval !== 0) return;
	return { settings, run, seed: saved.seed, elapsed: saved.elapsed };
}

export function resumeRun(mission: Mission, json: string) {
	const saved = readRunCheckpoint(mission, json);
	if (!saved) return;
	saved.run.advanceTo(saved.elapsed);
	return saved;
}
