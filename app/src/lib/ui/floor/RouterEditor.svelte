<script lang="ts">
	import type { Condition } from '$lib/game/resources/statement';
	import type { RouteRules } from '$lib/game/resources/route-rules';
	import ConditionList from './ConditionList.svelte';

	/**
	 * A Router's rules, for a Router module, a Router building or a data router: one row per outlet, with the
	 * conditions a request must pass to leave by it. An outlet with none takes the rest.
	 */
	let { routes, outlets, fields, sources, values, onchange }: {
		routes: RouteRules | undefined;
		/** The Router's outlets: a module's numbered outlets, or the buildings a Router is cabled to. `off` marks one that cannot take a request now. */
		outlets: readonly { id: string; label: string; off?: string }[];
		/** The request fields a condition can test, and those it can compare with. */
		fields: readonly string[];
		sources: readonly string[];
		/** The values worth offering for a field. */
		values?: (field: string) => readonly string[];
		onchange: (next: RouteRules | undefined) => void;
	} = $props();

	/** Sets one outlet's conditions. Conditions left on an outlet the Router no longer has are dropped. */
	function set(id: string, when: readonly Condition[]) {
		const next: Record<string, readonly Condition[]> = {};
		for (const outlet of outlets) {
			const kept = outlet.id === id ? when : routes?.[outlet.id];
			if (kept?.length) next[outlet.id] = kept;
		}
		onchange(Object.keys(next).length ? next : undefined);
	}
</script>

<ul class="outlets">
	{#each outlets as outlet (outlet.id)}
		<li class="outlet" class:off={!!outlet.off} data-ui={'routes.outlet.' + outlet.id} title={outlet.off}>
			<span class="badge">{outlet.label}</span>
			<ConditionList label={'Outlet ' + outlet.label} conditions={routes?.[outlet.id] ?? []} {fields} {sources} {values} empty="the rest"
				onchange={when => set(outlet.id, when)} />
		</li>
	{/each}
</ul>

<style>
	.outlets { display: grid; gap: var(--ui-gap, 4px); margin: 0; padding: 0; list-style: none; }
	.outlet { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px; align-items: start; padding: 4px; border: 1px solid #808080; }
	.outlet.off { opacity: 0.55; }
	.badge { min-width: 3.2em; padding: 2px 6px; text-align: center; font: bold 13px 'Space Mono', monospace; color: white; background: var(--desktop-title); }
</style>
