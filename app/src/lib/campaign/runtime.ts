import type { ModelRun, ScheduledAction } from '../game/model-run';
export type { ModelRun, PlayableModel, ScheduledAction } from '../game/model-run';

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
export type Tier = 'New Grad' | 'Junior' | 'Senior' | 'Staff';
export interface Mission {
	id: string; title: string; tier: Tier; objective: string; stack: readonly string[];
	dials: readonly Dial[]; targets: readonly Target[];
	observations?: readonly string[];
	resources?: readonly { href: string; label: string }[];
	mode?: 'live' | 'measure';
	gradingVersion?: number;
	measurementVersion?: number;
	events?: readonly ScheduledAction<string>[];
	start(settings: Settings, seed?: number): ModelRun;
}
