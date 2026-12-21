<script lang="ts">
	import { paintThumb, SpriteSheets } from '../../floor/paint';

	/** A Buildings picker thumbnail drawn by the same painters as the floor, so it always matches what gets built. */
	let { type, size = 64, level = 1, replica = false }: { type: string; size?: number; level?: number; replica?: boolean } = $props();

	let canvas = $state<HTMLCanvasElement>();
	let repaint: (() => void) | undefined;
	const sheets = new SpriteSheets(() => repaint?.());
	$effect(() => {
		const c = canvas?.getContext('2d');
		if (!c) return;
		const shown = type, pixels = Math.round(size * (devicePixelRatio || 1));
		canvas!.width = canvas!.height = pixels;
		// A sheet can finish loading after the thumbnail has gone, or shows another building.
		const performance = level, readOnly = replica;
		repaint = () => paintThumb(c, sheets, shown, pixels, performance, readOnly);
		repaint();
		return () => { repaint = undefined; };
	});
</script>

<canvas bind:this={canvas} style:width={size + 'px'} style:height={size + 'px'} aria-hidden="true"></canvas>

<style>
	canvas { image-rendering: pixelated; }
</style>
