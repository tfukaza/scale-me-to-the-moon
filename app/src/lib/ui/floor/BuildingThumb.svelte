<script lang="ts">
	import { paintThumb, SpriteSheets } from '../../floor/paint';

	/** A Buildings picker thumbnail drawn by the same painters as the floor, so it always matches what gets built. */
	let { type, size = 64 }: { type: string; size?: number } = $props();

	let canvas = $state<HTMLCanvasElement>();
	$effect(() => {
		const c = canvas?.getContext('2d');
		if (!c) return;
		const shown = type, pixels = Math.round(size * (devicePixelRatio || 1));
		canvas!.width = canvas!.height = pixels;
		// A sheet can finish loading after the thumbnail has gone, or shows another building.
		let gone = false;
		const sheets: SpriteSheets = new SpriteSheets(() => { if (!gone) paintThumb(c, sheets, shown, pixels); });
		paintThumb(c, sheets, shown, pixels);
		return () => { gone = true; };
	});
</script>

<canvas bind:this={canvas} style:width={size + 'px'} style:height={size + 'px'} aria-hidden="true"></canvas>

<style>
	canvas { image-rendering: pixelated; }
</style>
