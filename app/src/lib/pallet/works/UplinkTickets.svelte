<script lang="ts">
	import { tick } from 'svelte';
	import { dispatchFrame, kitFrame } from './grid-cargo';
	import type { UplinkTrip, UplinkTrace, UplinkFocus, InspectTrip } from './uplink-trace';

	let { line, current, time, stepped, focus, previousLine, ontrip, oninspect, onunpin }: {
		line: UplinkTrace;
		focus?: UplinkFocus;
		previousLine?: UplinkTrace;
		stepped: boolean;
		oninspect: InspectTrip;
		onunpin: () => void;
		current?: UplinkTrip;
		time: number;
		ontrip: (trip: UplinkTrip) => void;
	} = $props();

	const issued = $derived(time > 0 || stepped);
	const ticket = $derived(focus && !focus.missing ? focus.ticket : undefined);
	const before = $derived(previousLine?.refit(ticket));
	const stops = $derived(ticket ? line.stops(ticket) : []);
	const previous = $derived(stops.findLast(s => s.at < time));
	const next = $derived(stops.find(s => s.at > time || (!issued && s.at === 0)));
	const summary = $derived(issued && ticket && line.summary(ticket, time));
	const wait = $derived(issued && ticket && line.dispatchWait(ticket, time));
	const here = $derived(issued && ticket && !summary && line.note(time));
	const prior = $derived(issued && before && previousLine?.summary(before, time));
	const saved = $derived(summary && ticket?.refusedSave);
	const priorSave = $derived(issued && ticket && line.precedingSave(ticket, time));
	const stored = $derived(issued && ticket && line.stored(ticket, time));
	const requestLabel = (trip: UplinkTrip) =>
		trip.name + ' · Kit ' + trip.request.address + ' · ' + trip.action + ' at ' + trip.request.at + ' ms';
	const stopLabel = (s: { at: number; label: string }) => s.label + ' at ' + Math.round(s.at * 100) / 100 + ' ms';

	// Keep the selected ticket's actions above the replay bar when
	// following a link reveals more evidence. A HUD jump or a hardware
	// edit should leave the camera with the machine the player touched.
	let tracking = $state<HTMLDivElement>();
	let fromTray: UplinkTrace | undefined;
	async function follow(entry: UplinkTrip) {
		fromTray = line;
		ontrip(entry);
		await tick();
		tracking?.scrollIntoView({ block: 'nearest' });
	}
	function reveal(node: HTMLElement) {
		const resize = new ResizeObserver(() => {
			if (fromTray !== line) return;
			const box = node.getBoundingClientRect();
			const edge = node.closest('main')?.querySelector('.transport')?.getBoundingClientRect().top ?? innerHeight;
			if (box.top < edge && box.bottom > edge) node.scrollIntoView({ block: 'nearest' });
		});
		resize.observe(node);
		return () => resize.disconnect();
	}
	$effect(() => { if (!focus || fromTray !== line) fromTray = undefined; });

	// A returned receipt has its own image. A rejected kit keeps the
	// contents its crew brought, even if the inlet never saw it.
	function frame(trip: UplinkTrip, delivered: boolean) {
		if (delivered && trip.trace)
			return kitFrame(trip.trace.value, trip.result.stage === 'Save receipt', false, trip.trace.stamp);
		return dispatchFrame(trip.input.kitPart, trip.request.operation !== 'Read');
	}
</script>

