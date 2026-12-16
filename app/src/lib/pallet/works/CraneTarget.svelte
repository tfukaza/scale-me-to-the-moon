<script lang="ts">
	import { modemArt, modemPose, turntable } from './modem';
	import { foundationPlate } from '../scene';
	import SpriteTarget from './SpriteTarget.svelte';
	import { uplinkArt, uplinkPose } from './uplink';
	import { frames, landing, prints } from './uplink.json';
	import type { WorldPoint, WorkshopCamera } from './workshop-camera';
	import type { Playback } from './playback';

	let { camera, base, left, top, images, play, now, reduced }: {
		camera: WorkshopCamera;
		base: WorldPoint;
		left: number;
		top: number;
		images: Record<string, HTMLImageElement>;
		play: Playback;
		now: number;
		reduced: boolean;
	} = $props();

	const arm = $derived(turntable(camera, base));
	const dock = $derived(camera.anchor(base));
	const screen = $derived(play.pace.screenAt(now));
	const angle = $derived(modemPose(screen, reduced || now === 0));
	const sender = $derived(play.dock?.sender);
	const lift = $derived.by(() => {
		const reply = play.liftReply;
		const fixed = reduced || now === play.receipt.duration || play.chosen?.bufferFull || (reply && play.chosen === reply);
		return uplinkPose(reply, play.dock, screen, fixed ? undefined : play.pace);
	});
</script>

<SpriteTarget {camera} {left} {top} art={images[modemArt]} frame={arm.rig.frames[angle]} at={arm.bearing} />
<SpriteTarget {camera} {left} {top} art={images.foundation} frame={foundationPlate} at={dock} />
<SpriteTarget {camera} {left} {top} art={images[uplinkArt]} frame={frames[sender ? 0 : lift]} at={dock} />
{#if sender?.landing}
	<SpriteTarget {camera} {left} {top} art={images[uplinkArt]} frame={landing.plate} at={dock} />
{/if}
{#if sender && lift}
	<SpriteTarget {camera} {left} {top} art={images[uplinkArt]} frame={prints[lift - 1]} at={dock} />
{/if}
