<script lang="ts">
	import { localArt } from './local-machine';
	import {
		bedGrip, bedLift, modelBedSink, modelDrive, modelIntakeShare, modelScanPhase,
		renderBeds, renderLevels, scanHead, taskArt,
	} from './task-machine';
	import { atOffset, type Foundation, type WorkshopCamera } from '$lib/render/workshop-camera';
	import SpriteTarget from './SpriteTarget.svelte';
	import type { Playback } from './playback';
	import bench from './task-machine.json';
	import tools from './local-machine.json';

	let { camera, base, left, top, images, play, now, reduced }: {
		camera: WorkshopCamera;
		base: Foundation;
		left: number;
		top: number;
		images: Record<string, HTMLImageElement>;
		play: Playback;
		now: number;
		reduced: boolean;
	} = $props();

	const slots = $derived(play.receipt.fitted?.[base.pad]?.tier ?? 1);
	const worker = $derived(play.stations[base.pad].worker);
	const art = $derived(images[taskArt]);
	const levels = $derived(Array.from({ length: renderLevels(slots) }, (_, i) =>
		camera.anchor(atOffset(base, 0, 0, i * bench.model.tier))));
	const hood = $derived(camera.anchor(atOffset(base, 0, 0,
		(levels.length - 1) * bench.model.tier + bench.model.crown)));
	const drive = $derived.by(() => {
		void now;
		return modelDrive(worker, reduced, play.pace);
	});

	// The trace updates in place. Use the same playhead as the canvas.
	function motionAt(slot: number, time: number) {
		void time;
		const job = worker?.slots[slot];
		const intake = modelIntakeShare(job, play.pace);
		const phase = modelScanPhase(worker, slot, intake, reduced);
		return {
			lift: bedLift(phase),
			grip: bedGrip(phase),
			sink: modelBedSink(worker, slot, intake, reduced, play.pace),
			head: job ? scanHead(job, phase, play.pace) : 0,
		};
	}
</script>

<SpriteTarget {camera} {left} {top} {art} at={levels[0]} frame={bench.modelBase[0]} />
{#each levels as at, level}
	<SpriteTarget {camera} {left} {top} {art} {at} frame={bench.modelTier[0]} />
	{#each renderBeds as mount, side}
		{@const slot = level * renderBeds.length + side}
		{#if slot < slots}
			{@const { lift, grip, sink, head } = motionAt(slot, now)}
			{@const tray = { x: at.x, y: at.y - lift }}
			<SpriteTarget {camera} {left} {top} {art} {at} frame={mount.well} />
			<SpriteTarget {camera} {left} {top} {art} {at} frame={mount.lip} />
			{#if !sink}
				<SpriteTarget {camera} {left} {top} {art} {at} frame={mount.bed[lift]} />
				<SpriteTarget {camera} {left} {top} {art} at={tray} frame={mount.back[grip]} />
				<SpriteTarget {camera} {left} {top} {art} at={tray} frame={mount.front[grip]} />
			{/if}
			<SpriteTarget {camera} {left} {top} {art} {at} frame={mount.head[head]} />
			<SpriteTarget {camera} {left} {top} {art} {at} frame={mount.dial[0]} />
		{:else}
			<SpriteTarget {camera} {left} {top} {art} {at} frame={mount.closed} />
		{/if}
	{/each}
{/each}
<SpriteTarget {camera} {left} {top} {art} at={levels[levels.length - 1]} frame={bench.modelCap[0]} />
<SpriteTarget {camera} {left} {top} art={images[localArt]} at={hood} frame={tools.machines.blender[slots ? 1 : 0]} />
{#if slots}
	<SpriteTarget {camera} {left} {top} art={images[localArt]} at={hood} frame={drive} />
{/if}
