<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import MachineBadge from '$lib/factory/MachineBadge.svelte';
	import { destination } from './scenario';
	import type { RoofSize } from '../../game/resources/node-program';
	import type { chapterMatches } from './chapter-index';
	import type { Layout } from './construction';
	import type { Shift } from '$lib/pallet/works/catalog';
	import type { OrderCard } from '$lib/pallet/works/types';

	let {
		campaign,
		card,
		cleared,
		completed,
		groups,
		layouts,
		panel,
		previousShift,
		reusable,
		searching,
		shift,
		stored,
		unfinished,
		yard,
		dismiss,
		open,
		restart,
		targets,
		rank = $bindable(),
		search = $bindable(),
	}: {
		campaign: readonly Shift[];
		card: OrderCard;
		cleared: number;
		completed: string[];
		groups: ReturnType<typeof chapterMatches>;
		layouts: Map<string, Layout>;
		panel: 'chapters' | 'targets' | 'receipts' | 'clients' | 'result' | 'intro' | undefined;
		previousShift: Shift;
		reusable: readonly number[] | undefined;
		searching: boolean;
		shift: Shift;
		stored: boolean;
		unfinished: Shift | undefined;
		yard: { board: Shift } | undefined;
		dismiss: () => void;
		open: (s: Shift, advancing?: boolean) => void;
		restart: (pins?: readonly number[], sites?: Layout, size?: RoofSize | undefined) => void;
		targets: () => void;
		rank: string;
		search: string;
	} = $props();
	const yardGoals = $derived(campaign.filter(s => s.card.shipyard));
</script>

