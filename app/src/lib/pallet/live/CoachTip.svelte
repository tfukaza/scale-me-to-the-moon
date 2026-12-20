<script lang="ts">
	/** One coach tip: a yellow note beside the control it names, with a pulsing ring on that control. */
	let { text, step, total, box }: {
		text: string;
		step: number;
		total: number;
		/** The target on screen, or undefined to dock the tip above the toolbar. */
		box?: { x: number; y: number; w: number; h: number };
	} = $props();

	let width = $state(0), height = $state(0);
	let screen = $state({ w: 0, h: 0 });

	const gap = 12;
	const placed = $derived.by(() => {
		const { w, h } = screen;
		if (!box || !w) return { left: (w - width) / 2, top: h - height - 64, arrow: undefined };
		// Above a target in the lower half of the screen, below one in the upper half.
		const above = box.y + box.h / 2 > h / 2;
		const top = above ? box.y - height - gap : box.y + box.h + gap;
		const left = Math.max(8, Math.min(w - width - 8, box.x + box.w / 2 - width / 2));
		return { left, top: Math.max(8, Math.min(h - height - 8, top)), arrow: { x: box.x + box.w / 2 - left, above } };
	});
</script>

<svelte:window bind:innerWidth={screen.w} bind:innerHeight={screen.h} />

{#if box}
	<div class="ring" style:left={box.x - 4 + 'px'} style:top={box.y - 4 + 'px'} style:width={box.w + 8 + 'px'} style:height={box.h + 8 + 'px'}></div>
{/if}
<div class="coach" role="status" aria-live="polite" bind:clientWidth={width} bind:clientHeight={height}
	style:left={placed.left + 'px'} style:top={placed.top + 'px'}>
	<span class="count">{step} / {total}</span>
	<p>{text}</p>
	{#if placed.arrow}
		<span class="arrow" class:down={placed.arrow.above} style:left={Math.max(10, Math.min(width - 10, placed.arrow.x)) + 'px'}></span>
	{/if}
</div>

<style>
	.coach {
		position: fixed;
		z-index: 6;
		max-width: 280px;
		padding: 6px 10px;
		background: var(--tooltip-paper, #ffffe1);
		border: 1px solid #0a0a0a;
		pointer-events: none;
	}
	.count { display: block; font: 11px 'Space Mono', monospace; opacity: 0.6; }
	p { margin: 2px 0 0; font-size: 13px; line-height: 1.35; }
	.arrow {
		position: absolute;
		bottom: 100%;
		width: 0;
		height: 0;
		transform: translateX(-50%);
		border: 7px solid transparent;
		border-bottom-color: #0a0a0a;
	}
	.arrow.down { bottom: auto; top: 100%; border-bottom-color: transparent; border-top-color: #0a0a0a; }
	.ring {
		position: fixed;
		z-index: 6;
		box-sizing: border-box;
		border: 2px solid var(--lunar-blue, #2f6fde);
		pointer-events: none;
		animation: pulse 1.1s ease-in-out infinite;
	}
	@keyframes pulse { 50% { opacity: 0.25; } }
	@media (prefers-reduced-motion: reduce) { .ring { animation: none; } }
</style>
