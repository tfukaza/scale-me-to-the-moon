<script lang="ts">
	import { foundationPlate } from '../scene';
	import { brokerHead, brokerPlates, fixedTrack, registerBroker, support } from './broker-floor';
	import SpriteTarget from './SpriteTarget.svelte';
	import type { Foundation, WorkshopCamera } from '$lib/render/workshop-camera';
	import type { Playback } from './playback';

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

	const seats = $derived(registerBroker(camera, base, play.stations[base.pad].broker!));
	const face = $derived(brokerHead(play, base.pad, now, reduced));
</script>

<SpriteTarget {camera} {left} {top} art={images.foundation} frame={foundationPlate} at={seats.rows[0].pivot} />
{#each seats.rows as row, i}
	{#if row.raised}
		{#each brokerPlates as frame}
			<SpriteTarget {camera} {left} {top} art={images['rabbit-rim']} {frame} at={row.pivot} />
		{/each}
		{#if !i && row.line.sharedHead}
			<SpriteTarget {camera} {left} {top} art={images['pallet-frames']} frame={support} at={row.pivot} />
		{/if}
		{#if row.line.sharedHead}
			<SpriteTarget {camera} {left} {top} art={images['pallet-frames']} frame={row.lens} at={row.lamp} />
		{/if}
	{:else}
		<SpriteTarget {camera} {left} {top} art={images.foundation} frame={fixedTrack} at={row.pivot} />
	{/if}
{/each}
<SpriteTarget {camera} {left} {top} art={images[face.sheet]} frame={face.frame} at={seats.head} />
