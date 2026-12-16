<script lang="ts">
	import { devicePixelRatio } from 'svelte/reactivity/window';
	import { alignedSpan } from '$lib/factory/pixel-density';
	import type { Sample } from '$lib/pallet/cargo-index';

	let { item, img, position }: { item: Sample; img: HTMLImageElement; position: number } = $props();
	let bounds = $state('');
	const ratio = $derived(devicePixelRatio.current ?? 1);
	const unit = $derived(Math.max(1, Math.round(ratio)) / ratio);
	const width = $derived(alignedSpan(48, unit));
	const height = $derived(alignedSpan(70, unit));
	const pose = $derived(item.poses === 1 ? 0 : Math.round(position * (item.poses - 1) / 100));

	// Measure the visible artwork, including its outline, instead of quoting
	// transparent padding or adding together the layers of a loaded tray.
	function paint(el: HTMLCanvasElement, width: number, height: number) {
		const context = el.getContext('2d', { willReadFrequently: true })!;
		context.imageSmoothingEnabled = false;
		context.clearRect(0, 0, width, height);
		item.paint(context, img, Math.floor(width / 2), height - 12, pose);
		const pixels = context.getImageData(0, 0, width, height).data;
		let left = width, right = -1, top = height, bottom = -1;
		for (let i = 3; i < pixels.length; i += 4) {
			if (!pixels[i]) continue;
			const x = (i >> 2) % width, y = Math.floor((i >> 2) / width);
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
		}
		const size = right < 0 ? 'Empty' : (right - left + 1) + ' × ' + (bottom - top + 1) + ' px';
		const frame = item.poses > 1 ? ' · ' + (pose + 1) + '/' + item.poses : '';
		bounds = size + frame;
	}
</script>

<figure>
	<canvas {width} {height} aria-hidden="true"
		style:width={'calc(' + width + ' * var(--pitch))'}
		style:height={'calc(' + height + ' * var(--pitch))'}
		{@attach el => paint(el, width, height)}></canvas>
	<figcaption>{item.name}<small>{bounds}</small></figcaption>
</figure>

<style>
	figure {
		display: grid;
		grid-template-rows: auto 1fr;
		justify-items: center;
		background: var(--lunar-inset);
		padding-bottom: 10px;
		margin: 0;
	}
	canvas { image-rendering: pixelated; }
	figcaption { font-size: 12px; padding: 0 3px; text-align: center; align-self: center; }
	figure small { display: block; font-size: 10px; color: var(--lunar-stone); margin-top: 4px; }
</style>
