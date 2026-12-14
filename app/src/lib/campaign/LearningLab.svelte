<script lang="ts">
	import { onMount } from 'svelte';
	import { labPrimer } from './lab-primers';
	import type { playthrough } from './chapter-progress';
	import GameWindow from '../ui/GameWindow.svelte';
	import { lessons } from './learning-lab';

	let { progress, id, chapterTitle, chapterId, dismiss, play, playLabel }: {
		progress: ReturnType<typeof playthrough>; id: string; chapterTitle: string; chapterId?: string; dismiss: () => void;
		play: () => void; playLabel: string;
	} = $props();
	const primer = $derived(chapterId ? labPrimer(chapterId) : undefined);
	let readingPrimer = $state(false);
	onMount(() => { readingPrimer = !!primer && !progress.read('primer:v1:' + primer.key); });
	function continueLesson() {
		if (primer) progress.write('primer:v1:' + primer.key, '1');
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
	{#if chapterId === 'upload-intake'}
		{#if id === 'buffer-admission'}
			<h3>One upload · a 1,250 ms render</h3>
			<p>The artist sends a file with POST. The API returns a URL for job 123. The editor polls it by sending GET requests until the preview is ready.</p>
			<pre>POST /uploads → 202 Accepted
Location: /jobs/123

GET /jobs/123 → 200 OK
Queued → Running → Completed</pre>
		{:else if id === 'upload-status'}
			<pre>Node.js → RabbitMQ → Celery
   ↓                   ↓
   └── PostgreSQL ─────┘</pre>
			<h3>One job · ready at 850 ms</h3>
			<p>Each dot is a GET. Both clients see completion at 1,000 ms, 150 ms after the worker finishes. Ignore network time in this example.</p>
			<table aria-label="Status polls over one second">
				<thead><tr><th>Time (ms)</th><th>0</th><th>250</th><th>500</th><th>750</th><th>1,000</th></tr></thead>
				<tbody>
					<tr><th>250 ms</th><td>●</td><td>●</td><td>●</td><td>●</td><td>✓</td></tr>
					<tr><th>500 ms</th><td>●</td><td></td><td>●</td><td></td><td>✓</td></tr>
				</tbody>
			</table>
			<p>Slower polling saves two requests here. But if the worker finishes at 510 ms, the faster client sees it at 750 ms. The slower one still waits until 1,000 ms.</p>
			<p>24 dashboards ÷ 0.25 s = 96 requests per second (RPS). One Node.js server handles 88 RPS here. Two more uploads arrive while the judges are polling.</p>
		{:else}
			<h3>Two uploads · 6 MiB each</h3>
			<p>Buffer both files and the API holds 12 MiB at once. Stream both and it holds two 2 MiB chunks per round. That takes six writes instead of two. A disconnect can leave those chunks on disk.</p>
		{/if}
		<p>{lesson.explain}</p>
	{/if}
	{#if primer}<button class="secondary" onclick={() => { readingPrimer = true; }}>About {primer.name}</button>{/if}
	<h3>On your board</h3>
	<p>{lesson.transfer}</p>
	{#snippet footer()}
		<button class="primary" onclick={play}>{playLabel}</button>
	{/snippet}
</GameWindow>
{/if}

<style>
	pre, table {font-family:var(--mono);font-size:12px;border:1px solid var(--lunar-edge)}
	pre {padding:10px;line-height:1.5;overflow:auto}
	table {width:100%;text-align:center;border-collapse:collapse}
	th,td {padding:6px 2px;border-bottom:1px solid var(--lunar-edge)}
</style>
