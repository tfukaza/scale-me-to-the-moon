<script lang="ts">
	import GameWindow from '../ui/GameWindow.svelte';
	import type { StoryPage } from './guided-scripts';

	let { pages, subtitle, finish }: {
		pages: StoryPage[];
		subtitle: string;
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
	dismiss={finish} closeLabel="Skip story" dismissOnBackdrop={false}>
	{#key index}
		{#each page.paragraphs as paragraph}<p>{paragraph}</p>{/each}
		{#each page.lists ?? [] as list}
			<h3 class={list.tone}>{list.heading}</h3>
			<ul class={list.tone}>{#each list.items as item}<li>{item}</li>{/each}</ul>
		{/each}
	{/key}
	{#snippet footer()}
		{#if index > 0}<button class="secondary" onclick={() => { index--; }}>Back</button>{/if}
		<button class="primary" onclick={next}>{page.action}</button>
	{/snippet}
</GameWindow>

<style>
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
