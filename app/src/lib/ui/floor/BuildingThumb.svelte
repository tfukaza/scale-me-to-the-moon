<script lang="ts">
	import { paintThumb, SpriteSheets } from '../../floor/paint';

	/** A Buildings picker thumbnail drawn by the same painters as the floor, so it always matches what gets built. */
	let { type, size = 64 }: { type: string; size?: number } = $props();

	let canvas = $state<HTMLCanvasElement>();
	$effect(() => {
		const c = canvas?.getContext('2d');
		if (!c) return;
		const pixels = Math.round(size * (devicePixelRatio || 1));
		canvas!.width = canvas!.height = pixels;
		const sheets: SpriteSheets = new SpriteSheets(() => paintThumb(c, sheets, type, pixels));
		paintThumb(c, sheets, type, pixels);
	});
</script>

<canvas bind:this={canvas} style:width={size + 'px'} style:height={size + 'px'} aria-hidden="true"></canvas>

<style>
	canvas { image-rendering: pixelated; }
</style>
