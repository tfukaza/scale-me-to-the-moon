import type { Board, Kind, Machine } from '../topology';
import type { MountNames, TrafficView } from '../../game/traffic';
import { cacheLifetimeLabel, cacheLifetimes } from '../cache-policy';

export interface FloorStat {
	label: string;
	value: string | number;
	unit?: string;
}

export type FloorSetting =
	| { label: string; detail?: string; kind: 'choice'; control?: 'cache-ttl'; value: string; choices: { value: string; label: string }[]; disabled?: boolean; change: (value: string) => void }
	| { label: string; detail?: string; kind: 'action'; disabled?: boolean; run: () => void };

export const choice = (
	label: string, value: string | number, choices: (string | number)[], change: (value: string) => void, detail?: string,
): FloorSetting => ({
	label, kind: 'choice', value: String(value), detail,
	choices: choices.map(item => ({ value: String(item), label: String(item) })), change,
});
export const action = (label: string, run: () => void, disabled = false): FloorSetting => ({ label, kind: 'action', run, disabled });
export function cacheLifetimeChoice(value: number, change: (seconds: number) => void, options = cacheLifetimes): FloorSetting {
	return {
		kind: 'choice', control: 'cache-ttl', label: 'TTL for new entries (s)', value: String(value),
		choices: options.map(seconds => ({ value: String(seconds), label: cacheLifetimeLabel(seconds) })),
		change: value => change(Number(value)),
	};
}

export interface FloorView {
	stats: FloorStat[];
	brief: string;
	detail?: string;
	settings: FloorSetting[];
}

export interface FloorTrial {
	readonly board: Board;
	readonly time: number;
	/** The trial's clock in ms. A second of it lasts a second on the floor that hosts it. */
	readonly now: number;
	readonly done: boolean;
	readonly palette?: readonly Kind[];
	readonly flow: ReadonlyMap<string, number>;
	readonly replyFlow?: ReadonlyMap<string, number>;
	/** Every packet of the trial on its own clock, for the floor that hosts it to play. */
	readonly traffic?: TrafficView;
	/** How that record reads on `board`, when the model names its machines differently. */
	readonly trafficNames?: MountNames;
	readonly downLink?: string | null;
	queue(node: Machine): number;
	condition(id: string): string;
	/**
	 * Plays the trial up to `ms` on its clock, in slices of any size: the size of the slices changes no outcome.
	 * A trial that is done stays where it is.
	 */
	advanceTo(ms: number): void;
	view(): FloorView;
	results?(): FloorStat[];
	inspect(node: Machine): FloorView;
	/** Recreate runtime state for the same seeded workload, optionally retaining the player design. */
	replay(keep: boolean): FloorTrial;
}

export const noFlow: ReadonlyMap<string, number> = new Map();
const second = 1000;
/** Plays `trial` to the end of the second its clock stands in, and through whole seconds after it: `seconds` in all. */
export function playSeconds(trial: Pick<FloorTrial, 'now' | 'advanceTo'>, seconds = 1) {
	for (let i = 0; i < seconds; i++) trial.advanceTo((Math.floor(trial.now / second) + 1) * second);
}
/**
 * For a trial whose model plays a whole interval at a time: each interval is played as the clock enters it, so its
 * packets are on record before the floor shows them. `reached()` is the model's own clock in ms and `step()` plays
 * its next interval. Returns the trial's clock: `ms`, or where the model stopped for good.
 */
export function playIntervals(ms: number, reached: () => number, step: () => void): number {
	let at = reached();
	while (at < ms) {
		step();
		const next = reached();
		if (next <= at) return at;
		at = next;
	}
	return ms;
}
/**
 * Plays a model up to `ms`, stopping at the end of every second on the way. `opening` runs as the clock enters a
 * second and `closed` as it reaches the end of one, so readings a trial takes once a second are the same whatever
 * the size of the slices it is played in. `play(until)` moves the model's own clock to `until`.
 */
export function playBySecond(
	clock: { readonly now: number }, ms: number, play: (until: number) => void, closed?: () => void, opening?: () => void,
) {
	while (clock.now < ms) {
		const from = clock.now;
		if (opening && from % second === 0) opening();
		play(Math.min(ms, (Math.floor(from / second) + 1) * second));
		// A model that is done, or has not been started, stays where it is.
		if (clock.now <= from) return;
		if (closed && clock.now % second === 0) closed();
	}
}
export function panel(brief: string, stats: FloorStat[] = [], settings: FloorSetting[] = [], detail?: string): FloorView {
	return { brief, stats, settings, detail };
}