<div class="dispatch" role="group" aria-label="Follow a request" style:--columns={Math.ceil(line.trips.length / 2)}>
	{#each line.trips as entry}
		{@const arrived = issued && time >= entry.result.at}
		{@const copies = arrived && entry.received}
		{@const failed = arrived && (!copies || !entry.result.slip?.complete)}
		{@const late = arrived && !failed && entry.result.slip?.late}
		{@const label = requestLabel(entry)}
		<button class:failed class:late
			class:related={issued && current && time >= current.result.at && (current.refusedSave === entry || (priorSave && priorSave.ticket === entry))} class:done={copies && !failed && !late}
			aria-pressed={current === entry} aria-label={'Follow ' + label}
			title={arrived ? label + ' · ' + line.summary(entry, entry.result.at) : 'Follow ' + label}
			onclick={() => follow(entry)}>
			<span class="image" style:--frame={frame(entry, copies)}></span>
			{#if copies && entry.result.version !== undefined}<span class="edition">v{entry.result.version}</span>{/if}
			<span class="name">{entry.name}</span>
			<span>{entry.action === 'pickup' ? 'Get' : 'Save'} {entry.request.at ? '+' : ''}{entry.request.at}</span>
			{#if arrived}<span class="stamp">{failed ? '×' : late ? '!' : '✓'}</span>{/if}
		</button>
	{/each}
</div>

{#if focus}
	<div class="tracking" bind:this={tracking} {@attach reveal} role="group" aria-label="Selected request">
		{#if ticket}
			<div class="reading">
				<strong>{requestLabel(ticket)}</strong>
				{#if summary}<span>{summary}</span>{:else if here}<span>{here}</span>{/if}
				{#if wait && summary}<span>{wait}</span>{/if}
				{#if stored}<span>{stored}</span>{/if}
				{#if prior && prior !== summary}<span>Before · {prior}</span>{/if}
			</div>
			<div class="steps">
				<button disabled={!previous} aria-label={previous ? 'Previous · ' + stopLabel(previous) : 'Previous stop'}
					onclick={() => previous && oninspect(ticket, previous.at, focus?.back)}>‹</button>
				<button onclick={() => follow(ticket)}>Watch</button>
				<button onclick={() => oninspect(ticket, ticket.result.at, focus?.back)}>Outcome</button>
				<button disabled={!next} aria-label={next ? 'Next · ' + stopLabel(next) : 'Next stop'}
					onclick={() => next && oninspect(ticket, next.at, focus?.back)}>›</button>
			</div>
			{#if saved}
				<button onclick={() => saved && oninspect(saved, saved.result.at, ticket)}>Trace refused save ↗</button>
			{:else if priorSave}
				<button onclick={() => priorSave && oninspect(priorSave.ticket, priorSave.mark.at, ticket)}>Trace earlier commit ↗</button>
			{:else if focus.back}
				<button onclick={() => focus?.back && oninspect(focus.back, focus.back.result.at)}>Back to pickup ↗</button>
			{/if}
		{:else}
			<span>Request missing from this run</span>
		{/if}
		<button class="close" aria-label="Stop following request" onclick={onunpin}>×</button>
	</div>
{/if}

<style>
	.tracking { scroll-margin-block-end: 60px; display: grid; grid-template-columns: minmax(0, 1fr) 44px; gap: 2px; align-items: center; font-size: 12px; }
	.tracking button { font-size: 12px; }
	.tracking button:disabled { opacity: .5; cursor: default; }
	.reading { display: grid; gap: 2px; }
	.reading strong { color: var(--lunar-sand); }
	.close { grid-area: 1 / 2; }
	.steps { display: grid; grid-template-columns: 44px 1fr 1fr 44px; gap: 2px; }
	.tracking .steps, .tracking > button:not(.close) { grid-column: 1 / -1; }
	.steps button:first-child, .steps button:last-child, .tracking .close { font-size: 18px; }

	.dispatch {
		display: grid;
		grid-template-columns: repeat(var(--columns), minmax(44px, 1fr));
		gap: 2px;
		overflow-x: auto;
	}
	button {
		display: grid;
		position: relative;
		place-items: center;
		cursor: pointer;
		color: var(--lunar-light);
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-edge);
		padding: 0 0 2px;
		min-height: 44px;
		font: var(--game-label);
		font-size: 10px;
	}
	.image {
		--u: max(var(--physical-pixel), round(nearest, .92px, var(--physical-pixel)));
		width: calc(32 * var(--u));
		height: calc(29 * var(--u));
		background: url('/machines/grid-cargo.png') calc(-32 * var(--u) * var(--frame)) calc(-5 * var(--u)) / auto calc(40 * var(--u)) no-repeat;
		image-rendering: pixelated;
	}
	.edition { position: absolute; top: 1px; left: 1px; font-size: 9px; color: var(--lunar-light); background: var(--lunar-panel); }
	.stamp { position: absolute; top: 1px; right: 2px; }
	.failed { color: var(--lunar-coral); }
	.late { color: #ffbb78; }
	.related { background: #472730; outline: 2px dashed var(--lunar-coral); outline-offset: -2px; }
	.done .stamp { color: var(--lunar-mint); }
	button[aria-pressed=true] { background: #403927; outline: 2px solid #ffce65; outline-offset: -2px; }
	button[aria-pressed=true] .name { color: #ffdf8f; }
	button:hover, button:focus-visible { border-color: var(--lunar-mint); }
</style>
