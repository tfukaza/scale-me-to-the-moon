<script lang="ts">
	import { hourLabel } from './calendar-replay';
	import { evidence, goalText, measure, missed, timestamp } from '$lib/pallet/works/playback';
	import type { UplinkFocus, UplinkTrip } from './uplink-trace';
	import type { Shift } from '$lib/pallet/works/catalog';
	import type { ForecastTrace } from '$lib/pallet/works/fleet-trace';
	import type { Playback } from '$lib/pallet/works/playback';
	import type { Check, Mark, OrderCard, Receipt } from '$lib/pallet/works/types';

	let {
		campaign,
		card,
		check,
		cleared,
		compact,
		compared,
		delivery,
		incident,
		magnify,
		missedTrip,
		next,
		nextLabel,
		play,
		prior,
		receipt,
		recipe,
		replayIssue,
		shift,
		track,
		trip,
		unfinished,
		uplinkFocus,
		dismiss,
		jump,
		open,
		seek,
		watchContact,
	}: {
		campaign: readonly Shift[];
		card: OrderCard;
		check: Check;
		cleared: number;
		compact: boolean;
		compared: { check: Check; before: Check | undefined; wait: number; delta: string; };
		delivery: Mark | undefined;
		incident: Mark;
		magnify: boolean;
		missedTrip: UplinkTrip | undefined;
		next: Shift;
		nextLabel: string;
		play: Playback;
		prior: Check | undefined;
		receipt: Receipt;
		recipe: NonNullable<Mark['models']>['recipe'] | undefined;
		replayIssue: number;
		shift: Shift;
		track: ForecastTrace | undefined;
		trip: UplinkTrip | undefined;
		unfinished: Shift | undefined;
		uplinkFocus: UplinkFocus | undefined;
		dismiss: () => void;
		jump: (i: number) => void;
		open: (s: Shift, advancing?: boolean) => void;
		seek: (t: number, index?: number | undefined, keepStream?: boolean, keepFocus?: boolean) => void;
		watchContact: () => void;
	} = $props();
</script>

