// Routing rules a player sets on a forwarding building: for each key (an endpoint at a load balancer, a statement's
// verb at a data router) the buildings that key goes to. Plain data a building's config holds.

/** The buildings each key goes to. A key with no rule goes to every target in turn. */
export type Routes = Readonly<Record<string, readonly string[]>>;

/**
 * The target among `candidates` that a request with `key` goes to: in turn among those its rule names, or among all
 * of them when no rule names the key. Undefined when a rule names the key and none of its buildings is a candidate.
 * Allocates nothing.
 */
export function routed<T extends { readonly id: string }>(candidates: readonly T[], routes: Routes | undefined, key: string | undefined, cursor: number): T | undefined {
	const rule = key === undefined ? undefined : routes?.[key];
	if (!rule) return candidates.length ? candidates[cursor % candidates.length] : undefined;
	let count = 0;
	for (const c of candidates) if (rule.includes(c.id)) count++;
	if (!count) return undefined;
	let index = cursor % count;
	for (const c of candidates) if (rule.includes(c.id) && index-- === 0) return c;
}
