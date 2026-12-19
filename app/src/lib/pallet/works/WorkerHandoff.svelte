<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { on } from 'svelte/events';
	import { endStampTap } from './stamp-drag';

	type Side = 'local' | 'remote';
	interface Point { x: number; y: number }
	let { mounted, name, home, remote, local, away, pause, change, aim, carry }: {
		mounted: boolean;
		name: string;
		home: string;
		remote: string;
		local: Point;
		away: Point;
		pause: () => void;
		change: () => void;
		aim: (side: Side | undefined) => void;
		carry: (x?: number, y?: number) => void;
	} = $props();

	const sides = ['local', 'remote'] as const;
	const sockets: Partial<Record<Side, HTMLButtonElement>> = {};
	const target = $derived(mounted ? 'remote' : 'local');
	const machine = $derived(mounted ? remote : home);
	const part = $derived(name.toLowerCase());
	const move = $derived((mounted ? 'Return ' : 'Move ') + part + ' to ' + machine);
	const drop = $derived('Place ' + part + ' on ' + machine);
	let armed = $state(false);
	let hover = $state<Side>();
	let grip = $state<{ id: number; side: Side; x: number; y: number; moved: boolean }>();
	const active = $derived(armed || grip ? target : hover);
	const point = $derived(active === 'local' ? local : away);

	$effect(() => { aim(active); });
	onDestroy(() => { aim(undefined); carry(); });

	// A completed move can replace the whole bay on pointerup, before
	// touchend. Suppress the compatibility click while this socket exists.
	function captureTouch(button: HTMLButtonElement) {
		return { destroy: on(button, 'touchstart', endStampTap, { passive: false }) };
	}

	function reset() {
		carry();
		armed = false;
		grip = undefined;
		hover = undefined;
	}

	function commit() {
		reset();
		change();
	}

	async function tap(side: Side, keyboard: boolean) {
		if (armed) {
			if (side !== target) return reset();
			// A committed move rebuilds the bay with a new owner.
			const field = sockets[side]?.parentElement;
			commit();
			if (keyboard) {
				await tick();
				field?.querySelector<HTMLButtonElement>('[data-worker-contact="' + side + '"]')?.focus();
			}
			return;
		}
		if (keyboard) pause();
		armed = true;
		if (keyboard) {
			await tick();
			sockets[target]?.focus();
		}
	}

	function grab(e: PointerEvent & { currentTarget: HTMLButtonElement }, side: Side) {
		if (!e.isPrimary || e.button !== 0 || grip) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		grip = { id: e.pointerId, side, x: e.clientX, y: e.clientY, moved: false };
		pause();
	}

	function drag(e: PointerEvent) {
		if (grip?.id !== e.pointerId) return;
		if (!grip.moved && Math.hypot(e.clientX - grip.x, e.clientY - grip.y) <= 8) return;
		grip.moved = true;
		if (grip.side !== target) carry(e.clientX, e.clientY);
	}

	function release(e: PointerEvent) {
		if (grip?.id !== e.pointerId) return;
		drag(e);
		const { side, moved } = grip;
		grip = undefined;
		if (!moved) return tap(side, false);
		// Capture keeps the original button as the event target. Check the
		// second socket in screen coordinates after any pause or resize.
		const box = sockets[target]?.getBoundingClientRect();
		if (side !== target && box && e.clientX >= box.left && e.clientX <= box.right &&
			e.clientY >= box.top && e.clientY <= box.bottom) commit();
		else reset();
	}
</script>

<svelte:window onblur={reset} onkeydown={e => { if (e.key === 'Escape') reset(); }}
	onpointerdown={e => { if (armed && !grip && e.isPrimary) reset(); }} />

{#each sides as side}
	{@const at = side === 'local' ? local : away}
	<button bind:this={sockets[side]} data-worker-contact={side}
		style:left={at.x + 'px'} style:top={at.y + 'px'}
		aria-label={side === target ? drop : move} aria-pressed={side === target ? undefined : armed}
		class:loaded={side !== target}
		onpointerenter={e => { if (e.pointerType === 'mouse') hover = side; }}
		onpointerleave={() => { hover = undefined; }}
		onfocus={e => { if (e.currentTarget.matches(':focus-visible')) hover = side; }}
		onblur={() => { hover = undefined; }}
		onpointerdown={e => grab(e, side)} onpointermove={drag} onpointerup={release}
		onlostpointercapture={e => { if (grip?.id === e.pointerId) reset(); }}
		onpointercancel={reset} use:captureTouch
		onclick={e => { if (!e.detail) tap(side, true); }}
	></button>
{/each}
{#if active && !grip?.moved}
	<span aria-hidden="true" style:left={'clamp(78px, ' + point.x + 'px, 100% - 78px)'}
		style:top={'max(2px, calc(' + point.y + 'px - 76 * var(--art-unit) - 26px))'}>{armed ? drop : move}</span>
{/if}

<style>
	button, span {
		position: absolute;
		z-index: 3;
	}
	button {
		width: 44px;
		height: 44px;
		transform: translate(-50%, -50%);
		padding: 0;
		border: 0;
		background: transparent;
		touch-action: none;
		cursor: pointer;
	}
	button.loaded { cursor: grab; }
	button.loaded:active { cursor: grabbing; }
	button:focus-visible { outline: 2px solid var(--lunar-mint); }
	span {
		transform: translateX(-50%);
		color: var(--lunar-mint);
		background: var(--lunar-panel);
		border: 1px solid currentColor;
		font: var(--game-label);
		padding: 2px 5px;
		white-space: nowrap;
		pointer-events: none;
	}
</style>
