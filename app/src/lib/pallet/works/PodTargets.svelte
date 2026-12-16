<script lang="ts">
	import { pressSeat, type SwitchSeat } from './pod-panel';
	import type { Socket } from './types';

	let { seats, pins, sockets, place }: {
		seats: readonly SwitchSeat[];
		pins: readonly number[];
		sockets: readonly Socket[];
		place: (index: number, value: number) => void;
	} = $props();
	let dragging = $state(false);
	function stampLabel(ordinal: number, current: number, next: number) {
		if (next === current) return 'Keep 1 Pod · Minimum';
		const request = 'Request ' + (next + 1) + (next ? ' Pods' : ' Pod');
		return ordinal === current + 1 ? 'Remove stamp ' + ordinal + ' · ' + request : request;
	}

	function stamp(e: DragEvent, seat: SwitchSeat) {
		if (!dragging || !seat.ordinal) return;
		e.preventDefault();
		dragging = false;
		place(seat.slot, seat.ordinal - 1);
	}
</script>

{#each seats as seat}
	{@const { slot, ordinal, control } = seat}
	{@const current = pins[slot]}
	{@const next = pressSeat(seat, current)}
	{@const port = sockets[slot]}
	{@const label = ordinal ? stampLabel(ordinal, current, next)
		: port.title + ' · ' + port.options[current] + ' → ' + port.options[next]}
	<button
		class:lever={!ordinal}
		data-pod={ordinal ? 'parallel-' + ordinal : control}
		aria-label={label}
		aria-pressed={ordinal ? ordinal <= current + 1 : !!current}
		title={label}
		style:left={'calc(' + (seat.x - 24) + ' * var(--art-unit))'}
		style:top={'calc(' + (seat.y - 14) + ' * var(--art-unit))'}
		draggable={!!ordinal}
		ondragstart={(e) => {
			dragging = true;
			e.dataTransfer?.setData('application/x-pod-count', String(slot));
		}}
		ondragend={() => (dragging = false)}
		ondragover={(e) => { if (dragging && ordinal) e.preventDefault(); }}
		ondrop={(e) => stamp(e, seat)}
		onclick={() => place(slot, next)}
	></button>
{/each}

<style>
	button {
		position: absolute;
		z-index: 3;
		cursor: pointer;
		border: 0;
		padding: 0;
		width: calc(48 * var(--art-unit));
		height: calc(28 * var(--art-unit));
		clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
		background: transparent;
	}
	/* Raised contacts extend above the socket. Adjacent stamps still meet on the diagonal. */
	button.lever {
		clip-path: polygon(25% 0, 85% 0, 100% 50%, 50% 100%, 0 50%);
	}
	button:hover,
	button:focus-visible {
		background: #bbecff4a;
		outline: none;
	}
	button:global([data-cue]) {
		background: #83ffc04d;
	}
	button:global([data-cue]):after,
	button:focus-visible:after {
		content: '';
		position: absolute;
		inset: 0;
		background: #a2ffdd;
		clip-path: polygon(0 50%, 50% 0, 100% 50%, 50% 100%, 0 50%,
			10% 50%, 50% 89%, 90% 50%, 50% 11%, 10% 50%);
	}
	button:active {
		background: #fffee281;
	}
</style>
