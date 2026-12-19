<script lang="ts">
	import type { ReadTrace, ReadWindow } from './read-trace';
	import type { Receipt } from './types';
	let { trace, time, previous, focus, onreader }: {
		trace: ReadTrace;
		time: number;
		previous?: Receipt;
		focus?: ReadWindow;
		onreader: (window: ReadWindow) => void;
	} = $props();
	const match = $derived(trace.comparison(previous));
	const trip = $derived.by(() => {
		void time;
		return focus?.visit ?? trace.current;
	});
	const miss = $derived.by(() => {
		const first = trace.failures[0];
		if (first && trace.stop(first) <= time) return first;
	});
	// Once the earlier fault is on screen, let a player find what the
	// changed build broke without stepping back through every request.
	const target = $derived(match && match !== trip ? match : miss);
	const status = $derived(trace.describe(trip, time));
	const prior = $derived(focus && trace.priorResult(focus.visit, previous));
	const delivered = $derived(focus && trip.delivered !== undefined && time >= trip.delivered);
	const timing = $derived(delivered && trace.timing(trip));
	function step(i: number) {
		const v = trace.visits[i];
		if (v) onreader(trace.point(v, trace.stop(v)));
	}
</script>

<div class="trips" role="group" aria-label="Follow a blueprint read">
	{#if time || focus || match}
		<button aria-label="Previous read" disabled={!trip.index} onclick={() => step(trip.index - 1)}>‹</button>
		<button class="watch" onclick={() => onreader(trace.watch(trip))}>▶ Read {trip.index + 1}</button>
		<button aria-label="Next read" disabled={trip.index + 1 >= trace.visits.length} onclick={() => step(trip.index + 1)}>›</button>
		{#if target && target !== trip}
			<button class="jump" onclick={() => onreader(trace.watch(target))}>
				{target === match ? 'Compare ' + (match.index + 1) : 'First miss'}
			</button>
		{/if}
		<span>
			{#if prior && prior !== status}Before · {prior}<br />Now ·{' '}{/if}{status}
			{#if timing}<br />{timing}{/if}
		</span>
	{:else}
		<p>Drag Pod stamps. Tap a reader to follow a read.</p>
	{/if}
</div>

<style>
	.trips { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; min-height: 64px; font-size: 12px; }
	.trips:has(p) { min-height: 24px; }
	span, p { flex: 0 0 100%; text-align: center; line-height: 16px; color: var(--lunar-sand); margin: 0; }
	button { min-width: 44px; height: 44px; font: inherit; color: inherit; background: var(--lunar-panel);
		padding: 0 3px; border: 1px solid var(--lunar-edge); cursor: pointer; }
	button:hover:enabled { border-color: var(--lunar-mint); }
	button:disabled { opacity: .5; cursor: default; }
	.watch { flex: 1; color: var(--lunar-mint); }
	.jump { flex: .9; color: var(--lunar-sand); }
	@container cluster (min-width: 548px) {
		.trips { order: 1; }
	}
	@container cluster (max-width: 547px) {
		.trips { min-height: 44px; }
		.trips:has(p) { min-height: 26px; }
		span { display: none; }
	}
</style>
