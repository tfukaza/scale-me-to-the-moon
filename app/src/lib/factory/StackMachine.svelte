<script lang="ts">
	import type { StackArt } from '../technologies';
	import { machineSprite } from './machine-sprites';
	import { foundationSheet } from './floor-exhaust';
	import { idleHold, workHold, liftFrames } from './machine-cycle';
	import { animationFrameMs } from '../ui/animation-frames';

	let { art, active = false, running = false, overloaded = false }: {
		art?: StackArt; active?: boolean; running?: boolean; overloaded?: boolean;
	} = $props();
	const sprite = $derived(machineSprite('client', 1, art));
</script>

<span class="mount" aria-hidden="true" style:background-image={'url(' + foundationSheet + ')'}>
	{#if art === 'rabbitmq'}
		<span class="rail" style:background-image={'url(' + foundationSheet + ')'}></span>
	{/if}
	<span class="stack-machine" class:active class:running class:overloaded
		style:animation-duration={(overloaded ? workHold * 6 : active ? liftFrames : idleHold * 6) * animationFrameMs + 'ms'}
		style:background-image={'url(' + sprite.motionUrl + ')'}></span>
</span>

<style>
	.mount, .rail {
		--unit: var(--art-unit, 1px);
		width: calc(160 * var(--unit));
		height: calc(160 * var(--unit));
		background: 0 0 / 600% 100% no-repeat;
		image-rendering: pixelated;
	}
	.mount { display: block; position: relative; }
	.rail {
		position: absolute;
		top: calc(-16 * var(--unit));
		left: 0;
		background-position-x: calc(-160 * var(--unit));
	}
	.stack-machine {
		position: absolute;
		top: calc(-6 * var(--unit));
		left: calc(12 * var(--unit));
		width: calc(136 * var(--unit));
		height: calc(132 * var(--unit));
		background-size: 600% 300%;
		background-repeat: no-repeat;
		image-rendering: pixelated;
		animation: cycle steps(6, end) infinite paused;
	}
	.active { background-position-y: 50%; }
	.overloaded { background-position-y: 100%; }
	.running { animation-play-state: running; }
	@keyframes cycle { to { background-position-x: 120%; } }
	@media (prefers-reduced-motion: reduce) { .stack-machine { animation: none; } }
</style>
