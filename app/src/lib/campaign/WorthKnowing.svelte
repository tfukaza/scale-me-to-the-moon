<script lang="ts">
	import GameWindow from '../ui/GameWindow.svelte';
	import LessonText from '../ui/LessonText.svelte';
	import type { RecapPage } from './recaps';

	let { subtitle, paragraphs, additionalPages = [], href, next = false, dismiss }: RecapPage & {
		additionalPages?: readonly RecapPage[];
		href: string;
		next?: boolean;
		dismiss: () => void;
	} = $props();

	let index = $state(0);
	let body: HTMLDivElement | undefined = $state();
	const page = $derived(index === 0 ? { subtitle, paragraphs } : additionalPages[index - 1]);
	function turn(delta: number) {
		index += delta;
		body?.scrollTo(0, 0);
	}
</script>

<GameWindow open title="What you learned" bind:body icon="BookOpen" {dismiss} dismissOnBackdrop={false} closeLabel="Close recap"
	subtitle={additionalPages.length ? page.subtitle + ' · ' + (index + 1) + ' of ' + (additionalPages.length + 1) : page.subtitle}>
	<div aria-live="polite" aria-atomic="true">
		{#each page.paragraphs as paragraph}
			<p><LessonText text={paragraph} /></p>
		{/each}
	</div>
	{#snippet footer()}
		{#if index > 0}<button class="secondary" onclick={() => turn(-1)}>Back</button>{/if}
		{#if index < additionalPages.length}
			<button class="primary" onclick={() => turn(1)}>Next</button>
		{:else}
			<a class="primary" {href}>{next ? 'Next goal' : 'Back to Scenarios'}</a>
		{/if}
	{/snippet}
</GameWindow>

<style>
	p { line-height: 1.55; margin: 0; }
	p + p { margin-top: 1em; }
</style>
