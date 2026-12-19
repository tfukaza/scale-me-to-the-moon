<script lang="ts">
	import { onMount } from 'svelte';
	import { day, hour, rates } from '../../game/resources/portfolio';
	import type { Socket } from './types';
	import { hourLabel, waveStart, type CalendarReplay } from './calendar-replay';
	import { fleetArt, manifest, manifestPainter, positions } from './fleet-yard';
	import { measuredAmount } from './playback';
	import { mountBoard } from './mounted-board';

	import type { FleetComparison, FleetPanel } from './fleet-comparison';
	import { costChange, credits } from './fleet-labels';

	let { selected, passed, calendar, sockets, slots, pins, change, forecast, selectForecast, onindex, seek, close }: {
		selected: FleetPanel;
		passed: boolean;
		calendar: CalendarReplay;
		forecast: number;
		selectForecast: (index: number) => void;
		sockets: readonly Socket[];
		slots: readonly number[];
		pins: readonly number[];
		change: FleetComparison;
		onindex: (slot: number, index: number) => void;
		seek: (time: number) => void;
		close: () => void;
	} = $props();

	const names = { rentals: 'Rentals', depot: 'Hardware', billing: 'Billing', orders: 'Orders' };
	let field = $state<HTMLDivElement>();
	let deck = $state<HTMLDivElement>();
	let canvas = $state<HTMLCanvasElement>();
	let pitch = $state(1);
	let art = $state.raw<Awaited<ReturnType<typeof fleetArt>>>();
	const plan = $derived(calendar.policy);
	const season = $derived(calendar.season);
	const time = $derived(change.at);
	const finish = $derived(change.contract);
	const gap = $derived(change.recovery);
	const changed = $derived(finish?.changedForecasts);
	const active = $derived(calendar.forecasts[forecast] ?? calendar.forecasts[0]);
	const bill = $derived(active.bill);
	const sample = $derived(change.current);
	const columns = $derived(positions(active));
	const paint = $derived(canvas && art && manifestPainter(canvas, art, columns, calendar.part === 4 ? 12 : 8));
	const current = $derived(finish ? undefined : active.openings.findLast(o => o.at <= time));
	const multi = $derived(calendar.forecasts.length > 1);

	onMount(() => {
		if (!field || !deck || !canvas) return;
		let ready = true;
		fleetArt().then(images => { if (ready) art = images; });
		const unmount = mountBoard(field, deck, canvas, manifest, () => paint?.(current, sample?.served),
			(_, unit) => { pitch = unit; });
		return () => { ready = false; unmount(); };
	});
	$effect(() => paint?.(current, sample?.served));

	let drag = $state<{ id: number; slot: number; pin: number }>();
	function pick(e: PointerEvent, i: number) {
		const bounds = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const n = sockets[i].options.length;
		return Math.max(0, Math.min(n - 1, Math.floor((e.clientX - bounds.left) * n / bounds.width)));
	}
	function begin(e: PointerEvent, i: number) {
		if (!e.isPrimary || e.button !== 0) return;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		drag = { id: e.pointerId, slot: i, pin: pick(e, i) };
	}
	function drop(e: PointerEvent) {
		if (drag?.id !== e.pointerId) return;
		const { slot } = drag;
		const pin = pick(e, slot);
		drag = undefined;
		if (pins[slot] !== pin) onindex(slot, pin);
	}
</script>

