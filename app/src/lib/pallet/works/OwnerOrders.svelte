<script lang="ts">
	import type { OwnerWindow } from './migration-trace';
	import type { Playback } from './playback';
	import type { Receipt } from './types';

	let { play, time, previous, focus, missing, onwatch, seek, locate, clear }: {
		play: Playback;
		time: number;
		previous?: Receipt;
		focus?: OwnerWindow;
		missing?: OwnerWindow;
		onwatch: (window: OwnerWindow) => void;
		seek: (time: number) => void;
		locate: () => void;
		clear: () => void;
	} = $props();

	const trace = $derived(play.migration!);
	const live = $derived(trace.board.live);
	const reading = $derived.by(() => { void time; return trace.reading; });
	const now = $derived.by(() => {
		// Clear can return to an entirely different read at the same time.
		void time; void focus; void missing;
		return trace.current ?? trace.sample;
	});
	const trip = $derived(missing ? undefined : focus ?? (now && trace.watch(now.mark)));
	const prior = $derived(trip && trace.prior(trip, previous));
	const before = $derived(prior && trip && time >= trip.until && time >= prior.until && trace.summary(prior, time));
	const result = $derived(trace.summary(trip, time));
	const breakdown = $derived(trace.breakdown(trip, time, prior));
	const attempt = $derived.by(() => {
		if (time >= play.receipt.duration) return live?.attempts.find(a => !a.accepted) ?? trace.attempt;
		return trace.attempt;
	});
	const actions = { copy: 'Snapshot', fast: 'Snapshot', catch: 'Replay', verify: 'Check', switch: 'Switch' };

	// The two shelves follow the shared clock even while a receipt is pinned.
	const spare = $derived(play.stations.find(s => s.diskBank?.destination)?.diskBank);
	const hasQueue = $derived(spare?.queueEdge(0, 0, play.receipt.duration) !== undefined);
	const queued = $derived.by(() => { void time; return spare?.disks[0].queued; });
	const copy = $derived(trace.copies.find(t => t.end > time) ?? trace.copies[0]);
	const edit = $derived(trace.edits.find(e => e.commit > time) ?? trace.edits[0]);
	const last = $derived(trace.neighbor(trip, time, -1));
	const next = $derived(trace.neighbor(trip, time, 1));
	let group = $state<number>();
	const shelf = $derived(group ?? (now && 'position' in now ? now.from : 0));
	function watch(mark: Receipt['marks'][number]) {
		const contact = trace.watch(mark);
		if (contact) onwatch(contact);
	}
	function jump(at: number) {
		seek(at);
		locate();
	}
	function stepQueue() {
		const edge = spare?.queueEdge(0, time, play.receipt.duration);
		if (edge !== undefined) jump(edge);
	}
</script>

<div class="routes">
	<div class="tools">
		{#if live && !trace.board.moved}
			<p>No rows assigned to D{trace.board.fractions.length + 1}. Move a marker at the server platform to try a transfer.</p>
		{:else if live && reading}
			<p>{reading.copied}/{trace.board.moved} copied · {reading.pending} pending · Rush {live.surge / 1000} s</p>
			<div class="row">
				<button aria-label="Watch copy" disabled={!copy} title="Follow the next snapshot or replay"
					onclick={() => copy && onwatch(trace.transfer(copy))}>
					▶ {copy && copy.start <= time ? copy.snapshot ? 'Snapshot' : 'Replay' : 'Copy'}
				</button>
				<button disabled={!edit} aria-label="Next committed edit" onclick={() => edit && jump(edit.commit)}>Edit ↷</button>
				<button disabled={!hasQueue} aria-label={'Step through disk ' + (trace.board.fractions.length + 1) + ' queue changes'}
					onclick={stepQueue}>
					D{trace.board.fractions.length + 1} queue ↷<small>{queued ? 'Waiting' : 'Clear'}</small>
				</button>
			</div>
			{#if attempt}
				{@const a = attempt}
				<button class:failed={!a.accepted} onclick={() => jump(a.at)}>
					{a.accepted ? '✓' : '×'} {actions[a.action]} at {a.at / 1000} s · {a.note}
				</button>
			{:else}
				<p>Watch a copy, then follow the next edit to its shelf.</p>
			{/if}
		{:else}
			<div class="row" role="group" aria-label="Original disks">
				{#each trace.examples as examples, i}
					<button aria-label={'Inspect disk ' + (i + 1)} aria-pressed={i === shelf}
						disabled={!examples.length} onclick={() => group = i}>D{i + 1}</button>
				{/each}
			</div>
			<div class="row" role="group" aria-label={'Trace a D' + (shelf + 1) + ' stamp'}>
				{#each trace.examples[shelf] as sample}
					<button aria-label={'Watch ' + sample.key} aria-pressed={sample.key === trip?.row.key}
						onclick={() => watch(sample.mark)}>
						▶ {sample.key}<small>{sample.from === sample.to ? 'Stays' : '→ D' + (sample.to + 1)}</small>
					</button>
				{/each}
			</div>
			<p>Move a marker and check which disk answers the same stamp.</p>
		{/if}
	</div>
	<div class="orders">
		<div class="row">
			{#if live}
				<button class="step" aria-label="Previous read" disabled={!last}
					onclick={() => last && watch(last.mark)}>‹</button>
			{/if}
			{#if trip}
				{@const t = trip}
				<button class="watch game-key" onclick={() => onwatch(t)}>
					▶ {t.title}<small>{t.from} ms</small>
				</button>
			{:else}
				<button class="watch game-key" onclick={clear}>Resume reads</button>
			{/if}
			{#if live}
				<button class="step" aria-label="Next read" disabled={!next}
					onclick={() => next && watch(next.mark)}>›</button>
			{/if}
			<button onclick={locate}>Shelves ↑</button>
			{#if focus || missing}<button class="step" aria-label="Clear selection" onclick={clear}>×</button>{/if}
		</div>
		{#if missing}
			<p>{missing.row.key} · No matching {'snapshot' in missing.row ? 'transfer' : 'read'} in this run.</p>
		{:else if trip}
			<p>{result ?? trip.row.key + ' · starts at ' + trip.from + ' ms'}</p>
			{#if before}<p>Last run · {before}</p>{/if}
			{#if breakdown}<p>{breakdown}</p>{/if}
		{/if}
	</div>
</div>

<style>
	.routes, .tools, .orders { display: grid; gap: 4px; min-width: 0; align-content: start; }
	.routes { padding: 4px; font: var(--game-label); font-size: 12px; }
	.row { display: flex; gap: 3px; }
	button { font: inherit; min-height: 44px; min-width: 0; padding: 2px 4px; cursor: pointer; }
	.row button { flex: 1; }
	.row .step { flex: 0 0 44px; }
	.row .watch { flex: 2; }
	button:enabled:hover, button:focus-visible { border-color: var(--lunar-mint); }
	button.failed { color: var(--lunar-coral); }
	small { display: block; font-size: 11px; }
	p { margin: 0; text-align: center; line-height: 1.45; }
	@media (min-width: 830px) {
		.routes { grid-template-columns: 1fr 1fr; }
	}
	@media (max-width: 520px) {
		.routes { font-size: 11px; }
		button { padding-inline: 1px; }
	}
</style>
