<script lang="ts">
	import { tick } from 'svelte';
	import { closestPin, leaseTape, type LeaseLimit } from './lease-tape';
	import type { Playback } from './playback';

	let { play, time, seek, onindex }: {
		play: Playback;
		time: number;
		seek: (time: number) => void;
		onindex: (slot: number, value: number) => void;
	} = $props();

	const tape = $derived(leaseTape(play));
	const wave = $derived(tape?.waveAt(time));
	const second = $derived(Math.floor(time / 1000));
	let rail = $state<HTMLDivElement>()!;
	let held = $state<{ id: number; x: number; pin: number; slot: number; moved: boolean }>();
	const pin = (limit: LeaseLimit) => held?.slot === limit.slot ? held.pin : limit.pin;

	async function choose(slot: number, value: number) {
		if (play.pins[slot] === value) return;
		onindex(slot, value);
		// The drag handles extend the tape below the last paid second.
		// Reveal them once on activation, never while the cursor moves.
		await tick();
		if (tape?.timer) rail?.closest('.tape')?.scrollIntoView({ block: 'nearest' });
	}
	function grip(e: PointerEvent, limit: LeaseLimit) {
		if (!e.isPrimary || e.button !== 0) return;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		held = { id: e.pointerId, x: e.clientX, pin: limit.pin, slot: limit.slot, moved: false };
		seek(time);
	}
	function slide(e: PointerEvent, limit: LeaseLimit) {
		if (!tape || e.pointerId !== held?.id) return;
		const dx = e.clientX - held.x;
		if (!held.moved && Math.abs(dx) < 4) return;
		held.moved = true;
		held.pin = closestPin(limit, limit.times[limit.pin] + dx * tape.extent / rail.getBoundingClientRect().width);
	}
	function release(e: PointerEvent, limit: LeaseLimit) {
		if (held?.id !== e.pointerId) return;
		const next = held.moved ? held.pin : (limit.pin + 1) % limit.times.length;
		held = undefined;
		if (next !== limit.pin) onindex(limit.slot, next);
	}
	function step(e: KeyboardEvent, limit: LeaseLimit) {
		let n = limit.pin;
		if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') n--;
		else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') n++;
		else if (e.key === 'Home') n = 0;
		else if (e.key === 'End') n = limit.times.length - 1;
		else return;
		e.preventDefault();
		if (n >= 0 && n < limit.times.length) onindex(limit.slot, n);
	}
</script>

