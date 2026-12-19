<script lang="ts">
	import { foundationPlate } from '../scene';
	import { cargoArt, cartonFrame } from '../cargo';
	import { dispatchArt } from './broker-floor';
	import { platformArt } from './platform-art';
	import { registerCelery, pressPlate, celeryPose, celeryProgress } from './task-machine';
	import { groundOffset, type Foundation, type WorkshopCamera } from '$lib/render/workshop-camera';
	import SpriteTarget from './SpriteTarget.svelte';
	import type { Playback } from './playback';
	import { jobArt, jobFrame } from './job-cargo';
	import { jobLoad, onPress } from './job-load';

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

	const at = $derived(camera.anchor(base));
	const press = $derived(registerCelery(camera, base));
	const station = $derived(play.stations[base.pad]);
	function jobAt(time: number) {
		const mark = station.worker ? onPress(station.worker, play.jobFocus, play.jobMark) : station.work?.mark;
		return mark && mark.at <= time ? mark : undefined;
	}
	const job = $derived(jobAt(now));
	const pose = $derived(celeryPose(press, job, celeryProgress(station, now, play.pace), reduced));

	// SpriteTarget registers at the feet. A cargo seat is a bottom centre.
	const cartons = [1, 2].map((version) => {
		const [x, y, w, h, dx, dy] = cartonFrame(version);
		return [x, y, w, h, dx, dy + groundOffset];
	});
	const carton = $derived(cartons[Number((job?.version ?? 1) >= 2)]);
	const load = $derived(jobLoad(play.jobs, job, play.payloads));
</script>

{#if base.tiles === 4}
	<SpriteTarget {camera} {left} {top} art={images[platformArt]} frame={pressPlate} {at} />
{:else}
	<SpriteTarget {camera} {left} {top} art={images.foundation} frame={foundationPlate} {at} />
{/if}
<SpriteTarget {camera} {left} {top} art={images[dispatchArt]} frame={pose.frame} at={press.pivot} />
{#if pose.seat && load}
	{@const frame = jobFrame(load)}
	<SpriteTarget {camera} {left} {top} art={images[jobArt]}
		frame={[frame[0], frame[1], frame[2], frame[3], frame[4], frame[5] + groundOffset]} at={pose.seat} />
{:else if pose.seat}
	<SpriteTarget {camera} {left} {top} art={images[cargoArt]} frame={carton} at={pose.seat} />
{/if}
