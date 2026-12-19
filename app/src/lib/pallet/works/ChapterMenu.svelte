<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import GameWindow from '$lib/ui/GameWindow.svelte';
	import { cronLab, experiments, playable, urlFor } from '$lib/pallet/works/catalog';
	import MachineBadge from '$lib/factory/MachineBadge.svelte';
	import { destination } from './scenario';
	import type { RoofSize } from '../../game/resources/node-program';
	import type { chapterMatches } from './chapter-index';
	import type { Layout } from './construction';
	import type { Lesson } from './tutorial';
	import type { Shift } from '$lib/pallet/works/catalog';
	import type { OrderCard } from '$lib/pallet/works/types';

	let {
		base,
		campaign,
		card,
		cleared,
		completed,
		course,
		cpuLab,
		groups,
		journey,
		lab,
		layouts,
		lesson,
		other,
		panel,
		practice,
		previousShift,
		reusable,
		searching,
		shift,
		stored,
		tutorial,
		unfinished,
		yard,
		dismiss,
		open,
		receipts,
		restart,
		targets,
		rank = $bindable(),
		search = $bindable(),
	}: {
		base: Shift;
		campaign: readonly Shift[] | undefined;
		card: OrderCard;
		cleared: number;
		completed: string[];
		course: readonly Shift[] | undefined;
		cpuLab: Shift | undefined;
		groups: ReturnType<typeof chapterMatches>;
		journey: boolean;
		lab: boolean;
		layouts: Map<string, Layout>;
		lesson: Lesson | undefined;
		other: Shift | undefined;
		panel: 'chapters' | 'targets' | 'receipts' | 'clients' | 'result' | 'intro' | undefined;
		practice: boolean;
		previousShift: Shift;
		reusable: readonly number[] | undefined;
		searching: boolean;
		shift: Shift;
		stored: boolean;
		tutorial: readonly Lesson[] | undefined;
		unfinished: Shift | undefined;
		yard: { board: Shift } | undefined;
		dismiss: () => void;
		open: (s: Shift, advancing?: boolean) => void;
		receipts: () => void;
		restart: (pins?: readonly number[], sites?: Layout, size?: RoofSize | undefined) => void;
		targets: () => void;
		rank: string;
		search: string;
	} = $props();
</script>

<GameWindow
	title={tutorial ? 'Tutorial' : journey ? 'Scenarios' : practice ? 'Practice boards' : 'Chapters'}
	size={course && !lab ? 'wide' : 'standard'}
	icon="BookOpen"
	open={panel === 'chapters'}
	{dismiss}
	closeLabel={tutorial ? 'Close lessons' : journey ? 'Close scenarios' : 'Close chapters'}
