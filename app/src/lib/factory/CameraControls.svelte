<script lang="ts">
	import PixelIcon from './PixelIcon.svelte';

	let { controls }: {
		controls?: {
			readonly canZoomOut: boolean;
			readonly canZoomIn: boolean;
			zoomBy: (direction: number) => void;
			fitNetwork: () => void;
			rotateView?: () => void;
			readonly canRotate?: boolean;
		};
	} = $props();
</script>

<div class="camera-keys" role="group" aria-label="Camera controls">
	<button type="button" aria-label="Zoom out" data-hud-tip="Zoom out" disabled={!controls?.canZoomOut}
		onclick={() => controls?.zoomBy(-1)}><PixelIcon name="Minus" size={15} /></button>
	<button type="button" aria-label="Fit to view" data-hud-tip="Fit to view" disabled={!controls}
		onclick={() => controls?.fitNetwork()}><PixelIcon name="Scan" size={15} /></button>
	<button type="button" aria-label="Zoom in" data-hud-tip="Zoom in" disabled={!controls?.canZoomIn}
		onclick={() => controls?.zoomBy(1)}><PixelIcon name="Plus" size={15} /></button>
	{#if controls?.rotateView}
		<button type="button" aria-label="Rotate view 90° clockwise" data-hud-tip="Rotate view 90° clockwise"
			disabled={!controls.canRotate} onclick={() => controls?.rotateView?.()}>
			<PixelIcon name="RotateCcw" class="clockwise" size={15} />
		</button>
	{/if}
</div>

<style>
	.camera-keys { display: flex; gap: 2px; }
	button {
		display: grid;
		place-items: center;
		width: var(--camera-key-width, 30px);
		height: var(--camera-key-height, 28px);
		padding: 0;
		border: 1px solid transparent;
		background: transparent;
		color: var(--lunar-text);
	}
	button:hover:enabled { background: var(--lunar-raised); border-color: var(--lunar-rim); }
	button :global(.clockwise) { transform: scaleX(-1); }
</style>
