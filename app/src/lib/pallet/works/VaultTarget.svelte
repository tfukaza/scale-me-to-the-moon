<script lang="ts">
	import { foundationPlate } from '../scene';
	import { contactSlot, coupling, drawerReach, driveFrame, forkPose, strokeProgress, vaultArt } from '../vault';
	import { registerVault } from '../vault-mounts';
	import atlas from '../vault.json';
	import type { ReplayScale } from '../../game/pace';
	import { dispatchFrame, dispatchPose } from './replication-floor';
	import { registerArt, registerFrame, switchFrame } from './vault-register';
	import type { PairedTrace } from './paired-trace';
	import type { StationView } from './playback';
	import SpriteTarget from './SpriteTarget.svelte';
	import type { Foundation, WorkshopCamera } from '$lib/render/workshop-camera';

	let { camera, base, left, top, images, station, pace, now, reduced, paired }: {
		paired?: PairedTrace;
		camera: WorkshopCamera;
		base: Foundation;
		left: number;
		top: number;
		images: Record<string, HTMLImageElement>;
		station: StationView;
		pace: ReplayScale;
		now: number;
		reduced: boolean;
	} = $props();

	const mounts = $derived(registerVault(camera, base));
	const key = $derived.by(() => {
		void now;
		return paired && switchFrame(paired, station.indexOnDeck);
	});
	const art = $derived(images[vaultArt]);
	const replica = $derived(station.kind === 'replica');
	// Playback updates the station in place. Sample it at the same
	// playhead as the floor, including seeks across different strokes.
	const active = $derived.by(() => {
		void now;
		const op = station.work?.mark.op;
		if (op === 'write' || op === 'copy' || op === 'read') return station.work;
	});
	const copying = $derived(active?.mark.op === 'copy');
	const writing = $derived(copying || !!active?.tray.order.write);
	const progress = $derived(strokeProgress(active?.tray, now, reduced, station.batchPhase));
	const slot = $derived.by(() => {
		void now;
		return contactSlot(station.exposedShelf, active?.tray, writing, !replica || copying || active?.mark.op === 'write');
	});
	const fork = $derived(forkPose(slot, writing, progress, reduced, true, station.batchPhase !== undefined));
	const outgoing = $derived(dispatchPose(station.outgoing, pace.screenAt(now), pace, reduced));
	function drawer(lane: number, t: number) {
		const job = station.drives[lane];
		if (!job) return atlas.magazine.parked;
		const writing = job.op === 'write' || job.op === 'copy';
		return atlas.magazine.positions[Number(writing)][drawerReach(job, t, reduced)];
	}
</script>

<SpriteTarget {camera} {left} {top} art={images.foundation} frame={foundationPlate} at={mounts.pivot} />
<SpriteTarget {camera} {left} {top} {art} frame={atlas.postgres} at={mounts.pivot} />
<SpriteTarget {camera} {left} {top} {art} frame={fork.lift} at={mounts.pivot} />
<SpriteTarget {camera} {left} {top} {art} frame={driveFrame(slot >= 0, writing, progress, reduced)} at={mounts.pivot} />
<!-- The alarm changes the light, leaving the front strut in place. -->
<SpriteTarget {camera} {left} {top} {art} frame={atlas.attachments[11]} at={mounts.pivot} />
<SpriteTarget {camera} {left} {top} {art} frame={atlas.register[0]} at={mounts.pivot} />
{#if replica}
	<SpriteTarget {camera} {left} {top} {art} frame={atlas.attachments[0]} at={mounts.pivot} />
{/if}
{#if replica || copying}
	<SpriteTarget {camera} {left} {top} {art}
		frame={coupling(copying, progress, reduced, reduced && copying ? 2 : -1)} at={mounts.pivot} />
{/if}
{#if station.hasOutbox}
	<SpriteTarget {camera} {left} {top} {art} frame={dispatchFrame(outgoing)} at={mounts.pivot} />
{/if}
{#if key}
	<SpriteTarget {camera} {left} {top} art={images[registerArt]} frame={key} at={mounts.pivot} />
	<SpriteTarget {camera} {left} {top} art={images[registerArt]} frame={registerFrame} at={mounts.pivot} />
{/if}
{#each mounts.drawers as at, i}
	{#if station.drives.length > i + 1}
		<SpriteTarget {camera} {left} {top} {art} frame={atlas.magazine.casing} {at} />
		<SpriteTarget {camera} {left} {top} {art} frame={drawer(i + 1, now)} {at} />
	{/if}
{/each}
