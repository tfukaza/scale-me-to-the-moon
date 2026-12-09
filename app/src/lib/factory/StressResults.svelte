<script lang="ts">
	import { Play } from 'lucide-svelte';
	import type { ForecastResult } from './stress';
	let {
		rows,
		metric,
		replay,
	}: { rows: ForecastResult[]; metric: string; replay: (s: number) => void } = $props();
</script>

<h2>Stress test</h2>
<p>
	{rows.filter((r) => r.passed).length} of {rows.length} forecasts met every promise on this layout. Replay
	a seed to inspect its incident.
</p>
<div class="results">
	{#each rows as r}<button onclick={() => replay(r.seed)} aria-label={'Replay seed ' + r.seed}>
			<span class="outcome" class:ok={r.passed}>{r.passed ? 'PASS' : 'MISS'}</span><span
				class="target"
			>
				<strong>{r.asset}</strong><small>Seed {r.seed} · {r.start}–{r.end}s</small>
			</span><span class="score">{r.performance.toFixed(1)}%<small>{metric}</small></span><Play
				size={12}
			/>
		</button>{/each}
</div>

<style>
	.results {
		display: grid;
		gap: 5px;
	}
	.results button {
		width: 100%;
		padding: 9px;
		display: flex;
		align-items: center;
		gap: 9px;
		text-align: left;
		background: #293134;
		border: 1px solid #424c4e;
		border-radius: 4px;
	}
	.results button:hover {
		border-color: var(--orange);
	}
	.outcome {
		font: 9px var(--mono);
		color: #ecb294;
	}
	.outcome.ok {
		color: #a1cfab;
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
		color: #adbbba;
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
</style>
