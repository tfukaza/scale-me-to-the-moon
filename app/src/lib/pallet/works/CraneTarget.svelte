<script lang="ts">
	import { modemArt, modemPose, turntable } from './modem';
	import SpriteTarget from './SpriteTarget.svelte';
	import type { StreamTicket } from './stream-trace';
	import { teletypeArt, printerAt } from './stream-printer';
	import { signArt, signFrame } from './call-sign';
	import type { Foundation, WorkshopCamera } from '$lib/render/workshop-camera';
	import type { Playback } from './playback';

	let { camera, base, left, top, images, play, now, reduced, tracingAddress, onReceiver }: {
		camera: WorkshopCamera;
		base: Foundation;
		left: number;
		top: number;
		images: Record<string, HTMLImageElement>;
		play: Playback;
		now: number;
		reduced: boolean;
		tracingAddress: boolean;
		onReceiver?: StreamTicket;
	} = $props();

	const arm = $derived(turntable(camera, base));
	const dock = $derived(camera.anchor(base));
	const pace = $derived(tracingAddress && play.addresses ? play.addresses.scale : play.pace);
	const screen = $derived(pace.screenAt(now));
	const angle = $derived(modemPose(screen, reduced || now === 0));
</script>

{#if onReceiver}
	<SpriteTarget {camera} {left} {top} art={images[teletypeArt]} at={dock}
		frame={printerAt(onReceiver, now, play.pace, reduced)} />
{/if}
{#if play.jobs || play.streams}
	<SpriteTarget {camera} {left} {top} art={images[signArt]} frame={signFrame} at={dock} />
{/if}
<SpriteTarget {camera} {left} {top} art={images[modemArt]} frame={arm.rig.frames[angle]} at={arm.bearing} />
