<script lang="ts">
	let {
		values,
		color = '#9ac49d',
		low = 0,
		high = 120,
		large = false,
	}: { values: number[]; color?: string; low?: number; high?: number; large?: boolean } = $props();
	const width = $derived(large ? 600 : 118),
		height = $derived(large ? 66 : 32);
	const xy = $derived(
		values.map((v, i) => [
			(i * width) / Math.max(1, values.length - 1),
			height - 3 - (height - 6) * Math.min(1, Math.max(0, (v - low) / (high - low || 1))),
		]),
	);
	const points = $derived(xy.map((p) => p.join(',')).join(' '));
</script>

<svg
	aria-hidden="true"
	preserveAspectRatio="none"
	viewBox={'0 0 ' + width + ' ' + height}
	style:color
>
	{#if large}{#each [6, 31, 59] as y}<line
				x1="0"
				x2={width}
				y1={y}
				y2={y}
				stroke="#3a4346"
				stroke-dasharray="3 5"
			/>{/each}{/if}
	{#if points}<polygon
			points={'0,' + height + ' ' + points + ' ' + width + ',' + height}
			fill="currentColor"
			opacity={large ? 0.08 : 0.09}
		/><polyline
			{points}
			fill="none"
			stroke="currentColor"
			stroke-linejoin="round"
			vector-effect="non-scaling-stroke"
			stroke-width={large ? 1.8 : 1.5}
		/>{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
