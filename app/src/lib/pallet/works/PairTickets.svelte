<script lang="ts">
	import { dispatchFrame } from './grid-cargo';
	import { failedTicket, ticketName, type ProgramTrace, type RoofOptions } from './roof-program';
	import type { PairedTrace } from './paired-trace';

	let { pair, time, options, follow, onservice }: {
		pair: PairedTrace;
		time: number;
		options?: RoofOptions;
		follow: (trace: ProgramTrace, at: number) => void;
		onservice: () => void;
	} = $props();

	const current = $derived.by(() => {
		void time;
		return pair.current ?? pair.traces[0];
	});
	const end = $derived(current?.outcome);
	const done = $derived(!!end && time >= end.at);
	const missed = $derived(done && failedTicket(current));
	const read = $derived(current?.initial === undefined);
	const moved = $derived(current?.pair?.target === pair.replica && time >= (pair.pair.promotedAt ?? Infinity));
</script>

{#snippet contact(title: string, at: number | undefined, failed = false)}
	{@const reached = at !== undefined && time >= at}
	<button class:reached class:failed class:here={time === at} disabled={at === undefined}
		aria-label={'Seek ' + pair.label(current) + ' · ' + title}
		onclick={() => at !== undefined && follow(current, at)}>
		{title}
		<span>{reached ? '+' + (at - current.at) + ' ms' : at === undefined ? '—' : '▷'}</span>
	</button>
{/snippet}

<div role="group" aria-label="Follow a request" class="crews">
	{#each pair.traces as t}
		{@const name = pair.label(t)}
		{@const complete = t.outcome && time >= t.outcome.at}
		{@const failed = complete && failedTicket(t)}
		{@const inlet = t.steps[0]}
		{@const label = ticketName(t, options)}
		<button aria-pressed={t === current} class:failed aria-label={'Follow ' + name + ' · ' + label}
			title={name + ' · ' + label + (t.due === undefined ? '' : ' · ' + (t.due - t.at) + ' ms')}
			onclick={() => follow(t, inlet ? (inlet.start + inlet.end) / 2 : t.at)}>
			<span class="cargo" aria-hidden="true" style:--frame={dispatchFrame(Number(t.stamp), t.initial !== undefined)}></span>
			<span>{complete ? failed ? '× ' : '✓ ' : ''}{name}</span>
		</button>
	{/each}
</div>
{#if current}
	<div role="group" aria-label="Time since dispatch" class="clock">
		{#if read}
			{@render contact('Intake', current.steps[0]?.arrive)}
			{@render contact('Read', current.steps.find(s => s.call)?.call?.arrive)}
		{:else}
			{@render contact(moved ? 'New writer' : 'Writer', current.pair?.local)}
			{@render contact('Copy', current.pair?.remote)}
		{/if}
		{@render contact(done && current.stop ? 'Stopped' : done && current.value === 'refused' ? 'Refused' : read ? 'Pickup' : 'Receipt', end?.at, missed)}
		<button class="sites" onclick={onservice}>Sites ↗</button>
	</div>
{/if}

<style>
	.crews, .clock { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 3px; }
	.crews { margin-bottom: 3px; }
	button {
		display: flex; align-items: center; justify-content: center; gap: 2px;
		border: 1px solid var(--lunar-edge); padding: 1px; background: var(--lunar-panel);
		color: var(--lunar-light); min-height: 44px; font: var(--game-label); font-size: 11px; cursor: pointer;
	}
	.cargo {
		--u: max(var(--physical-pixel), round(nearest, 0.85px, var(--physical-pixel)));
		width: calc(32 * var(--u)); height: calc(40 * var(--u));
		background: url('/machines/grid-cargo.png') calc(-32 * var(--u) * var(--frame)) 0 / auto 100% no-repeat;
		image-rendering: pixelated;
	}
	.clock button { flex-direction: column; }
	.clock span { color: var(--lunar-sand); }
	.reached span { color: var(--lunar-mint); }
	button:disabled, button:disabled span { cursor: default; color: var(--lunar-muted); }
	button[aria-pressed=true], .here { border-color: var(--lunar-sand); background: #253440; }
	button:not(:disabled):is(:hover, :focus-visible) { border-color: var(--lunar-mint); }
	.sites { color: var(--lunar-sand); }
	.failed, .failed span { color: var(--lunar-coral); }
	@container program (max-width: 1024px) {
		.crews button { flex-direction: column; gap: 0; }
		.cargo { height: calc(24 * var(--u)); background-size: auto calc(40 * var(--u)); background-position-y: calc(-8 * var(--u)); }
	}
</style>
