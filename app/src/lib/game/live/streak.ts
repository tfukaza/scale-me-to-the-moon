import type { MeterId } from './meters';

/**
 * One promise of a level: meter `meter` stays at least `atLeast` and/or at most `atMost`. A `once` promise is a
 * milestone, such as banking $500: it is kept for good from the first sample that reaches it.
 */
export interface Goal {
	readonly meter: MeterId;
	readonly atLeast?: number;
	readonly atMost?: number;
	readonly once?: boolean;
}

/** Whether `value` keeps `goal`. A meter with nothing to read keeps no promise. */
export function holds(goal: Goal, value: number | null) {
	if (value === null || !Number.isFinite(value)) return false;
	if (goal.atLeast !== undefined && value < goal.atLeast) return false;
	if (goal.atMost !== undefined && value > goal.atMost) return false;
	return true;
}

export interface StreakSave { held: number; best: number; wonAt: number | null; reached: boolean[] }

/**
 * The level's one clock of success: it counts up while every promise holds and drops to zero the moment one
 * breaks. The level is won when it reaches `holdMs`. It reads meters only, so moving a threshold changes the
 * verdict and never the service.
 */
export class Streak {
	/** How long every promise has held without a break, in simulated ms. */
	held = 0;
	best = 0;
	/** When the streak first reached `holdMs`. The service keeps running afterwards. */
	wonAt: number | null = null;
	private reached: boolean[];

	constructor(readonly goals: readonly Goal[], readonly holdMs: number) {
		if (!(holdMs >= 0)) throw new RangeError('Invalid hold');
		this.reached = goals.map(() => false);
	}

	/** A sample of `sampleMs` closed at `at` with these readings. */
	sample(at: number, sampleMs: number, read: (meter: MeterId) => number | null) {
		let all = true;
		for (let i = 0; i < this.goals.length; i++) {
			const goal = this.goals[i];
			const kept = holds(goal, read(goal.meter));
			if (goal.once) { if (kept) this.reached[i] = true; }
			else if (!kept) all = false;
		}
		this.held = all ? this.held + sampleMs : 0;
		this.best = Math.max(this.best, this.held);
		if (this.wonAt === null && this.held >= this.holdMs && this.reached.every((r, i) => r || !this.goals[i].once)) this.wonAt = at;
	}

	/** Whether milestone `i` has been reached. Always true for a promise that is not a milestone. */
	reachedGoal(i: number) { return !this.goals[i].once || this.reached[i]; }

	save(): StreakSave { return { held: this.held, best: this.best, wonAt: this.wonAt, reached: [...this.reached] }; }
	restore(s: StreakSave) {
		if (s.reached.length !== this.goals.length) throw new Error('Invalid saved streak');
		this.held = s.held; this.best = s.best; this.wonAt = s.wonAt; this.reached = [...s.reached];
	}
}
