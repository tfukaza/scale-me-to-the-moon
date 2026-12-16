<script lang="ts">
	import { spriteHit } from './sprite-hit';
	import { groundOffset, type WorkshopCamera } from './workshop-camera';
	import type { Point } from '../../game/polyline';

	let { camera, left, top, art, frame, at }: {
		camera: WorkshopCamera;
		left: number;
		top: number;
		art: HTMLImageElement;
		frame: readonly number[];
		at: Point;
	} = $props();
</script>

<!-- The label rounds to CSS pixels. Keep the residual translation in
     the transform with the scale so fractional pitches cannot snap
     adjacent clip paths apart during pointer hit testing. -->
<span aria-hidden="true"
	style:width={frame[2] + 'px'} style:height={frame[3] + 'px'}
	style:transform={`translate(${(at.x + frame[4]) * camera.unit - left}px, ${(at.y + frame[5] - groundOffset) * camera.unit - top}px) scale(${camera.unit})`}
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
