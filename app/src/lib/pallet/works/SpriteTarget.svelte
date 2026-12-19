<script lang="ts">
	import { spriteHit } from './sprite-hit';
	import type { WorkshopCamera } from '$lib/render/workshop-camera';
	import type { Point } from '../../game/polyline';

	let { camera, left, top, art, frame, at }: {
		camera: WorkshopCamera;
		left: number;
		top: number;
		art: HTMLImageElement;
		frame: readonly number[];
		at: Point;
	} = $props();
	const offset = $derived(camera.frameOffset(at, frame, left, top));
</script>

<!-- The label rounds to CSS pixels. Keep the residual translation in
     the transform with the scale so fractional pitches cannot snap
     adjacent clip paths apart during pointer hit testing. -->
<span data-sprite-target aria-hidden="true"
	style:width={frame[2] + 'px'} style:height={frame[3] + 'px'}
	style:transform={`translate(${offset.x}px, ${offset.y}px) scale(${camera.unit})`}
	style:clip-path={spriteHit(art, frame)}
></span>

<style>
	span {
		position: absolute;
		left: 50%;
		top: 0;
		transform-origin: top left;
	}
</style>