<GameWindow title="Scenarios" size="wide" icon="BookOpen" open={panel === 'chapters'} {dismiss} closeLabel="Close scenarios">
	{#if panel === 'chapters'}
		<section class="current-goal" aria-label="Current goal">
			<small>{shift.chapter + ' · Goal ' + card.goal + ' / ' + shift.total}</small>
			<h3>{shift.followup ?? card.title}</h3>
			{#if card.promise}<p class="promise">{card.promise}</p>{/if}
			<p>{card.brief}</p>
			<button onclick={targets}><PixelIcon name="Crosshair" size={16} />Goal details</button>
		</section>
		<div class="chapter-links">
			<p>{cleared} / {campaign.length} cleared · {stored ? 'Saved on this device' : 'This tab only'}</p>
			<a href="/">Main menu</a>
			{#if yardGoals.length}<button onclick={() => open(destination(yardGoals, completed))}>Sky prints · Staff</button>{/if}
			{#if unfinished}
				<button onclick={() => unfinished && open(unfinished, true)}>Next open goal →</button>
			{/if}
			{#if !yard && reusable}
				<button onclick={() => { dismiss(); restart(reusable, layouts.get(previousShift.key)); }}>Try prior build</button>
			{/if}
		</div>
		<div class="row ranks">
			{#each ['New Grad', 'Junior', 'Senior', 'Staff'] as tier}<button
					class:chosen={!searching && rank === tier}
					onclick={() => {
						search = '';
						rank = tier;
					}}>{tier}</button
				>{/each}
			<input
				type="search"
				aria-label="Find a scenario"
				placeholder="Goal or machine · all ranks"
				bind:value={search}
				onkeydown={(e) => {
					if (e.key === 'Enter' && !e.isComposing && searching && groups.length) {
						e.preventDefault();
						open(groups[0].shift);
					}
				}}
			/>
		</div>
		{#each groups as row}
			{@const target = searching ? row.shift : destination(row.goals, completed)}
			<div class="chapter scenario">
				<button class="destination" onclick={() => open(target)}>
					<MachineBadge kind="app" art={row.art} />
					<span>
						{searching ? target.rank + ' · ' : ''}{target.level}. {target.chapter}
						<small>{row.goals.every(g => completed.includes(g.key)) ? 'Cleared' : 'Goal ' + target.card.goal + '/' + target.total} · {target.card.title}</small>
					</span>
				</button>
				<nav aria-label={target.chapter}>
					{#each row.goals as g}
						<button
							data-shift={g.key}
							title={g.card.title}
							aria-label={g.card.title}
							class:chosen={(yard?.board ?? shift) === g}
							class:cleared={completed.includes(g.key)}
							class:matched={searching && target === g}
							onclick={() => open(g)}>{completed.includes(g.key) ? '✓' : g.card.goal}</button
						>
					{/each}
				</nav>
			</div>
		{:else}<p>No matching goals or machines.</p>{/each}
	{/if}
</GameWindow>

<style>
	p,
	h3 {
		margin: 0;
	}
	h3 {
		font: var(--game-title);
		color: var(--lunar-sand);
	}
	h3 {
		font-size: 18px;
		margin: 18px 0 8px;
	}
	a {
		color: var(--lunar-muted);
	}
	.row,
	.chapter {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.chapter {
		justify-content: space-between;
	}
	button,
	input {
		font: var(--game-label);
		background: var(--lunar-raised);
		color: var(--lunar-light);
		border: 0;
		padding: 2px 5px;
	}
	button {
		cursor: pointer;
	}
	button:hover:enabled,
	button.chosen,
	button:focus-visible {
		border-color: var(--lunar-sand);
		color: var(--lunar-sand);
	}
	button:disabled {
		opacity: 0.48;
		cursor: default;
	}
	small {
		font: var(--game-label);
		color: var(--lunar-muted);
	}
	nav {
		display: flex;
		gap: 4px;
	}
	nav button {
		min-width: 36px;
	}
	.row {
		flex-wrap: wrap;
		gap: 6px;
	}
	input[type='search'] {
		min-width: 120px;
		flex: 1;
		width: 125px;
	}
	.chapter { padding-block: 4px; }
	.ranks { margin: 6px 0; gap: 3px; }
	.ranks input { min-height: 32px; border: 2px solid; border-color: var(--desktop-pressed); }
	.ranks button,
	.chapter nav button { min-height: 32px; }
	.ranks button { padding-inline: 8px; border: 1px solid; border-color: var(--desktop-bevel); }
	.ranks button.chosen { background: var(--desktop-title); color: white; border-color: var(--desktop-pressed); }
	.ranks button:not(.chosen):hover,
	.chapter button:not(.chosen):hover { background: var(--lunar-inset); }
	@media (max-width: 620px) {
		.ranks input { flex-basis: 100%; }
		.ranks button { flex: 1; padding-inline: 2px; }
		.ranks button,
		.chapter nav button { min-height: 36px; }
	}
	.chapter nav { gap: 2px; }
	.chapter nav button,
	.chapter-links button {
		border: 1px solid;
		border-color: var(--desktop-bevel);
	}
	.chapter nav button.chosen {
		border-color: var(--desktop-pressed);
		background: var(--desktop-title);
		color: white;
	}
	.chapter > button {
		background: transparent;
		border: 1px solid transparent;
		text-align: left;
	}
	.chapter-links {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px 16px;
		font: var(--game-label);
	}
	.chapter-links p {
		margin: 0 auto 0 0;
	}
	.chapter-links button {
		padding: 5px 8px;
	}
	.chapter-links a:hover,
	.chapter-links a:focus-visible {
		color: var(--lunar-amber);
	}
	.destination {
		display: flex;
		align-items: center;
		gap: 12px;
		flex: 1;
		padding: 4px 8px;
	}
	.destination small {
		display: block;
		margin-top: 3px;
	}
	.scenario nav button.cleared:not(.chosen) { color: var(--lunar-mint); }
	.scenario nav {
		flex-wrap: wrap;
	}
	@media (max-width: 620px) {
		.scenario {
			flex-wrap: wrap;
			gap: 3px;
		}
		.scenario .destination {
			flex-basis: 100%;
		}
		.scenario nav {
			padding-left: 8px;
		}
	}
	.chapter button.matched {
		color: var(--lunar-mint);
		border-color: currentColor;
	}
	@media (max-width: 740px) {
		nav button {
			min-width: 27px;
			padding: 6px;
		}
		button {
			font-size: 12px;
			padding: 7px 6px;
		}
		.row {
			gap: 4px;
		}
	}
	@media (min-width: 960px) and (pointer: fine) {
		/* Use the same short keys for goal numbers and the active goal. */
		.ranks input,
		.ranks button,
		.chapter nav button,
		.chapter-links button {
			min-height: var(--ui-key-height);
			padding: var(--ui-key-padding);
		}
		.chapter nav button { min-width: var(--ui-tool-size); }
		.chapter .destination { gap: var(--ui-inset); padding: var(--ui-key-padding); }
		.chapter { padding-block: var(--ui-seam); }
		.chapter-links { gap: var(--ui-gap) var(--ui-inset); }
	}
	/* The current goal heads the Scenarios window. */
	.current-goal {
		display: grid;
		gap: 4px;
		margin-bottom: 10px;
		padding: 8px 10px;
		border: 2px solid var(--desktop-bevel);
		background: var(--lunar-panel);
	}
	.current-goal small { font: var(--game-label); color: var(--lunar-muted); }
	.current-goal h3 { margin: 0; font: var(--game-label); font-size: 15px; }
	.current-goal p { margin: 0; }
	.current-goal .promise { font: var(--game-label); }
	.current-goal button { justify-self: start; display: inline-flex; align-items: center; gap: 6px; }
</style>
