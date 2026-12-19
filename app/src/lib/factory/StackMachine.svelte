<script lang="ts">
	import type { StackArt } from '../technologies';
	import { drawDeskPlatform, serviceArt, serviceCell } from './desk-platform';
	import { machineSprite } from './machine-sprites';
	import { drawDeskVault, vaultArt, vaultCell } from './desk-postgres';
	import { foundationSheet } from './floor-exhaust';
	import { idleHold, workHold, liftFrames } from './machine-cycle';
	import { animationFrameMs } from '../ui/animation-frames';

	let { art, active = false, running = false, overloaded = false }: {
		art?: StackArt; active?: boolean; running?: boolean; overloaded?: boolean;
	} = $props();
	const sprite = $derived(machineSprite('client', 1, art));
	let canvas = $state<HTMLCanvasElement>();
	$effect(() => {
		const vault = sprite.vault;
		const ctx = canvas?.getContext('2d');
		if (!ctx) return;
		if (sprite.platform) {
			const alarm = overloaded;
			let disposed = false;
			const images = new Map<string, HTMLImageElement>();
			void Promise.all(serviceArt.map(async url => {
				const image = new Image();
				image.src = url;
				await image.decode();
				images.set(url, image);
			})).then(() => {
				if (disposed) return;
				ctx.clearRect(0, 0, serviceCell.width, serviceCell.height);
				drawDeskPlatform(ctx, images, serviceCell.x, serviceCell.y, 0, alarm);
			});
			return () => { disposed = true; };
		}
		if (!vault) return;
		const image = new Image();
		image.onload = () => {
			ctx.clearRect(0, 0, vaultCell.width, vaultCell.height);
			drawDeskVault(ctx, image, vault, vaultCell.x, vaultCell.y);
		};
		image.src = vaultArt;
		return () => { image.onload = null; };
	});
</script>

<span class="mount" aria-hidden="true" style:background-image={sprite.platform ? 'none' : 'url(' + foundationSheet + ')'}>
	{#if art === 'rabbitmq'}
		<span class="rail" style:background-image={'url(' + foundationSheet + ')'}></span>
	{/if}
	{#if sprite.platform}
		<canvas class="platform" bind:this={canvas} width={serviceCell.width} height={serviceCell.height}></canvas>
	{:else if sprite.vault}
		<canvas bind:this={canvas} width={vaultCell.width} height={vaultCell.height}></canvas>
	{:else}
		<span class="stack-machine" class:active class:running class:overloaded
			style:animation-duration={(overloaded ? workHold * 6 : active ? liftFrames : idleHold * 6) * animationFrameMs + 'ms'}
			style:background-image={'url(' + sprite.motionUrl + ')'}></span>
	{/if}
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
	canvas {
		position: absolute;
		top: calc(-22 * var(--unit));
		left: 0;
		width: 100%;
		height: 100%;
		image-rendering: pixelated;
	}
	canvas.platform {
		width: calc(256 * var(--unit));
		height: calc(168 * var(--unit));
		top: var(--unit);
		left: calc(-48 * var(--unit));
	}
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
