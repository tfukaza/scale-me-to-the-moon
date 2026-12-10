<script lang="ts">
	import { onMount } from 'svelte';
	import { pixelLine } from './pixel-line';
	let {
		values,
		color = '#dfc49c',
		unitLabel = '',
		low = 0,
		high = 120,
		large = false,
	}: { values: (number | null)[]; color?: string; low?: number; high?: number; large?: boolean; unitLabel?: string } = $props();
	const latest = $derived(values.at(-1));
	const endpoint = $derived(latest == null ? 'No sample' : latest.toLocaleString() + (unitLabel ? ' ' + unitLabel : ''));
	const fraction = $derived(Math.min(1, Math.max(0, ((latest ?? low) - low) / (high - low || 1))));
	let host: HTMLDivElement, canvas: HTMLCanvasElement;
	let width = $state(0),
		height = $state(0),
		unit = $state(1);
	onMount(() => {
		const measure = () => {
			const dpr = window.devicePixelRatio || 1;
			unit = Math.max(1, Math.round(dpr)) / dpr;
			width = Math.ceil(host.clientWidth / unit);
			height = Math.ceil(host.clientHeight / unit);
		};
		const observer = new ResizeObserver(measure);
		observer.observe(host);
		window.addEventListener('resize', measure);
		measure();
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', measure);
		};
	});
	$effect(() => {
		if (!width || !height) return;
		const ctx = canvas.getContext('2d')!;
		ctx.clearRect(0, 0, width, height);
		if (large) {
			ctx.fillStyle = '#514438';
			for (const pos of [0.1, 0.5, 0.9]) {
				for (let x = 0; x < width; x += 8) ctx.fillRect(x, Math.round(pos * height), 3, 1);
			}
		}
		ctx.fillStyle = color;
		let lastX = 0,
			lastY = 0;
		let connected = false;
		values.forEach((v, i) => {
			if (v === null) {
				connected = false;
				return;
			}
			const x = Math.round((i * (width - 1)) / Math.max(1, values.length - 1));
			const y = Math.round(
				height - 3 - (height - 6) * Math.min(1, Math.max(0, (v - low) / (high - low || 1))),
			);
			if (connected) pixelLine(ctx, lastX, lastY, x, y, large ? 2 : 1);
			else ctx.fillRect(x, y, 1, 1);
			lastX = x;
			lastY = y;
			connected = true;
		});
	});
</script>

<div class="plot-layout" class:large role={large ? 'img' : undefined} aria-hidden={!large} aria-label={large ? 'Latest: ' + endpoint + '. Scale ' + low + ' to ' + high + ' ' + unitLabel : undefined}>
	<div class="drawing" bind:this={host} aria-hidden="true">
	<canvas
		bind:this={canvas}
		{width}
		{height}
		style:width={width * unit + 'px'}
		style:height={height * unit + 'px'}
	></canvas>
	</div>
	{#if large}
		<span class="endpoint" style:top={(1 - fraction) * 100 + '%'} style:transform={'translateY(-' + (1 - fraction) * 100 + '%)'}>{endpoint}</span>
	{/if}
</div>

<style>
	.plot-layout, .drawing {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.large { display:grid; grid-template-columns:minmax(0,1fr) 8ch; }
	.endpoint { position:absolute; right:0; width:8ch; padding-left:4px; font:11px/1.1 var(--mono); color:var(--lunar-text); }
	canvas {
		position: absolute;
		inset: 0;
		image-rendering: pixelated;
	}
</style>
