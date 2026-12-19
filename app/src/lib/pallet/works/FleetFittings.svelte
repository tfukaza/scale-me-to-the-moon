<script lang="ts">
	import { day } from '../../game/resources/portfolio';
	import { dialName } from './fleet-labels';
	import type { Socket } from './types';

	let { sockets, slots, pins, place, left, top, outage, watch }: {
		sockets: readonly Socket[];
		slots: readonly number[];
		pins: readonly number[];
		place: (slot: number, value: number) => void;
		left: number;
		top: number;
		outage?: number;
		watch: (at: number) => void;
	} = $props();

	function turn(i: number, back: boolean) {
		const n = sockets[i].options.length;
		place(i, (pins[i] + (back ? n - 1 : 1)) % n);
	}
</script>

<div class="knobs" class:paired={slots.length === 4} class:one={slots.length === 1 && !outage} class:incident={!!outage}
	style:--pivot={left + 'px'} style:top={top + 'px'}>
	{#each slots as i}
		{@const socket = sockets[i]}
		{@const value = socket.options[pins[i]]}
		<button title={socket.help + ' Shift-click to step back.'} aria-label={socket.title + ' · ' + value}
			onclick={e => turn(i, e.shiftKey)}
			onkeydown={e => {
				if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
				e.preventDefault();
				turn(i, e.key === 'ArrowLeft');
			}}>
			{dialName(socket)}<strong>{value}</strong>
		</button>
	{/each}
	{#if outage}
		<button class="fault" title="Replay the first host outage in slow motion" onclick={() => outage && watch(outage)}>
			Outage<strong>▶ D{Math.ceil(outage / day)}</strong>
		</button>
	{/if}
</div>

<style>
	.knobs {
		--width: 144px;
		position: absolute;
		left: clamp(calc(var(--width) / 2 + 3px), var(--pivot), calc(100% - var(--width) / 2 - 3px));
		transform: translateX(-50%);
		display: grid;
		width: var(--width);
		grid-template-columns: repeat(3, 1fr);
		gap: 2px;
		z-index: 1;
	}
	.paired { --width: 128px; grid-template-columns: 1fr 1fr; }
	.incident { --width: 134px; grid-template-columns: 1fr 1.2fr; }
	.fault strong { color: #ffbc95; }
	.one { --width: 74px; grid-template-columns: 1fr; }
	button {
		background: #172833;
		color: #d3dee2;
		border: 1px solid var(--lunar-edge);
		min-width: 0;
		min-height: 39px;
		padding: 1px;
		font: var(--game-label);
		cursor: pointer;
		touch-action: manipulation;
	}
	strong { display: block; color: #a7d6ef; font: inherit; }
	button:is(:hover, :focus-visible) { background: #244053; border-color: #a7d6ef; }
</style>
