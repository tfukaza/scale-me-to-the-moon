<script lang="ts">
	import { modemArt, modemPose, turntable } from './modem';
	import { foundationPlate } from '../scene';
	import { spriteHit } from './sprite-hit';
	import { uplinkArt, uplinkPose } from './uplink';
	import { frames, landing, prints } from './uplink.json';
	import { groundOffset, type WorldPoint, type WorkshopCamera } from './workshop-camera';
	import type { Point } from '../../game/polyline';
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

<!-- Keep the button's keyboard and drag behavior. Only solid machine
     pixels extend its hit area into the floor, leaving the sky and shadows clear. -->
{#snippet layer(art: HTMLImageElement, frame: readonly number[], at: Point)}
	<span aria-hidden="true"
		style:left={`calc(50% + ${(at.x + frame[4]) * camera.unit - left}px)`}
		style:top={(at.y + frame[5] - groundOffset) * camera.unit - top + 'px'}
		style:width={frame[2] + 'px'} style:height={frame[3] + 'px'}
		style:transform={'scale(' + camera.unit + ')'} style:clip-path={spriteHit(art, frame)}
	></span>
{/snippet}

{@render layer(images[modemArt], arm.rig.frames[angle], arm.bearing)}
{@render layer(images.foundation, foundationPlate, dock)}
{@render layer(images[uplinkArt], frames[sender ? 0 : lift], dock)}
{#if sender?.landing}{@render layer(images[uplinkArt], landing.plate, dock)}{/if}
{#if sender && lift}{@render layer(images[uplinkArt], prints[lift - 1], dock)}{/if}

<style>
	span {
		position: absolute;
		transform-origin: top left;
	}
</style>
