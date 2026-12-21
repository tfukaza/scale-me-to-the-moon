// Where a Router sends a request: the conditions a player sets on each outlet of a Router module, a Router building
// or a data router. One shape and one evaluator for all of them. Plain data a module's or building's config holds.
import { holds, type Condition, type RequestValues } from './statement';

/**
 * A Router's rules: for each outlet, by name, the conditions a request must all pass to leave by it. An outlet is
 * named by its number ('1', '2', ...) at a Router module and by the building's id at a Router building.
 *
 * A request goes, in turn, to the outlets whose conditions it passes: two outlets with the same conditions share
 * those requests round robin. A request that passes no outlet's conditions is the rest: it goes, in turn, to the
 * outlets with no conditions. So a Router with no conditions at all is round robin.
 */
export type RouteRules = Readonly<Record<string, readonly Condition[]>>;

const own = (routes: RouteRules | undefined, outlet: string) => routes && Object.hasOwn(routes, outlet) ? routes[outlet] : undefined;
const passes = (when: readonly Condition[], fields: RequestValues) => when.every(c => holds(c, fields, fields));

/**
 * True when a request with `fields` passes the conditions of one of the Router's outlets: it is that outlet's, and
 * never the rest's, even when the outlet cannot take it now. `exists` says which names are outlets the Router has;
 * conditions left on any other name are ignored.
 */
export function claimed(routes: RouteRules | undefined, fields: RequestValues, exists: (outlet: string) => boolean) {
	for (const outlet in routes) {
		const when = own(routes, outlet);
		if (when?.length && exists(outlet) && passes(when, fields)) return true;
	}
	return false;
}

/** True when `outlet` may take a request with `fields`: a claimed request passes its conditions, the rest finds it with none. */
export function takes(routes: RouteRules | undefined, outlet: string, fields: RequestValues, isClaimed: boolean) {
	const when = own(routes, outlet);
	return isClaimed ? !!when?.length && passes(when, fields) : !when?.length;
}

/**
 * The candidate a request with `fields` goes to: in turn by `cursor` among those that may take it. Undefined when none
 * of the candidates may. `outlets` are all the Router's outlets, when some of them are not candidates now. Allocates nothing.
 */
export function routed<T extends { readonly id: string }>(candidates: readonly T[], routes: RouteRules | undefined, fields: RequestValues, cursor: number,
	outlets: readonly { readonly id: string }[] = candidates): T | undefined {
	const isClaimed = claimed(routes, fields, name => outlets.some(o => o.id === name));
	let count = 0;
	for (const c of candidates) if (takes(routes, c.id, fields, isClaimed)) count++;
	if (!count) return undefined;
	let index = cursor % count;
	for (const c of candidates) if (takes(routes, c.id, fields, isClaimed) && index-- === 0) return c;
}

/** True when a Router has a condition on any outlet. */
export function ruled(routes: RouteRules | undefined) {
	for (const outlet in routes) if (own(routes, outlet)?.length) return true;
	return false;
}
