<script lang="ts">
	import { foundationPlate } from '../scene';
	import { gpuArt, gpuBody, gpuClearing, gpuFlags, gpuPose, gpuSill, gpuSockets } from './gpu-floor';
	import { cargoArt, cartonFrame, boxSeat } from '../cargo';
	import type { Foundation, WorkshopCamera } from '$lib/render/workshop-camera';
	import SpriteTarget from './SpriteTarget.svelte';
	import type { Playback } from './playback';

	let { camera, base, left, top, images, play, now, reduced, installed, tracedSlot }: {
		camera: WorkshopCamera;
		base: Foundation;
		left: number;
		top: number;
		images: Record<string, HTMLImageElement>;
		play: Playback;
		now: number;
		reduced: boolean;
		installed: number;
		tracedSlot?: number;
	} = $props();

	const pivot = $derived(camera.anchor(base));
	const seats = $derived(gpuSockets.map(({ x, y }) => ({ x: pivot.x + x, y: pivot.y + y })));
	const count = $derived(play.receipt.fitted?.[base.pad]?.tier ?? 0);
	const worker = $derived(play.stations[base.pad].worker);
	const art = $derived(images[gpuArt]);
	const cartons = [1, 2].map((version) => {
		const [x, y, w, h, dx, dy] = cartonFrame(version);
		return [x, y, w, h, dx, dy + boxSeat];
	});
	function jobAt(slot: number, time: number) {
		const job = worker?.slots[slot];
		return job && job.at <= time ? job : undefined;
	}
	function releaseAt(slot: number, time: number) {
		void time;
		return worker?.socketRelease(slot);
	}
</script>

<SpriteTarget {camera} {left} {top} art={images.foundation} frame={foundationPlate} at={pivot} />
<SpriteTarget {camera} {left} {top} {art} frame={gpuBody} at={pivot} />
<!-- The jackets and jaws always stay within the chassis silhouette.
     Only a raised load and its pennant can extend over the rear edge. -->
{#each seats as at, slot}
	{@const job = jobAt(slot, now)}
	{@const spent = !job && !reduced ? releaseAt(slot, now) : undefined}
	{@const clearing = gpuClearing(worker, spent, play.pace.screenAt(now), play.pace)}
	{@const pose = gpuPose(slot, count, installed, job, now, reduced, clearing)}
	{#if 'back' in pose}
		{#if pose.lift >= gpuSill}
			<SpriteTarget {camera} {left} {top} art={images[cargoArt]} at={{ x: at.x, y: at.y - pose.lift }}
				frame={cartons[Number(((job ?? spent)?.version ?? 1) >= 2)]} />
		{/if}
		{#if slot === tracedSlot}
			<SpriteTarget {camera} {left} {top} {art} {at} frame={gpuFlags[slot]} />
		{/if}
	{/if}
{/each}