<div class="bar">
	<strong>{names[selected]}</strong>
	{#if multi && selected !== 'orders'}
		<button title="Change forecast at this hour" onclick={() => selectForecast((forecast + 1) % calendar.forecasts.length)}>{active.name} ↻</button>
	{/if}
	{#if sample}<span>{hourLabel(time)}</span>{/if}
	<button onclick={close}>Close</button>
</div>
<div class="planner">
	{#if selected === 'orders'}
		<div class="field" bind:this={field}>
			<div class="deck" bind:this={deck}>
				<canvas aria-hidden="true" bind:this={canvas} width={manifest.w} height={manifest.h}></canvas>
				{#each columns as col}
					{@const { wave, foot } = col}
					<button class="column" style:left={foot.x * pitch + 'px'} style:width={Math.max(42, pitch * 48) + 'px'}
						style:height={(52 + wave.wanted * 6) * pitch + 42 + 'px'}
						aria-label={'Inspect day ' + wave.date + ', ' + wave.wanted + ' lots per hour'}
						aria-pressed={wave === current} class:miss={finish && wave.shortage > (calendar.shortageLimit ?? Infinity)}
						onclick={() => seek(wave.at)}>
						<span>D{wave.date}
							<strong>{finish ? wave.shortage + ' h' : wave === current && sample ? sample.served + '/' + wave.wanted : wave.wanted + '/h'}</strong>
						</span>
					</button>
				{/each}
			</div>
		</div>
	{:else}
		<div class="tools">
		{#each slots as i}
			{@const socket = sockets[i]}
			<div class="control" title={socket.help}>
				<span>{socket.title}</span>
				<div class="steps" role="group" aria-label={socket.title}
					onpointerdown={e => begin(e, i)} onpointerup={drop}
					onpointermove={e => { if (drag?.id === e.pointerId) drag.pin = pick(e, i); }}
					onpointercancel={() => drag = undefined}>
					{#each socket.options as option, pin}
						<button aria-pressed={(drag?.slot === i ? drag.pin : pins[i]) === pin}
							aria-label={'Set ' + socket.title + ' · ' + option}
							onclick={e => { if (e.detail === 0 && pin !== pins[i]) onindex(i, pin); }}>
							{option}
						</button>
					{/each}
				</div>
			</div>
		{/each}
		</div>
	{/if}
	<div class="observation">
		{#if finish}
			<div class="row">
				<button class="game-key" onclick={close}>{passed ? '✓ Goal met' : 'Review run'} ↗</button>
				<span>{multi ? calendar.basis : 'Bill'} {credits(finish.charge)} cr{#if calendar.budget !== undefined}{' / '}{credits(calendar.budget)} cr{/if}</span>
			</div>
			<p>{multi ? active.name + ' · ' : ''}{measuredAmount(bill.service, calendar.minimumService)}% filled{#if finish.priorCharge !== undefined}{' · '}{costChange(finish.charge, finish.priorCharge)}{multi ? ' across forecasts' : ''}{/if}</p>
			{#if changed && !changed.length}
				<p>Same deliveries{multi ? ' in every forecast' : ''}</p>
			{:else if changed?.length && multi}
				<div class="tabs changed"><span>Changed deliveries</span>
					{#each changed as index}
						<button aria-pressed={forecast === index} onclick={() => selectForecast(index)}>{calendar.forecasts[index].name}</button>
					{/each}
				</div>
			{/if}
		{:else if sample}
			<p><strong class:miss={sample.served < sample.wanted}>{#if change.prior && change.prior.served !== sample.served}{change.prior.served + ' → '}{/if}{sample.served}/{sample.wanted} lots</strong>
				{#if change.spent !== undefined} · Spent {credits(change.spent)} cr{/if}</p>
			{#if change.reason}<p>{change.reason}</p>{/if}
			{#if selected === 'billing' && change.priorSpent !== undefined && change.spent !== undefined}
				<p>{costChange(change.spent, change.priorSpent)} so far</p>
			{/if}
		{/if}
		{#if selected === 'billing'}
			{#if finish}
				{#if multi}
					<p>{active.name} bill {credits(finish.cost)} cr{#if finish.priorCost !== undefined} · {costChange(finish.cost, finish.priorCost)}{/if}</p>
				{/if}
				<p>Spent {credits(change.spent!)} · Owed {credits(bill.remaining)} cr</p>
				<p>Purchase {credits(bill.purchase)} · Operations {credits(bill.operations)} · Uncovered {credits(bill.overage)} · Cover {credits(bill.contracts)}
					{#if season.transferRate} · Transfer {credits(bill.transfer)}{/if}
					{#if bill.services} · Services {credits(bill.services)}{/if}</p>
				{#if bill.contracts}<p>Unused cover {credits(bill.unused)} cr (included).</p>{/if}
			{/if}
			<p>{plan.covered} hosts × {rates[plan.term]} cr/day = <strong>{calendar.dailyCover} cr/day</strong> for {plan.term} days.</p>
			<p>Cover discounts rentals. It adds no hosts. Unused hours expire. Renewing commits the full term, even after the last order.</p>
		{:else if selected === 'depot'}
			<p><strong class:miss={calendar.upfront !== undefined && bill.purchase > calendar.upfront}>{credits(bill.purchase)} cr</strong> at signing{#if calendar.upfront !== undefined}{' · '}limit {credits(calendar.upfront)} cr{/if}</p>
			<p>Order on day 1 at 400 cr each. Pay 1 cr/day per delivered host.</p>
			{#if season.transferRate}<p>Each rental serving orders adds {season.transferRate} cr/day for transfers.</p>{/if}
			<div class="row">
				{#if calendar.delivery}<button onclick={() => seek(waveStart(calendar.delivery!))}>Delivery · day {calendar.delivery}</button>{/if}
				{#if season.failure && plan.buy}<button onclick={() => seek(waveStart(season.failure!))}>Outage · day {season.failure}</button>{/if}
			</div>
			{#if season.failure}<p>One purchased host goes offline for three days from day {season.failure}.</p>{/if}
		{:else if selected === 'rentals'}
			<p>Rentals cost 8 cr/day. Boot takes 6 h. Pods need an order, a free slot and 1 h to start.</p>
			<p>Day {season.peak} for {season.length} days · <strong>{calendar.peakFloor}</strong> rentals booked, capped at {plan.maximum}.</p>
		{:else}
			{#if multi}
				<div class="tabs" aria-label="Forecast to inspect" role="group">
					{#each calendar.forecasts as f, i}
						<button aria-pressed={f === active} onclick={() => selectForecast(i)}>{f.name}</button>
					{/each}
				</div>
			{/if}
			{#if finish}
				<p>Longest shortage per wave{#if calendar.shortageLimit !== undefined}{' · '}{calendar.shortageLimit} h limit{/if}</p>
				{#if active.gap}<button onclick={() => seek(active.gap!)}>Longest shortage · {bill.longest} h ↗</button>{/if}
			{:else}
				<p>Choose a stack for that day's first order. Two Pods on a host fill one {calendar.part === 4 ? 'tank' : 'cone'} lot per hour.</p>
			{/if}
		{/if}
		{#if change.unresolved}
			<button onclick={() => seek(change.unresolved!.from)}>{change.reason} · still short after {change.unresolved.hours} h ↗</button>
		{:else if finish && gap && selected !== 'billing'}
			<p>Day {Math.ceil(gap.from / day)} · short {#if change.priorRecovery !== undefined && change.priorRecovery !== gap.hours}{change.priorRecovery + ' → '}{/if}{gap.hours} h. {gap.reason}.</p>
			<div class="row">
				<button onclick={() => seek(gap!.from)}>Start of shortage</button>
				<button onclick={() => seek(gap!.at)}>Full order ↗</button>
			</div>
		{:else if !finish}
			{#if sample && selected !== 'billing'}
				<p>{sample.ready} ready · {sample.owned} owned{#if sample.offline} · {sample.offline} offline{/if} · {sample.starting} booting{#if sample.cooling} · {sample.cooling} cooling{/if} · {sample.pods} Pods running{#if sample.pending} · {sample.pending} waiting{/if}{#if sample.warming} · {sample.warming} starting{/if}</p>
			{/if}
			<div class="row">
				<button disabled={time <= hour} onclick={() => seek(time - hour)}>−1 h</button>
				<button onclick={() => seek(waveStart(season.peak))}>Day {season.peak} ↗</button>
				<button onclick={() => seek(Math.min(season.days * day, time + hour))}>+1 h</button>
			</div>
		{/if}
	</div>
</div>

<style>
	.bar, .planner {
		padding: 5px;
		font: var(--game-label);
		color: var(--lunar-text);
		background: var(--lunar-panel);
	}
	.bar { display: flex; gap: 6px; align-items: center; justify-content: space-between; }
	.planner { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-items: center; }
	.field { display: flex; justify-content: center; align-items: center; height: 164px; margin-bottom: 44px; }
	.deck { position: relative; flex-shrink: 0; }
	canvas { position: absolute; left: 0; top: 0; image-rendering: pixelated; }
	button {
		font: inherit;
		color: var(--lunar-light);
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-edge);
		min-height: 44px;
		cursor: pointer;
		padding: 4px 8px;
	}
	button:disabled { opacity: 0.5; cursor: default; }
	button:hover, button:focus-visible { border-color: var(--lunar-sand); }
	button[aria-pressed=true] { color: white; border-color: var(--desktop-pressed); background: var(--desktop-title); }
	.column, .column[aria-pressed=true] {
		position: absolute;
		bottom: -42px;
		transform: translateX(-50%);
		padding: 0;
		display: flex;
		align-items: flex-end;
		background: transparent;
		border: none;
	}
	.column[aria-pressed=true] span { background: var(--desktop-title); }
	.column span {
		display: grid;
		width: 100%;
		gap: 3px;
		min-height: 44px;
		align-content: center;
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-edge);
	}
	.column[aria-pressed=true] span, .column:hover span { border-color: currentColor; }
	.column strong { color: inherit; }
	.column.miss, .miss { color: var(--lunar-coral); }
	.tools, .observation { display: grid; gap: 7px; padding: 4px; }
	.row, .tabs, .steps { display: flex; align-items: center; gap: 4px; }
	.row { justify-content: space-between; }
	.changed { flex-wrap: wrap; }
	.changed span { flex-basis: 100%; }
	.steps, .tabs { flex: 1; }
	.steps { gap: 0; touch-action: pan-y; }
	.tabs button, .steps button { flex: 1; padding: 3px 0; }
	.control { display: grid; grid-template-columns: 105px 1fr; gap: 4px; align-items: center; }
	strong { color: var(--lunar-mint); font-weight: normal; }
	p { margin: 0; line-height: 1.45; }
	@media (max-width: 900px) {
		.planner, .bar { font-size: 12px; gap: 5px; }
		.tools, .observation { padding: 2px; gap: 4px; }
		.control { grid-template-columns: 90px 1fr; }
	}
	@media (max-width: 710px) {
		.planner { grid-template-columns: minmax(0, 1fr); }
		.control { grid-template-columns: minmax(64px, 1fr) 220px; }
	}
	@media (min-width: 540px) and (max-width: 710px) and (max-height: 500px) {
		.planner { grid-template-columns: minmax(300px, 1fr) minmax(0, 1fr); }
		.row, .tabs { flex-wrap: wrap; }
		.row button { flex: 1; }
	}
	@media (max-height: 600px) {
		p { line-height: 1.28; }
		.planner { padding-block: 0; }
	}
</style>
