<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import { paintRoofGrip, roofGripFrame, type RoofGripAxis } from './roof-grip';

	let { axis, facing = axis, left, top, unit = '1px', ...events }: {
		axis: RoofGripAxis;
		facing?: RoofGripAxis;
		left: string;
		top: string;
		unit?: string;
	} & Pick<HTMLButtonAttributes, 'title' | 'onpointerdown' | 'onpointermove' | 'onpointerup' |
		'onpointercancel' | 'onlostpointercapture' | 'onkeydown'> = $props();
	const frame = roofGripFrame;
</script>

<button type="button" class="roof-grip" data-roof-resize={axis} data-facing={facing} style:left style:top style:--unit={unit}
	aria-label={'Resize server platform ' + axis} {...events}>
	<canvas width={frame.width} height={frame.height} aria-hidden="true"
		{@attach canvas => {
			const context = canvas.getContext('2d')!;
			context.clearRect(0, 0, frame.width, frame.height);
			paintRoofGrip(context, frame.x, frame.y, facing);
		}}></canvas>
</button>

<style>
	.roof-grip {
		--sill-span: max(9.5px, calc(10.5 * var(--unit)));
		--sill-top: calc(var(--sill-span) + 1px);
		position: absolute;
		z-index: 9;
		width: max(32px, calc(36 * var(--unit)));
		height: max(28px, calc(28 * var(--unit)));
		transform: translate(-50%, calc(-1 * var(--sill-top)));
		background: transparent;
		padding: 0;
		border: 0;
		box-shadow: none;
		pointer-events: none;
		touch-action: none;
		cursor: nwse-resize;
	}
	.roof-grip[data-facing="height"] { cursor: nesw-resize; }
	.roof-grip::before {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: auto;
		clip-path: polygon(0 calc(2 * var(--sill-span)), 100% 0, 100% 100%, 0 100%);
	}
	.roof-grip[data-facing="height"]::before {
		clip-path: polygon(0 0, 100% calc(2 * var(--sill-span)), 100% 100%, 0 100%);
	}
	.roof-grip canvas {
		display: block;
		position: absolute;
		width: calc(29 * var(--unit));
		height: calc(23 * var(--unit));
		top: calc(var(--sill-top) - 10 * var(--unit));
		left: calc(50% - 14 * var(--unit));
		pointer-events: none;
		image-rendering: pixelated;
	}
	.roof-grip:focus-visible { outline: none; }
	.roof-grip:is(:hover, :focus-visible, :active) canvas { filter: brightness(1.55); }
	.roof-grip:focus-visible canvas { filter: brightness(2); }
	@media (pointer: coarse) {
		.roof-grip {
			--sill-span: max(13px, calc(10.5 * var(--unit)));
			width: max(44px, calc(36 * var(--unit)));
			height: max(42px, calc(28 * var(--unit)));
		}
	}
</style>
