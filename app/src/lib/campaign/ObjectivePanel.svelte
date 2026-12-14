<script lang="ts">
	import LessonText from '../ui/LessonText.svelte';
	import type { Snippet } from 'svelte';
	import type { ObjectiveStep } from './guided-scripts';
	let { heading, title, detail, steps = [], openGoals, action }: {
		/** Scenario and goal number, e.g. "Guestbook · Goal 1 of 1". */
		heading: string;
		/** The current objective's headline. */
		title: string;
		/** What to do right now, in one or two sentences. */
		detail: string;
		/** Granular checklist for guided levels. Empty for open-ended goals. */
		steps?: ObjectiveStep[];
		openGoals: () => void;
		action?: Snippet;
	} = $props();
	let collapsed = $state(false);
</script>

<section class="objectives" aria-label={steps.length ? 'Current step' : 'Current goal'} data-objective-panel>
	<header>
		<button class="heading" onclick={openGoals} title="Scenario goals">{heading}</button>
		<button class="fold" aria-expanded={!collapsed} aria-label={collapsed ? 'Expand goal panel' : 'Collapse goal panel'}
			onclick={() => { collapsed = !collapsed; }}>{collapsed ? '+' : '−'}</button>
	</header>
	{#if !collapsed}
		<div class="current" role="status" aria-live="polite">
			<h2>{title}</h2>
			<p><LessonText text={detail} /></p>
			{@render action?.()}
		</div>
		{#if steps.length > 1}
			<ol>
				{#each steps as step, i (i)}
					<li class={step.state} aria-current={step.state === 'current' ? 'step' : undefined}>
						<span class="mark" aria-hidden="true">{step.state === 'done' ? '✓' : step.state === 'current' ? '▸' : '·'}</span>
						<span class="label">{step.title}</span>
						<span class="sr-only">{step.state === 'done' ? ' (done)' : step.state === 'current' ? ' (current)' : ''}</span>
					</li>
				{/each}
			</ol>
		{/if}
	{/if}
</section>

<style>
	.objectives {
		position: absolute;
		z-index: 4;
		top: max(var(--hud-gap, 12px), env(safe-area-inset-top));
		left: max(var(--hud-gap, 12px), env(safe-area-inset-left));
		box-sizing: border-box;
		width: min(320px, calc(100% - 2 * var(--hud-gap, 12px)));
		padding: 10px 12px 12px;
		border: 1px solid var(--lunar-rim);
		background: color-mix(in srgb, var(--lunar-panel) 94%, transparent);
		color: var(--lunar-text);
		font: var(--game-label);
	}
	header {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 6px;
	}
	.heading {
		flex: 1;
		min-width: 0;
		padding: 0;
		border: 0;
		background: none;
		color: var(--lunar-sand);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.heading:hover, .heading:focus-visible { text-decoration: underline; }
	.fold {
		flex: none;
		width: 24px;
		height: 24px;
		padding: 0;
		border: 1px solid var(--lunar-edge);
		background: var(--lunar-inset);
		color: var(--lunar-text);
		font: inherit;
		cursor: pointer;
	}
	h2 {
		margin: 0 0 4px;
		color: var(--lunar-light);
		font: var(--game-heading, 600 16px var(--lunar-pixel));
	}
	.current p {
		margin: 0;
		line-height: 1.4;
	}
	.current :global(button) { margin-top: 8px; }
	ol {
		display: grid;
		gap: 3px;
		margin: 10px 0 0;
		padding: 8px 0 0;
		border-top: 1px solid var(--lunar-edge);
		list-style: none;
	}
	li {
		display: flex;
		gap: 8px;
		color: var(--lunar-stone);
	}
	li.done { color: var(--lunar-mint); }
	li.done .label { text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--lunar-mint) 50%, transparent); }
	li.current { color: var(--lunar-amber); }
	.mark { flex: none; width: 1ch; text-align: center; }
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@media (max-width: 680px) {
		.objectives { width: min(260px, calc(100% - 2 * var(--hud-gap, 12px))); padding: 8px 10px; }
		ol { display: none; }
	}
</style>
