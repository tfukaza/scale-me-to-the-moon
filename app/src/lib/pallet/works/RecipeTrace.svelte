<script lang="ts">
	import type { ModelTray } from '../../game/packet-mark';
	import type { Receipt } from './types';
	import RecipeIcon from './RecipeIcon.svelte';

	let { plan, saved, revision, time }: {
		plan: NonNullable<ModelTray['recipe']>;
		saved: boolean;
		revision?: Receipt['revision'];
		time: number;
	} = $props();
	const sample = $derived(plan.editModel ?? 0);
	const preparing = $derived(plan.rebuilds && !saved && (!revision || time < (revision.queued ?? revision.write)));
</script>

<div class="change">
	{#if preparing}
		Press <span role="img" aria-label={plan.rebuilds + (plan.rebuilds === 1 ? ' engine' : ' engines')}>
			{plan.rebuilds}<RecipeIcon {sample} kind="engine" />
		</span> → Save
	{:else if revision}
		{time >= revision.committed ? 'Saved' : time >= revision.write ? 'Saving'
			: revision.queued !== undefined && time >= revision.queued ? 'Save queued' : 'Replace'}
	{:else}
		{saved ? 'Saved' : 'Replace'}
	{/if}
	{#each plan.changes as kind, i}
		{#if i}+{/if}
		<span title={kind} role="img" aria-label={kind}><RecipeIcon {sample} {kind} /></span>
	{/each}
	{#if revision}
		<small>
			{#if time >= revision.read && time >= revision.committed}
				{#if revision.read < revision.committed}
					First read {revision.read} → Save {revision.committed} ms
				{:else}
					Save {revision.committed} → First read {revision.read} ms
				{/if}
			{:else if time >= revision.read}
				First read {revision.read} ms
			{:else if time >= revision.sent}
				Orders sent · {revision.sent} ms
			{:else}
				Orders +{revision.delay} ms
			{/if}
		</small>
	{:else if saved}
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
	{:else if !preparing}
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
