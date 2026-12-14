<script lang="ts">
	import Ring from './Ring.svelte';
	import StackMachine from '../factory/StackMachine.svelte';
	import LessonTable from '$lib/ui/LessonTable.svelte';
	import RelationshipDiagram from './RelationshipDiagram.svelte';
	import RouteDiagram from './RouteDiagram.svelte';
	import LessonText from '../ui/LessonText.svelte';
	import GameWindow from '../ui/GameWindow.svelte';
	import type { StoryPage } from './guided-scripts';

	let { pages, subtitle, reviewing = false, independent, finish }: {
		pages: StoryPage[];
		subtitle: string;
		reviewing?: boolean;
		independent?: () => void;
		/** Called after the last page, or when the player closes the window. */
		finish: () => void;
	} = $props();
	let index = $state(0);
	const page = $derived(pages[Math.min(index, pages.length - 1)]);
	function next() {
		if (index < pages.length - 1) index++;
		else finish();
	}
</script>

<GameWindow open icon="BookOpen" title={page.title}
	subtitle={pages.length > 1 ? subtitle + ' · ' + (index + 1) + ' of ' + pages.length : subtitle}
	dismiss={independent ?? finish} closeLabel="Skip story" dismissOnBackdrop={false}>
	{#key index}
		{#if reviewing && page.example}<p class="reference">Worked example · Independent of your last run</p>{/if}
		{#if page.path}<p class="reference">{page.path.join(' → ')}</p>{/if}
		{#each page.paragraphs as paragraph}<p><LessonText text={paragraph} /></p>{/each}
		{#if page.example}
			<div class="tables">
				<LessonTable label={page.title} headers={page.example.headers} rows={page.example.rows} />
			</div>
			<p><LessonText text={page.example.decision} /></p>
		{/if}
		{#if page.about}
			<details>
				<summary>{page.about.title}</summary>
				{#each page.about.paragraphs as paragraph}<p><LessonText text={paragraph} /></p>{/each}
			</details>
		{/if}
		{#if page.ring}<Ring />{/if}
		{#if page.paths?.length}<RelationshipDiagram paths={page.paths} />{/if}
		{#if page.diagram}<RouteDiagram diagram={page.diagram} />{/if}
		{#if page.tables}
			{#if page.tables.inside}
				<figure class="lookup">
					<figcaption><StackMachine art={page.tables.inside.art} />{page.tables.inside.label}</figcaption>
					<div class="pair">
						<LessonTable {...page.tables.items[0]} />
						<span aria-hidden="true">→</span>
						<LessonTable {...page.tables.items[1]} />
					</div>
				</figure>
			{:else}
				<div class="tables">
					{#each page.tables.items as table}
						<LessonTable {...table} />
					{/each}
				</div>
			{/if}
			<p><LessonText text={page.tables.takeaway} /></p>
		{/if}
		{#if page.code}
			<figure>
				<figcaption>{page.code.caption}</figcaption>
				<pre><code>{page.code.text}</code></pre>
			</figure>
			<p><LessonText text={page.code.takeaway} /></p>
		{/if}
		{#each page.lists ?? [] as list}
			<h3 class={list.tone}>{list.heading}</h3>
			<ul class={list.tone}>{#each list.items as item}<li><span><LessonText text={item} /></span></li>{/each}</ul>
		{/each}
	{/key}
	{#snippet footer()}
		{#if index > 0}<button class="secondary" onclick={() => { index--; }}>Back</button>{/if}
		{#if independent && index === pages.length - 1}
			<button class="secondary" onclick={independent}>Start on my own</button>
		{/if}
		<button class="primary" onclick={next}>{reviewing && index < pages.length - 1 ? 'Next' : page.action}</button>
	{/snippet}
</GameWindow>

<style>
	figure { margin: 0 0 12px; padding: 10px 12px; background: var(--lunar-inset); }
	figcaption { color: var(--lunar-sand); font: var(--game-label); margin-bottom: 6px; }
	pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 14px/1.55 var(--mono); }
	code { font: inherit; }
	.lookup { background: transparent; border: 1px solid var(--lunar-edge); padding-top: 0; container-type: inline-size; }
	.lookup figcaption { display: flex; align-items: center; gap: 8px; --art-unit: 0.35px; }
	.pair { display: grid; grid-template-columns: 1fr auto 1fr; align-items: start; gap: 10px; }
	.pair span { color: var(--lunar-sand); font-size: 22px; place-self: center; }
	@container (max-width: 445px) {
		.pair { grid-template-columns: 100%; gap: 4px; --lesson-cell-padding: 3px; }
		.pair span { transform: rotate(90deg); }
	}
	.tables {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
		gap: 14px;
		align-items: start;
		margin-bottom: 12px;
	}
	summary { cursor: pointer; margin-bottom: 8px; }
	.reference, summary { color: var(--lunar-sand); }
	p { margin: 0 0 10px; line-height: 1.5; }
	h3 { margin: 14px 0 6px; }
	h3.good { color: var(--lunar-mint); }
	h3.bad { color: var(--lunar-coral); }
	ul { margin: 0; padding-left: 0; list-style: none; display: grid; gap: 4px; }
	li { display: flex; gap: 8px; line-height: 1.4; }
	li::before { content: '·'; color: var(--lunar-sand); }
	ul.good li::before { content: '+'; color: var(--lunar-mint); }
	ul.bad li::before { content: '−'; color: var(--lunar-coral); }
</style>
