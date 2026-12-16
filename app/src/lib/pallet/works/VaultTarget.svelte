<script lang="ts">
	import { foundationPlate } from '../scene';
	import { drawerReach, driveFrame, strokeProgress, vaultArt } from '../vault';
	import { registerVault } from '../vault-mounts';
	import atlas from '../vault.json';
	import type { StationView } from './playback';
	import SpriteTarget from './SpriteTarget.svelte';
	import type { Foundation, WorkshopCamera } from './workshop-camera';

	let { camera, base, left, top, images, station, now, reduced }: {
		camera: WorkshopCamera;
		base: Foundation;
		left: number;
		top: number;
		images: Record<string, HTMLImageElement>;
		station: StationView;
		now: number;
		reduced: boolean;
	} = $props();

	const mounts = $derived(registerVault(camera, base));
	const art = $derived(images[vaultArt]);
	function ear(t: number) {
		const op = station.work?.mark.op;
		const writing = op === 'write' || op === 'copy';
		const job = station.work?.tray;
		const contact = !!job && job.receipt?.matched === undefined &&
			(writing || (op === 'read' && station.exposedRow(job.order.key) >= 0));
		return driveFrame(contact, writing, strokeProgress(job, t, reduced, station.batchPhase), reduced);
	}
	function drawer(lane: number, t: number) {
		const job = station.drives[lane];
		if (!job) return atlas.magazine.parked;
		const writing = job.op === 'write' || job.op === 'copy';
		return atlas.magazine.positions[Number(writing)][drawerReach(job, t, reduced)];
	}
</script>

<SpriteTarget {camera} {left} {top} art={images.foundation} frame={foundationPlate} at={mounts.pivot} />
<SpriteTarget {camera} {left} {top} {art} frame={atlas.postgres} at={mounts.pivot} />
<SpriteTarget {camera} {left} {top} {art} frame={ear(now)} at={mounts.pivot} />
{#if station.drives.length}
	<SpriteTarget {camera} {left} {top} {art} frame={atlas.apron.frame} at={mounts.pivot} />
{/if}
{#if station.kind === 'replica'}
	<SpriteTarget {camera} {left} {top} {art} frame={atlas.attachments[0]} at={mounts.pivot} />
{/if}
{#each mounts.drawers as at, i}
	{#if station.drives.length > i + 1}
		<SpriteTarget {camera} {left} {top} {art} frame={atlas.magazine.casing} {at} />
		<SpriteTarget {camera} {left} {top} {art} frame={drawer(i + 1, now)} {at} />
	{/if}
{/each}
