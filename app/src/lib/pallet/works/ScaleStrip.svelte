<script lang="ts">
	import { tick } from 'svelte';
	import type { ScaleTrace } from './scale-trace';
	import { timestamp } from './playback';

	let { scale, previous, time, running, paused, watch, seek }: {
		scale: ScaleTrace; previous?: ScaleTrace; time: number; running: boolean; paused: boolean;
		watch: (from: number, until: number) => void; seek: (at: number) => void;
	} = $props();
	const last = $derived(scale.frames.length);
	const second = $derived(Math.floor(time / 1000));
	const closed = $derived(scale.frames[second - 1]);
	// See and the crew counter jump to the exact first miss, often
	// partway through a second. The last full interval predates it.
	const miss = $derived(!running && scale.firstMiss === time ? scale.failure : undefined);
	const replay = $derived(previous?.failure && previous !== scale ? scale.recheck(previous.failure) : undefined);
	const checked = $derived(!running && replay?.at === time ? replay : undefined);
	const before = $derived((miss || checked) && time > second * 1000 ? second : second - 1);
	const focus = $derived(scale.outage ?? scale.surge);
	const watchLabel = $derived(running ? 'Pause' : paused ? 'Resume' : scale.outage ? 'Watch cut' : 'Watch peak');
	let result = $state<HTMLSpanElement>();
	// On a short screen the lease controls can be a scroll away from the crew.
	function revealCheck(button: HTMLButtonElement) {
		const bounds = button.getBoundingClientRect();
		if (bounds.top < 0 || bounds.bottom > window.innerHeight)
			button.scrollIntoView({ block: 'center', inline: 'nearest' });
	}
	async function recheck(event: MouseEvent) {
		if (!replay) return;
		seek(replay.at);
		if (!event.detail) {
			await tick();
			result?.focus();
		}
	}
</script>

<div class="strip">
	<button aria-label="Previous second" disabled={before < 0} onclick={() => seek(before * 1000)}>‹</button>
	{#if miss}
		<span class="missed" title={miss.source + ' · ' + miss.reason} tabindex="-1" bind:this={result}>
			#{miss.ordinal} · {miss.source}{miss.refused ? ' refused' : ''}<br/>{miss.refused ? 'No slot in time' : miss.reason}
		</span>
	{:else if checked}
		<span class:missed={checked.kind === 'missed'} role="status" tabindex="-1" bind:this={result}>
			#{checked.ordinal}{checked.host >= 0 ? ' · H' + (checked.host + 1) : ''}<br/>
			{checked.kind === 'served' ? 'Got it' : 'Missed'} · {timestamp(checked.elapsed)}
		</span>
	{:else if !running && replay && time === previous?.firstMiss}
		<button class="again" use:revealCheck onclick={recheck}>Recheck #{replay.ordinal}</button>
	{:else}
		<span class:missed={closed?.missed}
			title={closed ? (second - 1) + '–' + second + ' s · ' + closed.missed + ' missed' : 'Peak demand'}>
			{#if closed}{second - 1}–{second} s<br/>{closed.sent} in · {closed.served} back{:else}Peak {scale.surge.sent}/s{/if}
		</span>
	{/if}
	<button aria-label="Next second" disabled={second >= last} onclick={() => seek((second + 1) * 1000)}>›</button>
	<button onclick={() => watch(focus.from - 2000, focus.until + 5000)}>{watchLabel}</button>
</div>

<style>
	.strip { display:flex; align-items:center; gap:4px; font:var(--game-label); }
	button { font:inherit; min-width:34px; min-height:36px; padding:2px 6px; color:inherit;
		background:var(--lunar-raised); border:1px solid #516875; cursor:pointer; }
	button:disabled { opacity:.4; cursor:default; }
	button:last-child { color:var(--lunar-mint); }
	.again { flex:1; color:var(--lunar-mint); }
	button:enabled:hover { border-color:var(--lunar-mint); }
	span { text-align:center; flex:1; color:var(--lunar-light); }
	.missed { color:var(--lunar-coral); }
</style>
