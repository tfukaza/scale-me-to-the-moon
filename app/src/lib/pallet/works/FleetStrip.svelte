<script lang="ts">
	import { day, hour } from '../../game/resources/portfolio';
	import { waveStart, type CalendarReplay, type Cohort } from './calendar-replay';
	import type { FleetComparison, FleetPanel } from './fleet-comparison';
	import { credits, costChange } from './fleet-labels';

	let { calendar, forecast, selectForecast, time, sample, next, seek, inspect, watch, change, open }: {
		calendar: CalendarReplay;
		forecast: number;
		selectForecast: (index: number) => void;
		time: number;
		sample?: Cohort;
		next?: number;
		seek: (at: number) => void;
		inspect: () => void;
		watch: () => void;
		change: FleetComparison;
		open: (kind: FleetPanel, source: HTMLElement) => void;
	} = $props();
	const peak = $derived(calendar.season.peak);
	const multi = $derived(calendar.forecasts.length > 1);
	const run = $derived(calendar.forecasts[forecast]);
	const bill = $derived(change.contract);
	const gap = $derived(change.recovery);
	const delta = $derived(bill && costChange(bill.charge, bill.priorCharge));
</script>

<div class="strip">
	<div class="reel">
		<button onclick={e => open('orders', e.currentTarget)}>Orders</button>
		{#if multi}
			<button title="Change forecast at this hour" onclick={() => selectForecast((forecast + 1) % calendar.forecasts.length)}>
				{run.name} ↻
			</button>
		{/if}
		<button class:short={bill && calendar.budget !== undefined && bill.charge > calendar.budget}
			onclick={e => open('billing', e.currentTarget)}>
			{#if bill}{multi ? calendar.basis : 'Bill'} {credits(bill.charge)} cr
			{:else if change.spent !== undefined}Spent {credits(change.spent)} cr
			{:else}Billing{/if}
		</button>
	</div>
	<div class="reel">
		{#if sample}
			<button aria-label="Watch peak" title="Replay the peak in slow motion" onclick={watch}>▶</button>
			<button aria-label="Previous hour" disabled={time < 2 * hour} onclick={() => seek(change.at - hour)}>‹</button>
			<button class="lots" class:short={sample.wanted > sample.served} aria-label="Inspect pallet" onclick={inspect}>
				{#if change.prior && change.prior.served !== sample.served}{change.prior.served}→{/if}{sample.served}/{sample.wanted} lots
			</button>
			<button aria-label="Next hour" disabled={time >= calendar.season.days * day} onclick={() => seek(change.at + hour)}>›</button>
			{#if next}
				<button title="Next change in demand, hosts or Pods" onclick={() => seek(next!)}>Next change</button>
			{:else if change.unresolved}
				<button class="short" onclick={() => seek(change.unresolved!.from)}>Still short · {change.unresolved.hours} h</button>
			{:else if gap}
				<button class:short={gap.hours > (calendar.shortageLimit ?? Infinity)}
					title="Go to the start of this shortage" onclick={() => seek(gap!.from)}>
					D{Math.ceil(gap.from / day)} short {#if change.priorRecovery !== undefined && change.priorRecovery !== gap.hours}{change.priorRecovery}→{/if}{gap.hours} h
				</button>
			{:else}
				<button onclick={() => seek(waveStart(peak))}>Peak ↗</button>
			{/if}
		{:else}
			<button onclick={() => seek(waveStart(peak))}>Peak · day {peak} ↗</button>
			<button class="watch" onclick={watch}>▶ Watch peak</button>
		{/if}
	</div>
	{#if change.unresolved}
		<span>{change.reason}</span>
	{:else if delta}
		<span>{bill?.changedForecasts?.length === 0 ? 'Same deliveries · ' : ''}{delta}</span>
	{:else if change.reason && !bill}
		<span>{change.reason}</span>
	{/if}
</div>

<style>
	.strip { width: 100%; display: grid; gap: 3px; color: #d3dee2; font: var(--game-label); text-align: center; }
	.strip span { color: var(--lunar-text); padding: 2px; }
	.reel { display: flex; align-items: stretch; gap: 3px; }
	button {
		flex: 1 1 auto;
		min-width: 36px;
		padding: 3px;
		font: inherit;
		color: inherit;
		background: #1e323f;
		border: 1px solid var(--lunar-edge);
		min-height: 38px;
		cursor: pointer;
	}
	.lots, .watch { color: #adf1be; }
	.short { color: #ff9e89; }
	button:is(:hover, :focus-visible) { border-color: currentColor; }
	button:disabled { opacity: 0.5; }
</style>
