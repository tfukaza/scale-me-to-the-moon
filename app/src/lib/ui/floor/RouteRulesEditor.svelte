<script lang="ts">
	import type { RouteRule, RouteRules } from '$lib/game/resources/route-rules';
	import ConditionList from './ConditionList.svelte';

	/**
	 * A Router's rules, for a Router module, a Router building or a data router: round robin, or a list of rules, each
	 * a set of conditions and the outlets the requests that pass them go to, and where the rest go.
	 */
	let { routes, outlets, fields, sources, onchange }: {
		routes: RouteRules | undefined;
		/** The outlets a rule can send to: a module's numbered outlets, or the buildings a Router is cabled to. */
		outlets: readonly { id: string; label: string }[];
		/** The request fields a condition can test, and those it can compare with. */
		fields: readonly string[];
		sources: readonly string[];
		onchange: (next: RouteRules | undefined) => void;
	} = $props();

	const rules = $derived(routes?.rules ?? []);
	const otherwise = $derived(routes?.otherwise ?? []);
	const ruling = $derived(!!routes);

	function set(nextRules: readonly RouteRule[], nextOtherwise: readonly string[]) {
		onchange({ rules: nextRules, ...(nextOtherwise.length ? { otherwise: nextOtherwise } : {}) });
	}
	const toggled = (list: readonly string[], id: string) => list.includes(id) ? list.filter(x => x !== id) : [...list, id];
	const rule = (i: number, next: RouteRule) => set(rules.map((r, j) => (j === i ? next : r)), otherwise);
	const addRule = () => set([...rules, { when: fields.length ? [{ field: fields[0], op: '=', value: '' }] : [], to: outlets[0] ? [outlets[0].id] : [] }], otherwise);
</script>

<div class="routes">
	<div class="row" role="group" aria-label="Mode">
		<button type="button" data-ui="routes.round-robin" aria-pressed={!ruling} onclick={() => onchange(undefined)}>Round robin</button>
		<button type="button" data-ui="routes.rules" aria-pressed={ruling} onclick={() => (ruling ? undefined : addRule())}>Rules</button>
	</div>
	{#if ruling}
		{#each rules as r, i (i)}
			<fieldset class="rule" data-ui={'routes.rule.' + i}>
				<legend>Rule {i + 1} <button type="button" class="drop" aria-label="Remove rule" onclick={() => set(rules.filter((_, j) => j !== i), otherwise)}>×</button></legend>
				<ConditionList label={'Rule ' + (i + 1)} conditions={r.when} {fields} {sources} onchange={when => rule(i, { ...r, when })} />
				<div class="to" role="group" aria-label="Sends to">
					<span>→</span>
					{#each outlets as outlet (outlet.id)}
						<button type="button" aria-pressed={r.to.includes(outlet.id)} onclick={() => rule(i, { ...r, to: toggled(r.to, outlet.id) })}>{outlet.label}</button>
					{/each}
				</div>
			</fieldset>
		{/each}
		<button type="button" class="add" data-ui="routes.add" onclick={addRule}>+ Add rule</button>
		<div class="to" role="group" aria-label="Otherwise">
			<span>Otherwise</span>
			{#each outlets as outlet (outlet.id)}
				<button type="button" aria-pressed={otherwise.includes(outlet.id)} onclick={() => set(rules, toggled(otherwise, outlet.id))}>{outlet.label}</button>
			{/each}
		</div>
		<p>A request takes the first rule it passes, to its outlets in turn. {otherwise.length ? '' : 'The rest go to every outlet in turn.'}</p>
	{:else}
		<p>Each request goes to the next outlet in turn.</p>
	{/if}
</div>

<style>
	.routes { display: grid; gap: var(--ui-gap, 4px); }
	.row { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--ui-gap, 4px); }
	.rule { margin: 0; padding: 2px 4px 4px; border: 1px solid #808080; display: grid; gap: var(--ui-gap, 4px); }
	legend { padding: 0 4px; font-size: 11px; font-weight: bold; }
	.to { display: flex; flex-wrap: wrap; align-items: center; gap: 3px; font-size: 11px; }
	button { min-width: 0; padding: 2px 4px; font: 11px 'Space Mono', monospace; }
	button[aria-pressed='true'] { background: var(--desktop-title); color: white; }
	.drop { padding: 0 3px; }
	.add { justify-self: start; }
	p { margin: 2px 0 0; font-size: 11px; line-height: 1.35; }
</style>
