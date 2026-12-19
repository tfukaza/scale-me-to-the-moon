<script lang="ts">
	import { beginStampDrag, endStampTap } from './stamp-drag';
	import { pressSeat, type SwitchSeat } from './pod-panel';
	import type { Socket } from './types';

	let { seats, pins, sockets, place, legends = false }: {
		seats: readonly SwitchSeat[];
		pins: readonly number[];
		sockets: readonly Socket[];
		place: (index: number, value: number) => void;
		legends?: boolean;
	} = $props();
	let pointer: number | undefined;
	function stampLabel(ordinal: number, current: number, next: number) {
		if (next === current) return 'Keep 1 Pod · Minimum';
		const request = 'Request ' + (next + 1) + (next ? ' Pods' : ' Pod');
		return ordinal === current + 1 ? 'Remove stamp ' + ordinal + ' · ' + request : request;
	}

	function cancel() { pointer = undefined; }
	function release(e: PointerEvent, seat: SwitchSeat) {
		if (!seat.ordinal || pointer !== e.pointerId) return;
		cancel();
		place(seat.slot, pressSeat(seat, pins[seat.slot]));
	}
</script>

<svelte:window onpointercancel={cancel} onpointerup={cancel} onblur={cancel}
	onkeydown={e => { if (e.key === 'Escape') cancel(); }} />

{#each seats as seat}
	{@const { slot, ordinal, control } = seat}
	{@const current = pins[slot]}
	{@const next = pressSeat(seat, current)}
	{@const port = sockets[slot]}
	{@const label = ordinal ? stampLabel(ordinal, current, next)
		: port.title + ' · ' + port.options[current] + ' → ' + port.options[next]}
	<button
		class:lever={!ordinal}
		class:engraved={legends && !ordinal}
		data-pod={ordinal ? 'parallel-' + ordinal : control}
		aria-label={label}
		aria-pressed={ordinal ? ordinal <= current + 1 : !!current}
		title={label}
		style:left={'calc(' + (seat.x - 24) + ' * var(--art-unit))'}
		style:top={'calc(' + (seat.y - 14) + ' * var(--art-unit))'}
		onpointerdown={e => { if (ordinal) pointer = beginStampDrag(e); }}
		onpointerup={e => release(e, seat)}
		ontouchend={ordinal ? endStampTap : undefined}
		onclick={e => { if (!ordinal || !e.detail) place(slot, next); }}
	>
		{#if legends && !ordinal}
			<span>{control === 'toleration' ? (current ? 'Key ✓' : 'Key ×') : port.options[current]} ↻</span>
		{/if}
	</button>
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
	button:not(.lever) { touch-action: none; cursor: grab; }
	/* Raised contacts extend above the socket. Adjacent stamps still meet on the diagonal. */
	button.lever {
		height: calc(38 * var(--art-unit));
		margin-top: calc(-10 * var(--art-unit));
		clip-path: polygon(25% 0, 75% 0, 100% 63%, 50% 100%, 0 63%);
	}
	button.engraved { clip-path: none; overflow: visible; }
	button.engraved span {
		position: absolute;
		top: 100%;
		left: 50%;
		transform: translateX(-50%);
		white-space: nowrap;
		padding: 4px;
		color: var(--lunar-mint);
		border: 1px solid var(--lunar-edge);
		background: var(--lunar-panel);
		font: var(--game-label);
		font-size: clamp(11px, 1.6cqw, 14px);
	}
	button.engraved:is(:hover, :focus-visible) span { border-color: var(--lunar-mint); }
	button.engraved[data-pod='hardware'] span { left: min(50%, calc(92% - 21px)); }
	button.engraved[data-pod='purchase'] span { left: max(50%, calc(8% + 21px)); }
	button.engraved[data-pod='toleration'] span { left: min(50%, calc(50cqw - 132 * var(--art-unit) - 32px)); }
	button:focus-visible {
		background: #bbecff4a;
		outline: none;
	}
	@media (hover: hover) { button:hover { background: #bbecff4a; } }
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
	/* The handle rises above the socket. Keep its enamel visible and
	   register the keyboard ring to the foot, below the raised flag. */
	button.engraved:is(:hover, :focus-visible) { background: transparent; }
	button.engraved:focus-visible:after, button.engraved:global([data-cue]):after {
		top: calc(10 * var(--art-unit));
		clip-path: polygon(0 50%, 50% 0, 100% 50%, 50% 100%, 0 50%,
			5% 50%, 50% 94%, 95% 50%, 50% 6%, 5% 50%);
	}
	button:active {
		background: #fffee281;
	}
</style>
