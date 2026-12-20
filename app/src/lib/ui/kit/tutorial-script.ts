// Tutorial scripts: ordered tooltip steps written as data, one JSON file per
// level. A step names a UI target by a stable name (never a CSS selector) and
// says when it applies with a small vocabulary of observable facts. The
// runner shows the first step that applies, so the tooltip follows the
// player's actual state, including going back a step.

/** A fact the game can observe about the bench. */
export type Condition =
	| string // a flag such as "picker-open", "ran", "passed", "roof-open"
	| { not: Condition }
	| { all: Condition[] }
	| { any: Condition[] }
	| { [fact: string]: string | number | boolean | string[] | Record<string, number> };

export interface Step {
	/** A target name from the game's registry, e.g. "tool.buildings" or "building.nodejs". */
	target?: string;
	text: string;
	/** The step applies only while this holds. */
	when?: Condition;
	/** The step is done once this holds. */
	until?: Condition;
	placement?: 'above' | 'below' | 'left' | 'right' | 'auto';
}

export interface GoalScript {
	goal: number;
	steps: Step[];
}

export interface TutorialScript {
	level: string;
	goals: GoalScript[];
}

/**
 * The facts a game exposes to scripts. Flags are booleans; keyed facts take
 * an argument from the script (a building type, a pair of types, a count).
 */
export interface Facts {
	flags: Record<string, boolean>;
	keyed: Record<string, (arg: unknown) => boolean>;
}

export interface Shown {
	text: string;
	target?: string;
	placement?: Step['placement'];
}

export function holds(c: Condition, facts: Facts): boolean {
	if (typeof c === 'string') {
		if (!(c in facts.flags)) throw new Error('Unknown tutorial flag "' + c + '"');
		return facts.flags[c];
	}
	if ('not' in c) return !holds(c.not as Condition, facts);
	if ('all' in c) return (c.all as Condition[]).every(x => holds(x, facts));
	if ('any' in c) return (c.any as Condition[]).some(x => holds(x, facts));
	return Object.entries(c).every(([fact, arg]) => {
		const test = facts.keyed[fact];
		if (!test) throw new Error('Unknown tutorial fact "' + fact + '"');
		return test(arg);
	});
}

/** The step to show now for one goal, or undefined when the script is silent. */
export function currentStep(script: TutorialScript, goal: number, facts: Facts): Shown | undefined {
	const steps = script.goals.find(g => g.goal === goal)?.steps;
	for (const step of steps ?? []) {
		if (step.when !== undefined && !holds(step.when, facts)) continue;
		if (step.until !== undefined && holds(step.until, facts)) continue;
		return { text: step.text, target: step.target, placement: step.placement };
	}
}

/**
 * Check a script against the vocabulary a game offers, so a typo fails at
 * load time instead of silently never advancing.
 */
export function validateScript(script: TutorialScript, flags: readonly string[], keyed: readonly string[], targets: (name: string) => boolean) {
	const problems: string[] = [];
	const visit = (c: Condition, where: string) => {
		if (typeof c === 'string') {
			if (!flags.includes(c)) problems.push(where + ': unknown flag "' + c + '"');
			return;
		}
		if ('not' in c) return visit(c.not as Condition, where);
		if ('all' in c || 'any' in c) {
			for (const x of ((c as { all?: Condition[]; any?: Condition[] }).all ?? (c as { any: Condition[] }).any)) visit(x, where);
			return;
		}
		for (const fact of Object.keys(c)) if (!keyed.includes(fact)) problems.push(where + ': unknown fact "' + fact + '"');
	};
	for (const g of script.goals) {
		g.steps.forEach((s, i) => {
			const where = script.level + ' goal ' + g.goal + ' step ' + (i + 1);
			if (s.when !== undefined) visit(s.when, where);
			if (s.until !== undefined) visit(s.until, where);
			if (s.target && !targets(s.target)) problems.push(where + ': unknown target "' + s.target + '"');
		});
	}
	return problems;
}
