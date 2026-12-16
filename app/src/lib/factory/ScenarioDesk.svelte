<script lang="ts">
	import { chapterHref, menuChapters, type ScenarioType } from '../campaign/chapters';
	import { chapterStatus, scenarioLink, playthrough, chapterKey } from '../campaign/chapter-progress';
	import { tierAvailable, tierSlug } from '../campaign/availability';
	import { read } from '../campaign/progress';
	import { onMount } from 'svelte';
	import type { Difficulty, ScenarioSelection } from './scenario-menu';
	import { scenarioArt, scenarioMachine } from './scenario-art';
	import ScenarioScene from './ScenarioScene.svelte';
	import PixelIcon from './PixelIcon.svelte';
	let {
		preview,
		tier,
		panelId,
		pick,
	}: {
		preview?: ScenarioSelection;
		tier: Difficulty;
		panelId: string;
		pick?: (scenario: ScenarioSelection) => void;
	} = $props();
	let ready = $state(false);
	onMount(() => {
		ready = true;
	});
	interface Card extends ScenarioSelection {
		type: ScenarioType;
		count: number;
		passed: number;
		started: boolean;
		replay: boolean;
	}
	const cards = $derived.by(() => {
		const list: Card[] = menuChapters(tier).map(chapter => ({
			id: chapter.id, name: chapter.title, difficulty: tier, description: chapter.brief, stack: [],
			type: chapter.type, count: chapter.workloads.length,
			href: ready ? scenarioLink(chapter) : chapterHref(chapter),
			passed: ready ? chapterStatus(chapter).passed : 0,
			started: ready && !!read(chapterKey(chapter) + ':last'),
			replay: ready && !!playthrough(chapter).generation,
		}));
		if (tier === 'New Grad') {
			const won = ready && (read('tutorial:passed') === '1' || read('exercise:first-server:passed') === '1');
			const started = ready && !!(read('tutorial:layout') || (!won && read('exercise:first-server:layout')));
			list.unshift({
				id: 'first-server', name: 'Your first web server', difficulty: tier, type: 'Tutorial',
				description: 'Wire up a local news site so readers can check the eclipse time and the editor can verify a correction.',
				stack: [], href: '/tutorial/news', count: 1, passed: won && !started ? 1 : 0, started, replay: won && started,
			});
		}
		return list;
	});
</script>

{#if !preview}
	<div
		class="catalog"
		role="tabpanel"
		id={panelId}
		aria-labelledby={panelId + '-' + tierSlug(tier)}
		tabindex={tierAvailable(tier) ? undefined : 0}
	>
		{#if tierAvailable(tier)}
			<section class="category">
				<nav class="cards" aria-label="Scenarios">
					{#each cards as scenario (scenario.id)}
						{@render card(scenario)}
					{/each}
				</nav>
			</section>
		{:else}
			<section class="coming-soon">
				<h3>{tier}</h3>
				<p>Coming soon</p>
			</section>
		{/if}
	</div>
{:else}
	<section class="confirmation" aria-label="Scenario details">
		<p>{preview.description}</p>
		{#if preview.winCondition}
			<div>
				<h3>Targets</h3>
				<p>{preview.winCondition}</p>
			</div>
		{/if}
	</section>
{/if}

{#snippet card(scenario: Card)}
	{#if pick}
		<button class="scenario" data-scenario={scenario.id} onclick={() => pick?.(scenario)}>
			{@render caption(scenario)}
		</button>
	{:else}
		<a class="scenario" data-scenario={scenario.id} href={scenario.href}>
			{@render caption(scenario)}
		</a>
	{/if}
{/snippet}

{#snippet caption(scenario: Card)}
	{@const complete = scenario.passed === scenario.count}
	{@const started = scenario.started || scenario.passed > 0}
		<ScenarioScene id={scenarioArt(scenario)} machine={scenarioMachine(scenario)} />
		<span class="caption">
			<strong>{#each scenario.name.split(' — ') as line}<span>{line}</span>{/each}</strong>
			<small>{scenario.type} · {scenario.count} {scenario.count === 1 ? 'goal' : 'goals'}</small>
			<small>{scenario.description}</small>
			<span class="status" class:partial={started && !complete} class:fresh={!started && !complete}>
				<PixelIcon name={complete ? 'Check' : 'Crosshair'} size={12} />
				{#if complete}Complete · Restart scenario
				{:else if started}{scenario.replay ? 'Replay · ' : ''}{#if scenario.count > 1}{scenario.passed} of {scenario.count} goals complete · {/if}Continue scenario
				{:else}Start scenario{/if}
			</span>
		</span>
		<span class="chevron"><PixelIcon name="ChevronRight" size={13} /></span>
{/snippet}

<style>
	.catalog {
		display: grid;
		gap: 24px;
		padding-block: 4px 8px;
	}
	.category {
		display: grid;
		gap: 9px;
	}

	.confirmation h3 {
		margin: 0;
		font: 600 15px/1.3 var(--body);
		color: var(--lunar-light);
	}
	.cards {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
	}
	.scenario {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
		min-width: 0;
		padding: 0 10px 0 0;
		text-align: left;
		border: 1px solid var(--lunar-edge);
		background: var(--lunar-raised);
		color: var(--lunar-light);
	}
	.scenario:hover {
		border-color: var(--lunar-cyan);
	}
	.scenario:focus-visible {
		outline: 2px solid var(--lunar-cyan);
		outline-offset: 1px;
	}
	.caption {
		display: grid;
		gap: 4px;
		padding-block: 10px;
		overflow-wrap: anywhere;
	}
	.caption strong span { display: block; }
	.caption strong {
		font: 600 16px/1.22 var(--body);
	}
	.caption small {
		color: var(--lunar-muted);
		font: 12px/1.35 var(--body);
	}
	.chevron {
		display: grid;
		color: var(--lunar-muted);
	}
	.scenario:hover .chevron,
	.scenario:focus-visible .chevron {
		color: var(--lunar-cyan);
	}
	.status {
		display: flex;
		gap: 4px;
		align-items: center;
		color: var(--lunar-mint);
		font: 11px/1.3 var(--mono);
	}
	.status.partial {
		color: var(--lunar-amber);
	}
	.status.fresh {
		color: var(--lunar-light);
	}
	.coming-soon {
		padding: 20px 16px;
		border: 1px solid var(--lunar-edge);
		background: var(--lunar-inset);
	}
	.coming-soon h3 {
		margin: 0 0 3px;
		color: var(--lunar-text);
		font: 600 14px/1.25 var(--body);
	}
	.coming-soon p {
		margin: 0;
		color: var(--lunar-muted);
		font: 12px/1.35 var(--body);
	}
	.confirmation {
		display: grid;
		gap: 16px;
		max-width: 62ch;
	}
	.confirmation h3 {
		margin-bottom: 7px;
		color: var(--lunar-sand);
	}
	.confirmation p {
		margin: 0;
		color: var(--lunar-text);
		font: 15px/1.5 var(--body);
	}
	@media (max-width: 680px) {
		.cards {
			gap: 8px;
		}
		.scenario {
			gap: 10px;
		}
	}
</style>
