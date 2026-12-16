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

<!-- Label placement rounds to CSS pixels. Restore the precise native
     registration of this layer inside its existing keyboard/drag target. -->
<span aria-hidden="true"
	style:left={`calc(50% + ${(at.x + frame[4]) * camera.unit - left}px)`}
	style:top={(at.y + frame[5] - groundOffset) * camera.unit - top + 'px'}
	style:width={frame[2] + 'px'} style:height={frame[3] + 'px'}
	style:transform={'scale(' + camera.unit + ')'} style:clip-path={spriteHit(art, frame)}
></span>

<style>
	span {
		position: absolute;
		transform-origin: top left;
	}
</style>
