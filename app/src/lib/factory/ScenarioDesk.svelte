<script lang="ts">
	import { chapterHref, menuChapters } from '../campaign/chapters';
	import { chapterStatus, continueChapter } from '../campaign/chapter-progress';
	import { tierAvailable, tierSlug } from '../campaign/availability';
	import { onMount } from 'svelte';
	import type { Difficulty, ScenarioSelection } from './scenario-menu';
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
	const cards = $derived(
		menuChapters(tier).map((chapter) => ({
			id: chapter.id,
			name: chapter.title,
			difficulty: tier,
			description: chapter.brief,
			stack: [],
			href: ready ? continueChapter(chapter) : chapterHref(chapter),
			progress: ready ? chapterStatus(chapter) : undefined,
			count: chapter.workloads.length,
		})),
	);
	const art: Record<string, string> = {
		blog: 'blog',
		premiere: 'video',
		availability: 'transit-alerts',
		launch: 'watch-party',
		night: 'the-night-shift',
		seats: 'last-seat',
		chat: 'chat-catch-up',
	};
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
					{#each cards as chapter (chapter.id)}
						{@render card(
							chapter,
							art[chapter.id] ?? 'workshop-cap',
							chapter.progress?.complete
								? 'Complete'
								: chapter.progress?.passed
									? chapter.progress.passed + ' of ' + chapter.count + ' goals complete'
									: 'Not started',
						)}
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
				<h3>Success criteria</h3>
				<p>{preview.winCondition}</p>
			</div>
		{/if}
	</section>
{/if}

{#snippet card(scenario: ScenarioSelection, thumbnail: string, status: string)}
	{#if pick}
		<button class="scenario" data-scenario={scenario.id} onclick={() => pick?.(scenario)}>
			{@render caption(scenario, thumbnail, status)}
		</button>
	{:else}
		<a class="scenario" data-scenario={scenario.id} href={scenario.href}>
			{@render caption(scenario, thumbnail, status)}
		</a>
	{/if}
{/snippet}

{#snippet caption(scenario: ScenarioSelection, thumbnail: string, status: string)}
		<span class="thumb"><ScenarioScene id={thumbnail} /></span>
		<span class="caption">
			<strong>{scenario.name}</strong>
			<small>{scenario.description}</small>
			<span class="status" class:partial={status !== 'Complete' && status !== 'Not started'} class:fresh={status === 'Not started'}>
				<PixelIcon name={status === 'Complete' ? 'Check' : 'Crosshair'} size={12} />
				{status}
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
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
	}
	.scenario {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
		min-width: 0;
		padding: 10px;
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
	.thumb {
		display: block;
		width: 96px;
		border: 1px solid var(--lunar-edge);
	}
	.caption {
		display: grid;
		gap: 4px;
	}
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
		color: var(--lunar-coral);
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
			grid-template-columns: 1fr;
			gap: 8px;
		}
		.thumb {
			width: 80px;
		}
		.scenario {
			gap: 10px;
		}
	}
</style>
