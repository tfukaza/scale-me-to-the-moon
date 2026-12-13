<script lang="ts">
	import { onMount } from 'svelte';
	import { labPrimer } from './lab-primers';
	import { read, write } from './progress';
	import GameWindow from '../ui/GameWindow.svelte';
	import { lessons } from './learning-lab';

	let { id, chapterTitle, chapterId, dismiss, play, playLabel }: {
		id: string; chapterTitle: string; chapterId?: string; dismiss: () => void;
		play: () => void; playLabel: string;
	} = $props();
	const primer = $derived(chapterId ? labPrimer(chapterId) : undefined);
	let readingPrimer = $state(false);
	onMount(() => { readingPrimer = !!primer && !read('primer:v1:' + primer.key); });
	function continueLesson() {
		if (primer) write('primer:v1:' + primer.key, '1');
		readingPrimer = false;
	}
	const lesson = $derived(lessons[id]);
</script>

{#if readingPrimer && primer}
<GameWindow open icon="BookOpen" title={'About ' + primer.name} subtitle={chapterTitle} dismiss={continueLesson} closeLabel="Skip details">
	<p>{primer.description}</p>
	<p>{primer.decision}</p>
	{#snippet footer()}<button class="primary" onclick={continueLesson}>Continue to lesson</button>{/snippet}
</GameWindow>
{:else}
<GameWindow open icon="BookOpen" title={lesson.title} subtitle={chapterTitle + ' · Lesson'}
	{dismiss} closeLabel="Close lesson">
	<p>{lesson.concept}</p>
	{#if primer}<button class="secondary" onclick={() => { readingPrimer = true; }}>About {primer.name}</button>{/if}
	<h3>On your board</h3>
	<p>{lesson.transfer}</p>
	{#snippet footer()}
		<button class="primary" onclick={play}>{playLabel}</button>
	{/snippet}
</GameWindow>
{/if}
