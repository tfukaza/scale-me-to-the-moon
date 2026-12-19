<script lang="ts">
	import { imagesFor } from '$lib/gallery';
	import type { Entry } from '$lib/gallery/types';
	import { devicePixelRatio } from 'svelte/reactivity/window';
	let {
		entry,
		frame = entry.still ?? 0,
		variant = 0,
		artScale = 7,
		maxZoom,
	}: {
		entry: Entry; frame?: number; variant?: number; artScale?: number;
		/** Largest CSS pixels per art pixel. Art shrinks to fit its frame but never grows past this. */
		maxZoom?: number;
	} = $props();
	let canvas: HTMLCanvasElement;
	let images = $state.raw<Record<string, HTMLImageElement>>();
	let width = $state(0),
		height = $state(0),
		failed = $state(false),
		onscreen = $state(true);
	const dpr = $derived(devicePixelRatio.current ?? 1);
	$effect(() => {
		const item = entry;
		let active = true;
		images = undefined;
		failed = false;
		const visible = new IntersectionObserver(
			(rows) => {
				if (!rows.some((r) => r.isIntersecting)) return;
				visible.disconnect();
				imagesFor(item)
					.then((art) => {
						if (active) images = art;
					})
					.catch((error) => {
						if (active) {
							failed = true;
							console.error('Gallery asset', item.id, error);
						}
					});
			},
			{ rootMargin: '320px' },
		);
		visible.observe(canvas);
		return () => {
			active = false;
			visible.disconnect();
		};
	});
	$effect(() => {
		// Animated tiles skip redraws while scrolled out of view.
		const seen = new IntersectionObserver(([row]) => { onscreen = row.isIntersecting; });
		seen.observe(canvas);
		return () => seen.disconnect();
	});
	$effect(() => {
		const density = dpr;
		const resize = new ResizeObserver(([row]) => {
			// Some browsers expose CSS dimensions in the device box. Only
			// trust that box when it agrees with the display density.
			const device = row.devicePixelContentBoxSize?.[0];
			const span = (css: number, physical?: number) =>
				physical && Math.abs(css * density - physical) < 1 ? physical : Math.round(css * density);
			width = span(row.contentRect.width, device?.inlineSize);
			height = span(row.contentRect.height, device?.blockSize);
		});
		resize.observe(canvas);
		return () => resize.disconnect();
	});
	$effect(() => {
		if (!images || !width || !height || !onscreen) return;
		const fit = Math.min(width / entry.width, height / entry.height, (maxZoom ?? artScale) * dpr);
		// Whole device pixels keep the art crisp. Only art larger than its
		// frame draws below one device pixel per art pixel.
		const zoom = maxZoom !== undefined && fit < 1 ? fit : Math.max(1, Math.floor(fit));
		const c = canvas.getContext('2d')!;
		if (canvas.width !== width) canvas.width = width;
		if (canvas.height !== height) canvas.height = height;
		c.clearRect(0, 0, width, height);
		c.imageSmoothingEnabled = zoom < 1;
		c.save();
		c.translate(Math.floor((width - entry.width * zoom) / 2), Math.floor((height - entry.height * zoom) / 2));
		c.scale(zoom, zoom);
		try {
			entry.draw(c, images, frame, variant);
			canvas.dataset.ready = 'true';
		} finally {
			c.restore();
		}
	});
</script>

<canvas bind:this={canvas} data-entity={entry.id} aria-hidden="true"></canvas>
{#if failed}<span>Art unavailable</span>{/if}

<style>
	canvas {
		width: 100%;
		height: 100%;
		display: block;
		image-rendering: pixelated;
	}
	span {
		position: absolute;
		top: 50%;
		left: 0;
		right: 0;
		text-align: center;
		color: var(--lunar-amber);
	}
</style>
