// Where a Router sends a request: the rules a player sets on a Router module, a Router building or a data router.
// One rule type and one evaluator for all of them. Plain data a module's or building's config holds.
import { holds, type Condition, type RequestValues } from './statement';

/** Requests that pass every condition of `when` go to the outlets of `to`, in turn. An empty `when` takes every request. */
export interface RouteRule {
	readonly when: readonly Condition[];
	/** Outlets by name: a building's id at a Router building, an outlet's number ('1', '2', ...) at a Router module. */
	readonly to: readonly string[];
}

/**
 * A Router's rules. A request takes the first rule it passes; one that passes none goes to `otherwise`, or, with no
 * `otherwise`, to every outlet in turn. No rules at all is round robin.
 */
export interface RouteRules {
	readonly rules?: readonly RouteRule[];
	readonly otherwise?: readonly string[];
}

/** The outlets a request with `fields` may take, or undefined for every outlet. */
export function outletsFor(routes: RouteRules | undefined, fields: RequestValues): readonly string[] | undefined {
	for (const rule of routes?.rules ?? []) if (rule.when.every(c => holds(c, fields, fields))) return rule.to;
	return routes?.otherwise;
}

/**
 * The candidate a request with `fields` goes to: in turn by `cursor` among those its rule allows, or among all of
 * them. Undefined when its rule allows none of the candidates. Allocates nothing.
 */
export function routed<T extends { readonly id: string }>(candidates: readonly T[], routes: RouteRules | undefined, fields: RequestValues, cursor: number): T | undefined {
	const allowed = outletsFor(routes, fields);
	if (!allowed) return candidates.length ? candidates[cursor % candidates.length] : undefined;
	let count = 0;
	for (const c of candidates) if (allowed.includes(c.id)) count++;
	if (!count) return undefined;
	let index = cursor % count;
	for (const c of candidates) if (allowed.includes(c.id) && index-- === 0) return c;
}

/** True when a Router has rules of any kind. */
export const ruled = (routes: RouteRules | undefined) => !!routes && (!!routes.rules?.length || !!routes.otherwise?.length);
