// The coach: a level's tutorial as data, one tip at a time. A step says what to do, which control it points at and
// when it is done, in a small vocabulary of facts the floor can observe. The runner shows the first step that is
// not done yet, so the tip follows the player's actual state, going back a step when they undo one. It only reads
// what the floor shows; it never advances the service.

/** A flag the floor can observe. `platform`: a server platform's window is open, with its modules. `settings`: it shows a fitted module's settings. */
export type CoachFlag = 'paused' | 'picker' | 'objectives' | 'won' | 'platform' | 'settings';

export type Condition =
	| CoachFlag
	| { not: Condition }
	| { any: readonly Condition[] }
	| { all: readonly Condition[] }
	/** The Buildings tool is placing this type. */
	| { placing: string }
	/** A building of this type stands on the floor. */
	| { built: string }
	/** A cable joins a building of each type, either way round. */
	| { wired: readonly [string, string] }
	/** A server platform has a module of this type (`in`, `read`, `turn`, `reply`, …). */
	| { fitted: string }
	/** At least `count` modules of `type` are fitted across the server platforms. */
	| { fittedCount: readonly [type: string, count: number] }
	/** A Call is set to a statement with this verb (`select`, `insert`, `apply`). */
	| { asks: string }
	/** A Router's rules send this endpoint somewhere of its own. */
	| { matches: string };

export interface CoachStep {
	readonly text: string;
	/** A control (`tool.buildings`, `tool.objectives`, `time.pause`, `picker.<type>`, `objectives.goals`) or `building.<type>` on the floor. */
	readonly target?: string;
	/** The step applies only while this holds. */
	readonly when?: Condition;
	/** The step is done once this holds. */
	readonly done: Condition;
}

/** What the floor shows right now. */
export interface CoachFacts {
	readonly flags: Readonly<Record<CoachFlag, boolean>>;
	readonly placing?: string;
	readonly built: ReadonlySet<string>;
	/** Each cable as its two building types joined by '|', both orders. */
	readonly wired: ReadonlySet<string>;
	/** Module types fitted on any server platform. */
	readonly fitted: ReadonlySet<string>;
	/** How many modules of each type are fitted. */
	readonly fittedCount: ReadonlyMap<string, number>;
	/** The verbs of the statements Queries are set to, and the endpoints Routers' rules send. */
	readonly asks: ReadonlySet<string>;
	readonly matches: ReadonlySet<string>;
}

export function holds(c: Condition, facts: CoachFacts): boolean {
	if (typeof c === 'string') return facts.flags[c];
	if ('not' in c) return !holds(c.not, facts);
	if ('any' in c) return c.any.some(x => holds(x, facts));
	if ('all' in c) return c.all.every(x => holds(x, facts));
	if ('placing' in c) return facts.placing === c.placing;
	if ('built' in c) return facts.built.has(c.built);
	if ('fitted' in c) return facts.fitted.has(c.fitted);
	if ('fittedCount' in c) return (facts.fittedCount.get(c.fittedCount[0]) ?? 0) >= c.fittedCount[1];
	if ('asks' in c) return facts.asks.has(c.asks);
	if ('matches' in c) return facts.matches.has(c.matches);
	return facts.wired.has(c.wired[0] + '|' + c.wired[1]);
}

/** The step to show now with its position, or undefined once every step is done. */
export function currentStep(steps: readonly CoachStep[], facts: CoachFacts): { step: CoachStep; index: number } | undefined {
	for (let index = 0; index < steps.length; index++) {
		const step = steps[index];
		if (step.when !== undefined && !holds(step.when, facts)) continue;
		if (holds(step.done, facts)) continue;
		return { step, index };
	}
}

const flags = new Set<string>(['paused', 'picker', 'objectives', 'won', 'platform', 'settings']);

/** Problems with a script: flags or targets the floor does not know, so a typo fails loudly instead of never advancing. */
export function validateCoach(steps: readonly CoachStep[], target: (name: string) => boolean): string[] {
	const problems: string[] = [];
	const visit = (c: Condition, where: string) => {
		if (typeof c === 'string') { if (!flags.has(c)) problems.push(where + ': unknown flag "' + c + '"'); return; }
		if ('not' in c) return visit(c.not, where);
		if ('any' in c) return c.any.forEach(x => visit(x, where));
		if ('all' in c) return c.all.forEach(x => visit(x, where));
	};
	steps.forEach((s, i) => {
		const where = 'coach step ' + (i + 1);
		if (s.when !== undefined) visit(s.when, where);
		visit(s.done, where);
		if (s.target && !target(s.target)) problems.push(where + ': unknown target "' + s.target + '"');
	});
	return problems;
}
