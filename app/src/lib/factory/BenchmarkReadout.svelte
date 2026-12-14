<script lang="ts">
	import type { BenchmarkFrame } from './scorecard';
	import type { MeasureMarker } from '$lib/measure/run';
	import type { Snippet } from 'svelte';
	import MeasureProgress from '$lib/measure/MeasureProgress.svelte';
	import ScoreGoalMeter from './ScoreGoalMeter.svelte';
	import PixelIcon from './PixelIcon.svelte';
	let { frame, markers, children }: { frame: BenchmarkFrame; markers: readonly MeasureMarker[]; children?: Snippet } = $props();
	const time = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
</script>

<div class="readout">
<div class="phase"><strong>{frame.stage}</strong>
	<span><PixelIcon name="Timer" size={14} /> {time.format(frame.elapsed)} / {time.format(frame.total)} {frame.unit ?? 's'}</span></div>
<MeasureProgress {frame} {markers} />
{#if frame.goals.length}<div class="goals" aria-label="Live target metrics">
	{#each frame.goals as goal (goal.id)}<ScoreGoalMeter {goal} live />{/each}
</div>{/if}
{@render children?.()}
</div>
<style>
	.readout { display: flex; flex-direction: column; gap: 4px; min-height: 100%; }
	.phase { display:flex; align-items:center; justify-content:space-between; gap:12px; }
	.phase { font:12px/1.3 var(--body); color:var(--lunar-text); }
	.phase span { display:flex; align-items:center; gap:3px; font:11px var(--mono); white-space:nowrap; }
	.goals {
		display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;
		flex: none;
	}
</style>
