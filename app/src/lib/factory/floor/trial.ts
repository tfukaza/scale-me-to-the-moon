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
	tick(): void;
	view(): FloorView;
	results?(): FloorStat[];
	inspect(node: Machine): FloorView;
	/** Recreate runtime state for the same seeded workload, optionally retaining the player design. */
	replay(keep: boolean): FloorTrial;
}

export const noFlow: ReadonlyMap<string, number> = new Map();
export function panel(brief: string, stats: FloorStat[] = [], settings: FloorSetting[] = [], detail?: string): FloorView {
	return { brief, stats, settings, detail };
}
