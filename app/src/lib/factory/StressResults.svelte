<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { ForecastResult } from './stress';
	let {
		rows,
		replay,
	}: { rows: ForecastResult[]; replay?: (row: ForecastResult) => void } = $props();
</script>

<h2 data-teach="profile-results">Stress test</h2>
<p>
	{rows.filter((r) => r.passed).length} of {rows.length} profiles met every promise on this layout.
	All eight must pass to earn the fulfillment bonus.
</p>
<div class="results">
	{#each rows as r (r.profile.id)}
		<div class="row">
			<span class="outcome" class:ok={r.passed}>{r.passed ? 'PASS' : 'MISS'}</span><span
				class="target"
			>
				<strong>{r.profile.name}</strong><small>Store offline {r.start}–{r.end}s · Peak buffer {r.peakBacklog}</small>
			</span><span class="score redirect-score">{r.redirects}/{r.offered}<small>within 200 ms</small><small>{r.lateRedirects} late · {r.missingRedirects} missing</small></span>
			<span class="score count-score">{r.counted}/{r.offered}<small>counted by 01:00</small></span>{#if replay}<button onclick={() => replay?.(r)} aria-label={'Replay ' + r.profile.name}><PixelIcon name="Play" size={12} /></button>{/if}
		</div>{/each}
</div>

<style>
	.results {
		display: grid;
		gap: 5px;
	}
	.row {
		width: 100%;
		padding: 9px;
		display: flex;
		align-items: center;
		gap: 9px;
		text-align: left;
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-track);
		border-radius: 4px;
	}
	.outcome {
		font: 9px var(--mono);
		color: #ecb294;
	}
	.outcome.ok {
		color: var(--lunar-muted);
	}
	.target strong,
	.results small {
		display: block;
	}
	.target strong {
		font-size: 12px;
	}
	.results small {
		font: 9px var(--mono);
		color: var(--lunar-muted);
		margin-top: 3px;
	}
	.score {
		margin-left: auto;
		text-align: right;
		font: 12px var(--mono);
	}
	.results button :global(svg) {
		color: #d5b193;
	}
	@media (max-width: 480px) {
		.row {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr) auto;
			gap: 6px 9px;
		}
		.target { grid-column: 2 / 4; }
		.score { margin-left: 0; text-align: left; }
		.redirect-score { grid-area: 2 / 2; }
		.count-score { grid-area: 2 / 3; }
		.results button :global(svg) { grid-area: 1 / 4; }
	}
</style>
