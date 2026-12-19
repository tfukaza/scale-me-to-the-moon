<script lang="ts">
	import { tick } from 'svelte';
	import { endStampTap } from './stamp-drag';
	import { serviceBlades } from './pod-rack';
	import { spriteHit } from './sprite-hit';
	import type { Playback } from './playback';
	import type { Fitted } from './types';
	import type { Foundation, WorkshopCamera } from '$lib/render/workshop-camera';

	interface Grip {
		pointer: number;
		pad: number;
		x: number;
		index: number;
		pin: number;
		moved: boolean;
	}
	let { play, sheet, camera, base, host, now, still, tracking, preview, place, open, point }: {
		play: Playback;
		sheet: HTMLImageElement;
		camera: WorkshopCamera;
		base: Foundation;
		host: NonNullable<Fitted['host']>;
		now: number;
		still: boolean;
		tracking: boolean;
		preview: (choice?: { index: number; value: number }) => void;
		place: (index: number, value: number) => void;
		open: (pad: number, keyboard: boolean) => void;
		point: (pad: number, host: number) => void;
	} = $props();

	const seats = $derived(serviceBlades(host, camera, base, play.addresses!.counters, play.pace));
	const rack = $derived.by(() => {
		void now;
		return play.stations[base.pad].reservation;
	});
	const selected = $derived(tracking ? play.addresses?.contact(base.pad, now) : undefined);
	const dials = $derived(play.pinsByPad.map(ports => ports.find(index => play.shift.card.sockets[index].podDial)));
	let grip: Grip | undefined;
	let eatClick = false;

	function grab(e: PointerEvent & { currentTarget: HTMLButtonElement }, pad: number, index: number) {
		if (grip || !e.isPrimary || e.button !== 0) return;
		eatClick = false;
		e.currentTarget.setPointerCapture(e.pointerId);
		const pin = play.pins[index];
		grip = { pointer: e.pointerId, index, pad, x: e.clientX, pin, moved: false };
		point(pad, base.pad);
		preview({ index, value: pin });
	}

	function drag(e: PointerEvent) {
		if (!grip || grip.pointer !== e.pointerId) return;
		const { index, x } = grip;
		const last = play.shift.card.sockets[index].options.length - 1;
		const pitch = Math.max(32, 24 * camera.unit);
		const value = Math.min(last, Math.max(0, play.pins[index] + Math.round((e.clientX - x) / pitch)));
		if (Math.abs(e.clientX - x) >= pitch / 2) grip.moved = true;
		if (value === grip.pin) return;
		grip.pin = value;
		preview({ index, value });
	}

	function cancel() {
		if (!grip) return;
		eatClick = true;
		grip = undefined;
		preview();
		point(-1, -1);
	}

	function release(e: PointerEvent) {
		if (!grip || grip.pointer !== e.pointerId) return;
		drag(e);
		const { index, pin, moved, pad } = grip;
		cancel();
		// Pausing can reveal a taller receipt. Keep the seat captured on
		// touch-down even if the compatibility click lands on its neighbor.
		const touch = e.pointerType === 'touch';
		eatClick = moved || touch;
		if (moved && play.pins[index] !== pin) place(index, pin);
		else if (!moved && touch) open(pad, false);
	}

	async function adjust(e: KeyboardEvent & { currentTarget: HTMLButtonElement }, index: number) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		e.preventDefault();
		const pin = play.pins[index] + (e.key === 'ArrowRight' ? 1 : -1);
		if (pin < 0 || pin >= play.shift.card.sockets[index].options.length) return;
		const field = e.currentTarget.parentElement;
		const { serviceSlot, servicePad } = e.currentTarget.dataset;
		place(index, pin);
		await tick();
		const owner = '[data-service-pad="' + servicePad + '"]';
		const target = field?.querySelector<HTMLButtonElement>(owner + '[data-service-slot="' + serviceSlot + '"]')
			?? field?.querySelector<HTMLButtonElement>(owner)
			?? field?.querySelector<HTMLButtonElement>('[data-pad="' + servicePad + '"]');
		target?.focus({ preventScroll: true });
	}
</script>

<svelte:window onblur={cancel} onkeydown={e => { if (e.key === 'Escape') cancel(); }} />

{#if rack}
	{#each seats.get(rack) ?? [] as blade (blade.slot)}
		{@const pad = blade.service}
		{@const index = dials[pad]}
		{@const { frame, transform } = blade.target(now, still, !!selected && !selected.refused && selected.slot === blade.slot)}
		{@const label = play.shift.card.pads[pad].name + ' Pod' + (pad === base.pad ? '' : ' on ' + play.shift.card.pads[base.pad].name)}
		{#if index !== undefined}
			<button data-service-pad={pad} data-service-slot={blade.slot}
				aria-label={label + ' · slot ' + (blade.offset + 1)}
				title={label + ' · Drag left or right to resize, tap to fit'}
				style:width={frame[2] + 'px'} style:height={frame[3] + 'px'}
				style:transform
				style:clip-path={spriteHit(sheet, frame)}
				onpointerenter={e => { if (!grip && e.pointerType === 'mouse') point(pad, base.pad); }}
				onpointerleave={() => { if (!grip) point(-1, -1); }}
				onfocus={e => { if (e.currentTarget.matches(':focus-visible')) point(pad, base.pad); }}
				onblur={() => { if (!grip) point(-1, -1); }}
				onkeydown={e => adjust(e, index)}
				onpointerdown={e => grab(e, pad, index)} onpointermove={drag}
				onpointerup={release} onlostpointercapture={cancel} onpointercancel={cancel} ontouchend={endStampTap}
				onclick={e => { if (!eatClick || !e.detail) open(pad, e.detail === 0); }}
			></button>
		{/if}
	{/each}
{/if}

<style>
	button {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 3;
		transform-origin: 0 0;
		border: 0;
		padding: 0;
		background: transparent;
		touch-action: pan-y;
		cursor: ew-resize;
	}
	button:focus-visible { background: #c0ffcd66; }
	button:active { cursor: grabbing; }
</style>