{#snippet review()}
	{#if compared.wait >= 0 && (play.passed || check.resource !== 'cpu') && (compared.delta || play.problem < 0 || (incident?.slip?.late && receipt.marks[compared.wait].queue))}
		<div class="row wait">
			<button onclick={() => jump(compared.wait)}>Longest wait</button>{compared.delta ||
				receipt.marks[compared.wait].text}
		</div>
	{/if}
	{#if play.passed}
		<p>{card.lesson}</p>
		{#if play.inspect >= 0}<button onclick={() => jump(play.inspect)}>Inspect return</button>{/if}
	{/if}
{/snippet}
<div class="result" class:passed={play.passed} aria-live="polite">
	<details open>
			<summary>{play.passed ? 'Why it worked' : 'Review run'}</summary>
			{#if receipt.review?.note && (!receipt.review.onlyHere || receipt.review.box === delivery)}
				<p>{receipt.review.note}</p>
			{/if}
			{#if receipt.revision && incident?.models?.recipe && missed(incident)}
				<p>PostgreSQL began reading at {receipt.revision.read} ms. The new parts were saved at {receipt.revision.committed} ms. Assembly kept the parts it read.</p>
			{/if}
			{#if !play.passed && incident && evidence(incident) !== incident.text}<p>{incident.text}</p>{/if}
			{#if !recipe || !compact}
				<p>{goalText(check)} · {prior ? measure(prior) + ' → ' : ''}{measure(check)}</p>
			{/if}
			{@render review()}
		</details>
	{#if play.passed && !unfinished}
		<strong>Campaign complete · {cleared} / {campaign.length} goals</strong>
		<a href="/">Main menu</a>
	{:else if play.passed && next && magnify}<button onclick={() => open(next, true)}
			>Next {nextLabel} →</button
		>
	{:else if play.passed && !next && unfinished}
		<button onclick={() => unfinished && open(unfinished, true)}
			>First unfinished goal →</button
		>
	{:else if !magnify && !play.passed && incident && (incident.at < receipt.duration || ((play.assembly || play.dispatch || play.uplink) && play.replayContact))}
		{#if play.replayContact}
			<button onclick={() => { dismiss(); watchContact(); }}>{play.replayContact.title}{uplinkFocus && missedTrip && missedTrip !== trip ? ' · ' + missedTrip.name : ''} ↺</button>
		{:else}
			{@const start = receipt.marks[replayIssue].at}
			<button onclick={() => { dismiss(); seek(start, replayIssue); }}>See {#if receipt.calendar && receipt.calendar.forecasts.length > 1}{receipt.calendar.forecasts[receipt.marks[replayIssue].forecast ?? receipt.calendar.focus].name} · {/if}{track ? hourLabel(start) : timestamp(start)} ↺</button>
		{/if}
	{:else if !play.passed && play.problem >= 0 && magnify}<button
			onclick={() => jump(play.problem)}
			>{incident?.models?.edit
				? 'Trace edit'
				: incident?.models
					? 'Trace reply'
					: incident?.assemblies || incident?.pair || incident?.comparison
						? 'Trace joint'
						: incident?.stage === 'Held'
							? 'Trace hold'
							: incident?.slip
								? !incident.slip.complete
									? 'Trace gap'
									: incident.slip.late
										? 'Trace late reply'
										: incident.request?.operation === 'Read' ? 'Trace lookup' : 'Trace delivery'
								: 'Trace incident'}</button
		>{/if}
</div>

<style>
	:global(.flight .console) *:is(:global(.ticket button:not(.inspect, .target)), .result button) {
		border: 1px solid;
		border-color: var(--desktop-bevel);
	}
	:global(.flight .console) button:hover { background-color: var(--lunar-inset); }
	:global(.flight .compact) .result summary { padding: 4px 0; }
	:global(.compact) .result {
		padding: 0;
		margin: 0;
		border: 0;
		background: none;
		gap: 4px;
	}
	:global(.compact) .result summary {
		padding: 4px 0;
		color: var(--lunar-muted);
	}
	:global(.flight) .result {
		flex-wrap: wrap;
		font: var(--game-reading);
	}
	.result details {
		flex: 1 1 240px;
	}
	.result summary {
		cursor: pointer;
		font: var(--game-label);
		padding: 4px;
	}
	.result details p {
		margin-block: 6px;
	}
	p {
		margin: 0;
	}
	a {
		color: var(--lunar-muted);
	}
	.row,
	.result {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.result {
		justify-content: space-between;
	}
	button {
		font: var(--game-label);
		background: var(--lunar-raised);
		color: var(--lunar-light);
		border: 0;
		padding: 2px 5px;
	}
	button {
		cursor: pointer;
	}
	button:hover:enabled,
	button:focus-visible {
		border-color: var(--lunar-sand);
		color: var(--lunar-sand);
	}
	button:disabled {
		opacity: 0.48;
		cursor: default;
	}
	.row {
		flex-wrap: wrap;
		gap: 6px;
	}
	.wait {
		margin: 5px 0;
		color: var(--lunar-sand);
	}
	strong {
		color: var(--lunar-sand);
		font-weight: 400;
	}
	.result {
		padding: 9px 11px;
		background: var(--lunar-panel);
		margin: 4px 0 7px;
		border-left: 4px solid var(--lunar-coral);
	}
	.result strong {
		color: var(--lunar-coral);
		margin-right: 12px;
	}
	.result.passed {
		border-color: var(--lunar-mint);
	}
	.passed strong {
		color: var(--lunar-mint);
	}
	:global(.workbench .order) .result { margin: 0; padding: var(--ui-gap); flex-wrap: wrap; gap: var(--ui-gap); }
	:global(.workbench .order) .result p { margin: 0; }
	@media (max-width: 740px) {
		/* Make room for the ram and both input racks below the current pair. */
		:global(.pairing .order > *):is(p) {
			display: none;
		}
		button {
			font-size: 12px;
			padding: 7px 6px;
		}
		.row {
			gap: 4px;
		}
	}
	@media (min-width: 560px) and (max-width: 899px) and (max-height: 520px) {
		:global(.order:has(.addressWatch, .jobWatch) > *):is(:not(.addressWatch, .jobWatch)) {
			display: none;
		}
	}
	@media (max-width: 740px) {
		:global(.flight .compact .order.watchingJob > *):is(:not(.ticket)) { grid-column: 1 / -1; }
	}
	@media (min-width: 960px) and (pointer: fine) {
		:global(.flight .compact) .result summary { padding-block: var(--ui-seam); }
	}
	@media (max-width: 810px) {
		:global(.flight .compact) .result details:not([open]) {
			flex-basis: 145px;
		}
	}
	:global(.expanse .console) button { font: var(--game-label); padding: 6px; }
</style>
