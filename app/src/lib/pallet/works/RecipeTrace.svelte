<script lang="ts">
	import type { ModelTray } from '../../game/packet-mark';
	import RecipeIcon from './RecipeIcon.svelte';

	let { plan, saved }: { plan: NonNullable<ModelTray['recipe']>; saved: boolean } = $props();
	const sample = $derived(plan.editModel ?? 0);
</script>

<div class="change">
	{saved ? 'Saved' : 'Replace'}
	{#each plan.changes as kind, i}
		{#if i}+{/if}
		<span title={kind} role="img" aria-label={kind}><RecipeIcon {sample} {kind} /></span>
	{/each}
	{#if saved}
		{#if plan.engineWrites}
			+ <span role="img" aria-label={plan.engineWrites + ' engine rows'}
				>{plan.engineWrites}<RecipeIcon {sample} kind="engine" /></span
			>
		{/if}
		{#if plan.productWrites}
			+ <span role="img" aria-label={plan.productWrites + ' rocket rows'}
				>{plan.productWrites}<RecipeIcon {sample} kind="rocket" /></span
			>
		{/if}
		<small>{plan.reads} {plan.reads === 1 ? 'row' : 'rows'} / rocket</small>
	{:else}
		→ <span role="img" aria-label={plan.affected + ' rockets'}
			>{plan.affected}<RecipeIcon {sample} kind="rocket" /></span
		>
	{/if}
</div>

<style>
	.change,
	span {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.change {
		flex-wrap: wrap;
		color: #c4d6df;
		font: var(--game-label);
		padding-inline: 6px;
	}
	small {
		margin-left: auto;
		color: var(--lunar-mint);
		font: inherit;
	}
</style>
