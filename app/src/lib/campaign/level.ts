// A live level is data: a starting floor, the buildings the player may add, the traffic, the events, the money
// and the promises to keep. Its story (title, brief, hints) stays here and never reaches the engine: `setupOf`
// hands the engine everything else, so two levels with the same data run alike.
import type { BuildingType } from '../game/placeables/catalog';
import type { FloorRecord } from '../game/placeables/defs';
import type { RequestClass } from '../game/service/workload';
import type { Timeline } from '../game/live/timeline';
import type { Goal } from '../game/live/streak';
import type { MeterProfile } from '../game/live/meters';
import type { LiveSetup } from '../game/live/world';
import type { LiveFloorSetup } from '../game/live/live-floor';
import type { CoachStep } from '../ui/floor/coach';

export interface LiveLevel {
	readonly id: string;
	readonly title: string;
	readonly brief: string;
	/** Short steps the objectives panel lists under the brief. */
	readonly hints?: readonly string[];
	/** A step-by-step tutorial that points at each control in turn; when set, it replaces the hint list. */
	readonly coach?: readonly CoachStep[];
	readonly start: FloorRecord;
	/** Building types the player may place. Buildings on the starting floor can always be kept, tiered or removed. */
	readonly palette: readonly BuildingType[];
	readonly workload: readonly RequestClass[];
	readonly timeline: Timeline;
	readonly economy?: LiveSetup['economy'];
	readonly meters?: MeterProfile;
	readonly goals: readonly Goal[];
	/** How long every promise must hold at once, in simulated ms. */
	readonly holdMs: number;
	readonly sampleMs?: number;
	/** Sites on the deck that a timeline outage can take down whole. */
	readonly zones?: LiveSetup['zones'];
	/** The tables the floor's databases hold, and the customers who own their rows and judge what comes back. */
	readonly tables?: LiveFloorSetup['tables'];
	readonly users?: LiveFloorSetup['users'];
	/** Set when the level's floor answers by name and may have several public fibers. */
	readonly dns?: LiveSetup['dns'];
	/** How long a tier the autoscaler adds takes to come online. */
	readonly scaleWarmMs?: number;
	/** Whether the inspector offers autoscaling on server platforms. Like the palette, it decides what the player may build. */
	readonly autoscale?: boolean;
}

export interface LiveChapter {
	readonly id: string;
	readonly rank: 'New Grad' | 'Junior' | 'Senior' | 'Staff';
	readonly title: string;
	readonly premise: string;
	/** A guided chapter that teaches the controls; menus mark it with the graduation cap. */
	readonly tutorial?: boolean;
	readonly levels: readonly LiveLevel[];
}

/** The highest tier a building can be raised to. */
export const maxTier = 4;

/** What the engine runs for an attempt at `level`: everything but the story. */
export function setupOf(level: LiveLevel, seed: number): LiveFloorSetup {
	return {
		start: level.start, classes: level.workload, timeline: level.timeline, goals: level.goals, holdMs: level.holdMs,
		seed, sampleMs: level.sampleMs, economy: level.economy, meters: level.meters, zones: level.zones, dns: level.dns, scaleWarmMs: level.scaleWarmMs,
		tables: level.tables, users: level.users,
	};
}

/** A progress key for a level: chapter and level ids, never its position. */
export const levelKey = (chapter: LiveChapter, level: LiveLevel) => chapter.id + '/' + level.id;
