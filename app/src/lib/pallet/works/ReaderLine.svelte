<script lang="ts">
	import type { Playback } from './playback';
	import type { ReadWindow } from './read-trace';
	import type { Receipt } from './types';
	import SlotDetail from './SlotDetail.svelte';
	import type { HostSlot } from './host-contact';
	import ReadTrip from './ReadTrip.svelte';
	import LeaseTape from './LeaseTape.svelte';

	let { play, time, focus, previous, onreader, onindex, seek, spot, inspect, hasLease }: {
		play: Playback;
		time: number;
		focus?: ReadWindow;
		previous?: Receipt;
		onreader: (window: ReadWindow) => void;
		onindex: (slot: number, value: number) => void;
		seek: (time: number) => void;
		spot: HostSlot | undefined;
		inspect: (pad: number, slot: number, at: number) => void;
		hasLease: boolean;
	} = $props();

	const trace = $derived(play.reads!);
	const unrouted = $derived(time && trace.unrouted);
</script>

<section aria-label="Reader service">
	<div class="service">
		{#if spot}
			<SlotDetail {spot} {time} {inspect} {onreader} />
		{:else if unrouted}<div>{unrouted} unrouted so far</div>{/if}
		<ReadTrip {trace} {time} {focus} {previous} {onreader} />
	</div>
	{#if hasLease}<LeaseTape {play} {time} {seek} {onindex} />{/if}
</section>

<style>
	section {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		width: min(96%, 764px);
		margin: 4px auto;
		gap: 6px;
		font: var(--game-label);
		font-size: 12px;
	}
	.service, section :global(.tape) {
		box-sizing: border-box;
		flex: 1 1 326px;
		max-width: 390px;
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-edge);
		padding: 5px;
		text-align: center;
	}
</style>
