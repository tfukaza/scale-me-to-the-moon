<script lang="ts">
	import { activity, type Visit } from './address-trace';
	import type { Pad } from './types';

	let { visit, time, running, paused, pads, seek, close, watch, toggle }: {
		visit: Visit;
		pads: readonly Pad[];
		paused: boolean;
		watch: (visit: Visit) => void;
		toggle: () => void;
		time: number;
		running: boolean;
		seek: (at: number) => void;
		close: () => void;
	} = $props();

	const call = $derived(visit.call);
	const location = $derived(activity(visit, time, pads));
	const expired = $derived(time >= call.expires && call.issued !== call.expires);
	const done = $derived(visit.outcome && time >= visit.outcome.at ? visit.outcome : undefined);
	// A short request may be in flight for less than a video frame.
	// Keep the button stable on the move. Offer a precise stop when paused.
	const pending = $derived(!running && !done && visit.outcome && call.admitted);
	const failed = $derived((visit.route?.failure?.at ?? Infinity) <= time || !call.admitted || (done && (done.op !== 'reply' || !done.slip?.complete || done.slip.late)));
</script>

<div class="trail">
	<div class="readout" class:blocked={failed} class:expired={expired && !failed}>
		Group {call.cohort + 1} ·
		{#if !call.address}No DNS answer
		{:else if location}{location}
		{:else if !call.admitted}{call.address} unreachable
		{:else if done}
			{call.address} ·
			{#if done.op !== 'reply'}No reply
			{:else if !done.slip?.complete}Wrong copy
			{:else}{done.slip.late ? 'Late' : 'Copy'} in {Number((done.at - call.at).toFixed(2))} ms{/if}
		{:else if call.cached}Reused {call.address}
		{:else}DNS gave {call.address}{/if}
	</div>
	<div class="steps">
		<button class="watch" aria-label={running ? 'Pause group' : paused ? 'Resume group' : 'Watch'}
			onclick={() => running || paused ? toggle() : watch(visit)}>
			{running ? 'Pause' : paused ? 'Resume' : 'Watch'}
		</button>
		{#if pending}
			<button onclick={() => seek(visit.outcome!.at)}>Result</button>
		{:else}
			<button disabled={time <= call.issued} onclick={() => seek(call.issued)}>Issued</button>
		{/if}
		<button disabled={visit.next === undefined} onclick={() => seek(visit.next!)}>Next read</button>
		<button disabled={visit.refresh === undefined} onclick={() => seek(visit.refresh!)}>Next DNS</button>
		<button aria-label="Stop following address" onclick={close}>×</button>
	</div>
</div>

<style>
	.trail { width: 100%; display: grid; gap: 4px; }
	.readout { font: var(--game-label); color: var(--lunar-mint); }
	.readout.expired { color: var(--lunar-light); }
	.readout.blocked { color: var(--lunar-coral); }
	.steps { display: flex; gap: 3px; }
	.watch { color: var(--lunar-mint); border-color: currentColor; }
	@media (max-width: 370px) {
		.steps { gap: 2px; }
		.steps button { padding-inline: 1px; }
	}
	button {
		flex: 1 1 auto;
		padding: 4px;
		min-height: 35px;
		color: var(--lunar-light);
		font: var(--game-label);
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-rim);
		cursor: pointer;
	}
	button:disabled { opacity: 0.45; cursor: default; }
	button:enabled:is(:hover, :focus-visible) { border-color: var(--lunar-mint); }
	button:last-child { flex: 0 0 35px; }
</style>
