<script lang="ts">
	import type { HostSlot } from './host-contact';
	import type { ReadWindow } from './read-trace';
	let { spot, time, inspect, onreader }: {
		spot: HostSlot;
		time: number;
		inspect: (pad: number, slot: number, at: number) => void;
		onreader: (window: ReadWindow) => void;
	} = $props();
	const { pad, slot, detail, change, contact } = $derived(spot);
	let slotRow = $state<HTMLDivElement>();
	$effect(() => {
		if (spot) slotRow?.scrollIntoView({ block: 'nearest' });
	});
</script>

<div class="slot" bind:this={slotRow}>
	<span role="status">{detail}</span>
	{#if change !== undefined}
		<button onclick={() => inspect(pad, slot, change)}>Next change ›</button>
	{/if}
	{#if contact}
		<button onclick={() => onreader(contact)}>
			{contact.from < time ? 'Last' : contact.from > time ? 'Next' : 'Follow'} read {contact.visit.index + 1}
		</button>
	{/if}
</div>

<style>
	.slot { display: flex; align-items: center; justify-content: center; gap: 4px; flex-wrap: wrap; }
	.slot span { flex: 1 1 120px; }
	.slot button {
		min-height: 44px;
		font: inherit;
		background: var(--lunar-panel);
		color: var(--lunar-mint);
		border: 1px solid var(--lunar-edge);
		cursor: pointer;
	}
</style>
