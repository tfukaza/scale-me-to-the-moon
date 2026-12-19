<script lang="ts">
	import type { Snippet } from 'svelte';
	import { drawFloorStill, type FloorFrame } from '$lib/factory/floor-renderer';

	let { floor, children }: { floor: FloorFrame; children: Snippet } = $props();
	let layer: HTMLDivElement;
	$effect(() => {
		const controller = new AbortController();
		void drawFloorStill(layer, floor, controller.signal);
		return () => controller.abort();
	});
	// Centering the platform can leave the sky half an art pixel out of phase.
	$effect(() => {
		const sky = layer.closest('main');
		if (!sky) return;
		const observer = new ResizeObserver(() => {
			const field = sky.getBoundingClientRect();
			const canvas = layer.getBoundingClientRect();
			const dpr = devicePixelRatio || 1;
			const pitch = Math.max(1, Math.round(canvas.width * dpr / floor.frame.width));
			const phase = (distance: number) => (Math.round(distance * dpr) % pitch) / dpr;
			sky.style.backgroundPosition = phase(canvas.x - field.x) + 'px ' + phase(canvas.y - field.y) + 'px';
		});
		observer.observe(layer);
		observer.observe(sky);
		return () => observer.disconnect();
	});
</script>

<div class="floor" style:width={'calc(' + floor.frame.width + ' * var(--pitch))'}
	style:height={'calc(' + floor.frame.height + ' * var(--pitch))'}>
	<div class="art" bind:this={layer}></div>
	{@render children()}
</div>

<style>
	.floor { flex: none; position: relative; }
	.art, .floor :global(canvas) { width: 100%; height: 100%; }
</style>
