<script lang="ts">
	import { newGradWorkshops } from '$lib/campaign/catalog';
	import { workshopPassed } from '$lib/campaign/workshop-progress';
	import { tierAvailable, tierSlug } from '$lib/campaign/availability';
	import { onMount } from 'svelte';
	import { menuScenarios, type Difficulty, type ScenarioSelection } from './scenario-menu';
	import { premiereLegacyPassKey, premierePassKey } from './video';
	import { readScorecards } from './scorecard';
	import ScenarioScene from './ScenarioScene.svelte';
	import PixelIcon from './PixelIcon.svelte';
	let { current, won, previousWins = [], qualified = [], clickWin, preview, tier, panelId, pick }: {
		current: string | null; won: string[]; previousWins?: string[]; qualified?: string[]; clickWin: boolean; preview?: ScenarioSelection;
		tier: Difficulty; panelId: string; pick: (scenario: ScenarioSelection) => void;
	} = $props();
	const workshops = newGradWorkshops.map(mission => ({
		id: mission.id,
		name: mission.title,
		difficulty: mission.tier,
		description: mission.objective,
		stack: mission.stack,
		href: '/scenarios/' + mission.id,
	}));
	let finished = $state(new Set<string>());
	let videoPassed = $state(false);
	let videoPreviouslyPassed = $state(false);
	onMount(() => {
		finished = new Set(newGradWorkshops.filter(workshopPassed).map(mission => mission.id));
		try {
			videoPassed = localStorage.getItem(premierePassKey) === '1';
			videoPreviouslyPassed = localStorage.getItem(premiereLegacyPassKey) === '1' ||
				readScorecards('video', 'opening').some(card => card.passed && card.version !== 2);
		} catch { /* Storage is optional. */ }
	});
	const available = $derived(tierAvailable(tier));
	const combined = $derived(menuScenarios.filter(scenario => scenario.difficulty === tier));
</script>

{#if !preview}
	<div class="catalog" role="tabpanel" id={panelId} aria-labelledby={panelId + '-' + tierSlug(tier)}
		tabindex={available ? undefined : 0}>
		{#if available}
			<section class="category">
				<header class="category-heading"><h3>Workshops</h3><small>{finished.size} of {workshops.length} passed</small></header>
				<nav class="cards" aria-label="New Grad workshops">
					{#each workshops as workshop (workshop.id)}
						{@render card(workshop, 'workshop-cap', finished.has(workshop.id) ? 'Passed' : undefined)}
					{/each}
				</nav>
			</section>
			{#if combined.length}
				<section class="category">
					<header class="category-heading"><h3>Scenarios</h3></header>
					<div class="cards">
						{#each combined as scenario (scenario.id)}
							{@const passed = won.includes(scenario.id) || (scenario.id === 'video' && videoPassed) || (scenario.href === '/clickstream' && clickWin)}
							{@const prior = (won.includes(scenario.id) && !!scenario.offer?.hazard && !qualified.includes(scenario.id)) ||
								(!passed && (previousWins.includes(scenario.id) || (scenario.id === 'video' && videoPreviouslyPassed)))}
							{@render card(scenario, scenario.id, prior ? 'Previous pass' : passed ? 'Completed' : current === scenario.id ? 'Current run' : undefined)}
						{/each}
					</div>
				</section>
			{/if}
		{:else}
			<section class="coming-soon"><h3>{tier}</h3><p>Coming soon</p></section>
		{/if}
	</div>
{:else}
	<section class="confirmation" aria-label="Scenario details">
		<p>{preview.description}</p>
		{#if preview.winCondition}
			<div><h3>Success criteria</h3><p>{preview.winCondition}</p></div>
		{/if}
		<div>
			<h3>Technology</h3>
			<ul>{#each preview.stack as technology}<li>{technology}</li>{/each}</ul>
		</div>
	</section>
{/if}

{#snippet card(scenario: ScenarioSelection, thumbnail: string, status?: string)}
	<button class="scenario" data-scenario={scenario.id} onclick={() => pick(scenario)}>
		<span class="thumb"><ScenarioScene id={thumbnail} /></span>
		<span class="caption">
			<strong>{scenario.name}</strong>
			<small>{scenario.stack.join(' · ')}</small>
			{#if status}
				<span class="status" class:current={status === 'Current run'} class:prior={status === 'Previous pass'}>
					<PixelIcon name={status === 'Current run' ? 'Play' : 'Check'} size={12} /> {status}
				</span>
			{/if}
		</span>
		<span class="chevron"><PixelIcon name="ChevronRight" size={13} /></span>
	</button>
{/snippet}

<style>
	.category-heading small { color: var(--lunar-muted); }
	.catalog { display: grid; gap: 24px; padding-block: 4px 8px; }
	.category { display: grid; gap: 9px; }
	.category-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
	.category-heading h3, .confirmation h3 { margin: 0; font: 600 15px/1.3 var(--body); color: var(--lunar-light); }
	.cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
	.scenario {
		display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 12px;
		min-width: 0; padding: 10px; text-align: left; border: 1px solid var(--lunar-edge);
		background: var(--lunar-raised); color: var(--lunar-light);
	}
	.scenario:hover { border-color: var(--lunar-cyan); }
	.scenario:focus-visible { outline: 2px solid var(--lunar-cyan); outline-offset: 1px; }
	.thumb { display: block; width: 96px; border: 1px solid var(--lunar-edge); }
	.caption { display: grid; gap: 4px; }
	.caption strong { font: 600 16px/1.22 var(--body); }
	.caption small { color: var(--lunar-muted); font: 12px/1.35 var(--body); }
	.chevron { display: grid; color: var(--lunar-muted); }
	.scenario:hover .chevron, .scenario:focus-visible .chevron { color: var(--lunar-cyan); }
	.status { display: flex; gap: 4px; align-items: center; color: var(--lunar-mint); font: 11px/1.3 var(--mono); }
	.status.current { color: var(--lunar-cyan); }
	.status.prior { color: var(--lunar-amber); }
	.coming-soon { padding: 20px 16px; border: 1px solid var(--lunar-edge); background: var(--lunar-inset); }
	.coming-soon h3 { margin: 0 0 3px; color: var(--lunar-text); font: 600 14px/1.25 var(--body); }
	.coming-soon p { margin: 0; color: var(--lunar-muted); font: 12px/1.35 var(--body); }
	.confirmation { display: grid; gap: 16px; max-width: 62ch; }
	.confirmation h3 { margin-bottom: 7px; color: var(--lunar-sand); }
	.confirmation p { margin: 0; color: var(--lunar-text); font: 15px/1.5 var(--body); }
	.confirmation ul { display: flex; flex-wrap: wrap; gap: 6px; padding: 0; margin: 0; list-style: none; }
	.confirmation li { border: 1px solid var(--lunar-edge); padding: 4px 7px; font: 12px/1.25 var(--mono); }
	@media (max-width: 680px) {
		.cards { grid-template-columns: 1fr; gap: 8px; }
		.thumb { width: 80px; }
		.scenario { gap: 10px; }
	}
</style>
