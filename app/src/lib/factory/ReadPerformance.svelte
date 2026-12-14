<script lang="ts">
	import PixelIcon from './PixelIcon.svelte';
	import GoalStatus from './GoalStatus.svelte';
	let { title, target, samples }: { title: string; target: number; samples: {label: string; percent: number | null}[] } = $props();
	const bottom = $derived(27 + samples.length * 57);
	const description = $derived(samples.map(s => s.label + ': ' + (s.percent === null ? 'No sample' : s.percent.toLocaleString() + '%')).join('. ') + '. Target: ' + target + '%.');
</script>

<figure class="read-performance" aria-label={title}>
	<figcaption>
		<h2><PixelIcon name="Timer" size={18} /> {title}</h2>
		{#if samples.some(s => s.percent !== null && s.percent < target)}
			<GoalStatus met={false} />
		{:else if samples.length && samples.every(s => s.percent !== null)}<GoalStatus met={true} />{/if}
	</figcaption>
	<svg class="benchmark-plot" width="100%" height={bottom + 29} role="img" aria-label={description}>
		<title>{title}</title>
		<rect class="plot-surface" x="0" y="27" width="100%" height={samples.length * 57} />
		{#each [0, 25, 50, 75, 100] as tick}
			<line class="gridline" x1={tick + '%'} x2={tick + '%'} y1="27" y2={bottom + 5} />
			<text class="axis-tick" x={tick + '%'} y={bottom + 21} text-anchor={tick === 0 ? 'start' : tick === 100 ? 'end' : 'middle'}>{tick}%</text>
		{/each}
		{#if samples.length > 1}<line class="gridline" x1="0" x2="100%" y1="84" y2="84" />{/if}
		{#each samples as sample, i}
			{@const rowTop = 27 + 57 * i}
			<text class="series-name" x="8" y={rowTop + 17}>{sample.label}</text>
			{#if sample.percent !== null}
				<rect class="result-bar" class:below={sample.percent < target} x="0" y={rowTop + 25} width={sample.percent + '%'} height="22" />
				<line class="result-edge" class:below={sample.percent < target} x1={sample.percent + '%'} x2={sample.percent + '%'} y1={rowTop + 25} y2={rowTop + 47} />
				<text class="series-value" class:below={sample.percent < target} x={sample.percent + '%'} dx={sample.percent > 72 ? -8 : 8} text-anchor={sample.percent > 72 ? 'end' : 'start'} y={rowTop + 43}>{sample.percent.toLocaleString('en-US', {maximumFractionDigits:2})}%</text>
			{:else}<text class="series-value" x="8" y={rowTop + 43}>No sample</text>{/if}
		{/each}
		<g class="goal-mark">
			<line x1={target + '%'} x2={target + '%'} y1="17" y2={bottom} />
			<rect x={target + '%'} y="12" width="6" height="6" transform="translate(-3 0)" />
			<text x={target + '%'} dx="-7" y="18" text-anchor="end">{target}% target</text>
		</g>
	</svg>
</figure>

<style>
	.read-performance { margin:0; min-width:0; padding:clamp(9px,1.5vw,14px); background:var(--lunar-inset); border:1px solid var(--lunar-edge); }
	figcaption { display:flex; align-items:start; justify-content:space-between; gap:6px; }
	h2 { display:flex; align-items:center; gap:6px; margin:0; color:var(--lunar-light); font:600 clamp(17px,2vw,24px)/1.2 var(--lunar-pixel); }
	h2 :global(svg) { color: var(--lunar-cyan); }
	.benchmark-plot { display: block; margin-top: 6px; }
	.benchmark-plot line, .benchmark-plot rect { shape-rendering: crispEdges; }
	.plot-surface { fill: var(--lunar-raised); }
	.gridline { stroke: var(--lunar-edge); }
	.axis-tick { fill: var(--lunar-muted); font: 12px var(--mono); }
	.series-name { fill: var(--lunar-text); font: 17px var(--lunar-pixel); }
	.result-bar { fill: var(--lunar-mint); }
	.series-value { fill: var(--lunar-light); }
	.result-bar.below, .series-value.below { fill: var(--lunar-coral); }
	.result-edge { stroke: var(--lunar-mint); stroke-width: 2; }
	.result-edge.below { stroke: var(--lunar-coral); }
	.series-value { paint-order:stroke; stroke:var(--lunar-inset); stroke-width:3px; font: 600 24px var(--lunar-pixel); }
	.goal-mark { fill: var(--lunar-amber); font: 600 18px var(--lunar-pixel); }
	.goal-mark line { stroke: var(--lunar-amber); stroke-width: 2; stroke-dasharray: 5 3; }
</style>