{#if tape}
	{@const { contract, start, timer, duration, extent, position } = tape}
	<div class="tape">
		<div class="policy" role="group" aria-label={contract.title}>
			<span>{tape.name} lease</span>
			{#each contract.options as label, i}
				<button aria-pressed={play.pins[start] === i} title={contract.help} onclick={() => choose(start, i)}>{label}</button>
			{/each}
		</div>
		<div class="readout">
			<span>{!time && !wave?.rate ? 'Tap bars · reads/s' : second + ' s · ' + (wave?.rate ?? 0) + ' reads/s'}</span>
			<span>{tape.name} · {tape.paid(second * 1000)}</span>
		</div>
		<div class="scale" bind:this={rail} style:--cursor={position(time)}>
			<div class="load" role="group" aria-label="Jump to traffic or power changes">
				{#each tape.waves as window}
					<button class:cut={window.cut} class:current={wave === window}
						title={window.name} aria-label={'Jump to ' + window.name}
						style:left={position(window.from)} style:width={position(window.until - window.from)}
						onclick={() => seek(window.from)}>
						<i style:height={window.rate ? 2 + 16 * window.rate / tape.peak + 'px' : '0'}></i>
						{#if window.rate && (window.until - window.from) / extent > .085}
							<b>{window.rate}</b>
						{/if}
						{#if window.from && (window.until - window.from) / extent > .057}
							<small>{window.from / 1000}s{window.cut && (window.until - window.from) / extent > .155 ? ' cut' : ''}</small>
						{/if}
					</button>
				{/each}
				{#if extent > duration}
					<span class="beyond" style:left={position(duration)}>End {duration / 1000}s</span>
				{/if}
			</div>
			<div class="ribbon" class:timer>
				<div class="history">
					{#each tape.phases as phase}
						<i class={phase.phase} style:left={position(phase.from)} style:width={position(phase.until - phase.from)}></i>
					{/each}
				</div>
				{#if timer}
					{@const [on, off] = tape.limits}
					{@const from = on.times[pin(on)]}
					{@const until = off.times[pin(off)]}
					<div class="span" style:left={position(from)} style:width={position(until - from)}></div>
					{#if !time && !held}
						<span class="tip" class:between={until > .55 * extent} style:--mid={position((from + until) / 2)}>Drag tabs</span>
					{/if}
					{#each tape.limits as limit}
						{@const next = (limit.pin + 1) % limit.times.length}
						{@const at = limit.times[pin(limit)]}
						{@const end = limit.key === 'until'}
						{#each limit.times as stop}
							<i class="tick" style:left={position(stop)}></i>
						{/each}
						<i class="stop" style:left={position(at)}></i>
						<button class="grip" class:held={held?.slot === limit.slot}
							style:left={'clamp(0px, calc(' + position(at) + ' - ' + (end ? 7 : 41) + 'px), 100% - 48px)'}
							aria-label={limit.socket.title + ' · ' + limit.socket.options[limit.pin] + ' → ' + limit.socket.options[next]}
							title={limit.socket.help + ' Drag or use the arrow keys.'}
							onpointerdown={e => grip(e, limit)} onpointermove={e => slide(e, limit)}
							onpointerup={e => release(e, limit)} onpointercancel={() => held = undefined}
							onkeydown={e => step(e, limit)}
							onclick={e => { if (!e.detail) onindex(limit.slot, next); }}>
							<span>{end ? 'Off' : 'On'} {at / 1000}s</span>
						</button>
					{/each}
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.tape { display: grid; min-width: 0; color: var(--lunar-light); font: var(--game-label); font-size: 11px; }
	.policy { display: grid; align-items: center; grid-template-columns: auto 1fr 1fr 1.5fr; gap: 3px; }
	.policy span { color: var(--lunar-sand); padding-inline-end: 3px; }
	button { cursor: pointer; border: 1px solid var(--lunar-edge); color: inherit; background: var(--lunar-panel); padding: 0; font: inherit; min-height: 44px; }
	.policy button[aria-pressed=true] { color: var(--lunar-mint); border-color: currentColor; background: #1e3938; }
	button:hover, button:focus-visible { outline: 1px solid var(--lunar-light); outline-offset: -2px; z-index: 2; }
	.readout { display: flex; justify-content: space-between; align-items: center; min-height: 19px; }
	.readout span + span { color: var(--lunar-sand); }
	.scale { position: relative; background: #0a1623; }
	.load { position: relative; height: 44px; }
	.load button { position: absolute; inset-block: 0; border: 0; border-inline-start: 1px solid #405369; background: transparent; }
	.load i { position: absolute; inset: auto 0 0; background: #204f67; border-top: 2px solid var(--lunar-cyan); }
	.load b { position: absolute; inset: 12px 0 auto; font-weight: normal; line-height: 12px; }
	.load .current { background: #1b3244; }
	.load small { position: absolute; top: 0; left: 2px; color: #a7bccb; font-size: 10px; line-height: 12px; }
	.cut { color: #ffc09f; }
	.cut i { background: #6a3639; border-color: var(--lunar-coral); }
	.cut small { color: var(--lunar-coral); }
	.beyond { position: absolute; inset-block: 0; right: 0; background: #1c2936; color: var(--lunar-muted); text-align: center; padding-top: 12px; }
	.ribbon { height: 12px; position: relative; }
	.ribbon.timer { height: 44px; }
	.history { position: relative; height: 9px; background: #293a48; clip-path: inset(0 calc(100% - var(--cursor)) 0 0); }
	.history i { position: absolute; height: 7px; top: 1px; }
	.starting { background: #e1a567; }
	.ready { background: #74cb98; }
	.offline, .unavailable { background: var(--lunar-coral); }
	/* The cursor crosses the traffic and host tracks, clear of their numbers. */
	.scale::after { content: ''; position: absolute; top: 24px; left: min(var(--cursor), 100% - 2px); width: 2px; height: 29px; background: #fff7cf; pointer-events: none; }
	.grip { position: absolute; top: 0; width: 48px; touch-action: none; background: transparent; border: 0; display: flex; align-items: flex-end; cursor: ew-resize; }
	.grip span { width: 100%; line-height: 23px; color: #ffcc93; border: 1px solid #d09259; border-top: 3px solid #f1ae68; background: #402c25; font-size: 10px; }
	.grip.held span { color: #142331; background: #ffcb83; }
	.tip { position: absolute; right: 3px; bottom: 6px; width: max-content; color: #ffcc93; pointer-events: none; }
	.tip.between { left: var(--mid); transform: translateX(-50%); }
	.span { position: absolute; top: 11px; height: 2px; background: #d09259; }
	.tick, .stop { position: absolute; top: 9px; width: 2px; height: 6px; transform: translateX(-50%); background: #977558; }
	.stop { width: 4px; height: 9px; background: #f1ae68; }
</style>
