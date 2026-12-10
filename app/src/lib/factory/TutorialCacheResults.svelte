<script lang="ts">
	import { ttlRows, ttlSampleSeconds, type TtlReading } from './tutorial-cache';
	let {
		before, after, progress, running, ready, next, inspectStale,
	}: {
		before: TtlReading | null;
		after: TtlReading | null;
		progress?: { sampled: number; waiting: number };
		running: boolean;
		ready: boolean;
		next: () => void;
		inspectStale?: () => void;
	} = $props();
	const original = $derived(before ? ttlRows(before) : []);
	const current = $derived(after ? ttlRows(after) : []);
</script>

<section aria-label="Cache tuning results">
	<p>At 76 reads/s, aim for <strong>80% fresh replies</strong> and <strong>95% of reads answered within 200 ms</strong>.</p>
	{#if !running}
		<p>Clock paused.</p>
	{:else if progress}
		<p>{progress.waiting ? 'Waiting for earlier copies to expire.' : progress.sampled === ttlSampleSeconds ? 'Finishing the measured reads.' : 'Measuring ' + progress.sampled + ' / ' + ttlSampleSeconds + ' seconds.'}</p>
	{:else if ready}
		<p role="status">Both targets met.</p>
	{:else if after}
		<p role="status">Edits can arrive just after a refill. Try a shorter lifetime.</p>
	{:else if before}
		<p>Try a shorter time to live (TTL). Copies expire sooner, so the cache fetches from storage more often.</p>
	{/if}
	{#if before}
		<table>
			<caption>Cache tuning at the same demand</caption>
			<thead><tr><th scope="col">Measure</th><th scope="col">Original</th><th scope="col">Trial</th></tr></thead>
			<tbody>
				{#each original as row, i (row.label)}
					<tr><th scope="row">{row.label}</th><td>{row.value}</td><td>{current[i]?.value ?? '—'}</td></tr>
				{/each}
			</tbody>
		</table>
		<div class="actions">
			{#if inspectStale}<button class="secondary" onclick={inspectStale}>Inspect stale reply</button>{/if}
			{#if ready}<button class="primary" onclick={next}>Grow audience again</button>{/if}
		</div>
	{/if}
</section>

<style>
	section { margin-block: 10px; }
	p { margin: 0 0 7px; }
	table { width: 100%; border-collapse: collapse; font-size: 11px; }
	caption { text-align: left; margin-block: 8px 4px; }
	th, td { text-align: left; padding: 4px 3px; border-bottom: 1px solid color-mix(in srgb, currentColor 25%, transparent); font-weight: 500; }
	td { white-space: nowrap; font-family: var(--mono); }
	.actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
</style>