>
	{#if panel === 'chapters' && tutorial}
		<div class="row"><a href="/">Main menu</a><a href="/campaign">Play campaign</a></div>
		<p>{cleared} / {tutorial.length} lessons · {stored ? 'Practice saved separately' : 'This tab only'}</p>
		<nav class="lessons" aria-label="Choose lesson">
			{#each tutorial as item, i}
				<button
					data-lesson={item.key}
					class:chosen={lesson === item}
					aria-current={lesson === item ? 'step' : undefined}
					onclick={() => open(item)}>{i + 1}. {item.topic}{completed.includes(item.key) ? ' ✓' : ''}</button
				>
			{/each}
		</nav>
	{:else if panel === 'chapters' && lab}
		<p>{stored ? 'Saved on this device' : 'This tab only'} · Campaign progress is separate.</p>
		<div class="row">
			<a href="/">Main menu</a>
			<a href="/campaign">Campaign</a>
			<button onclick={targets}>How to play</button>
			<button onclick={receipts}>Receipts</button>
		</div>
	{:else if panel === 'chapters'}
		{#if campaign}
			<section class="current-goal" aria-label="Current goal">
				<small>{journey ? shift.chapter + ' · Goal ' + card.goal + ' / ' + shift.total : card.title}</small>
				<h3>{shift.followup ?? card.title}</h3>
				{#if card.promise}<p class="promise">{card.promise}</p>{/if}
				<p>{card.brief}</p>
				<button onclick={targets}><PixelIcon name="Crosshair" size={16} />Goal details</button>
			</section>
			<div class="chapter-links">
				<p>{cleared} / {campaign.length} cleared · {stored ? 'Saved on this device' : 'This tab only'}</p>
				<a href="/">Main menu</a>
				<a href="/tutorial">Tutorial</a>
				{#if practice}<a href="/campaign">Play campaign</a>{:else if journey}
					{@const yardGoals = campaign.filter(s => s.card.shipyard)}
					{#if yardGoals.length}<button onclick={() => open(destination(yardGoals, completed))}>Sky prints · Staff</button>{/if}
				{/if}
				{#if unfinished}
					<button onclick={() => unfinished && open(unfinished, true)}>Next open goal →</button>
				{/if}
			</div>
			<details class="context">
				<summary>Labs and alternate builds</summary>
				<nav class="chapter-links labs" aria-label="Labs and alternate builds">
					<a href={'/preview/pallet-works' + urlFor(experiments[0])}>Rocket kit lab</a>
					<a href={'/preview/pallet-works' + urlFor(cronLab[0])}>Cron lab</a>
					<a href="/workshops/eclipse-relay">Eclipse relay · Stress lab</a>
					<a href="/workshops/launch-grid?size=100&hybrid=1">Everything app · 100 buildings · Hybrid</a>
					<a href="/workshops/launch-grid?size=60">Everything app · 60 buildings</a>
					{#if cpuLab}<button onclick={() => cpuLab && open(cpuLab)}>Node.js CPU lab</button>{/if}
					{#if !yard && reusable}
						<button onclick={() => { dismiss(); restart(reusable, layouts.get(previousShift.key)); }}>Try prior build</button>
					{/if}
					{#if shift.bonus}<button onclick={() => open(base)}>Original load</button>{/if}
				</nav>
			</details>
		{/if}
		{#if !campaign}
			<nav class="chapter-links" aria-label="Practice navigation">
				<a href="/">Main menu</a><a href="/tutorial">Tutorial</a><a href="/campaign">Campaign</a>
				<span>This tab only</span>
			</nav>
			<details class="context">
				<summary>Related boards</summary>
				<nav class="chapter-links labs" aria-label="Related boards">
					<a href="/preview/pallet-yard">Pallet Yard</a>
					{#if other}<button onclick={() => open(other!)}>
						{shift.level ? 'Compare earlier board' : 'Try ' + shift.rank + ' kits'}
					</button>{/if}
					{#if shift.rank === 'Lab' && !cronLab.includes(shift)}
						<button onclick={() => open(playable.find((s) => s.key === 'celebrity/2')!)}>Newsletter comparison</button>
					{:else if !cronLab.includes(shift)}
						<a href={'/preview/backend-construction?chapter=' + card.id + '&compare'}>Original bench</a>
					{/if}
				</nav>
			</details>
		{/if}
		<div class="row ranks">
			{#if !campaign}
				<button onclick={() => open(experiments[0])}>Rocket kits</button>
				<button onclick={() => open(cronLab[0])}>Cron jobs</button>
			{/if}
			{#each campaign ? ['New Grad', 'Junior', 'Senior', 'Staff'] : ['New Grad kits', 'Junior kits', 'New Grad', 'Junior'] as tier}<button
					class:chosen={!searching && rank === tier}
					onclick={() => {
						search = '';
						rank = tier;
					}}>{tier}</button
				>{/each}
			<input
				type="search"
				aria-label={journey ? 'Find a scenario' : 'Find a chapter'}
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
			{@const target = journey && !searching ? destination(row.goals, completed) : row.shift}
			<div class="chapter" class:scenario={journey}>
				<button class="destination" onclick={() => open(target)}>
					{#if campaign}<MachineBadge kind="app" art={row.art} />{/if}
					<span>
						{#if journey}
							{searching ? target.rank + ' · ' : ''}{target.level}. {target.chapter}
							<small>{row.goals.every(g => completed.includes(g.key)) ? 'Cleared' : 'Goal ' + target.card.goal + '/' + target.total} · {target.card.title}</small>
						{:else if campaign || searching}
							{target.card.title}
							<small>{searching ? target.rank + ' · ' : ''}{target.level ? target.level + '. ' : ''}{target.chapter}</small>
						{:else}
							{target.level ? target.level + '. ' : ''}{target.chapter}
						{/if}
					</span>
				</button>
				<nav aria-label={target.chapter}>
					{#each row.goals as g}
						<button
							data-shift={g.key}
							title={g.card.title}
							aria-label={g.card.title}
							class:chosen={(yard?.board ?? base) === g}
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
	.context summary { cursor: pointer; padding-block: 3px; font: var(--game-label); color: var(--lunar-sand); }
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
	.lessons button,
	.chapter-links button {
		border: 1px solid;
		border-color: var(--desktop-bevel);
	}
	.chapter nav button.chosen,
	.lessons button.chosen {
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
	.labs {
		padding: 0;
		margin: 0;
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
	.lessons {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 225px), 1fr));
		gap: 4px;
	}
	.lessons button {
		min-height: 40px;
		text-align: left;
	}
	@media (min-width: 960px) and (pointer: fine) {
		/* Use the same short keys for goal numbers and the active goal. */
		.ranks input,
		.ranks button,
		.chapter nav button,
		.chapter-links button,
		.lessons button {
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
