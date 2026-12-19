<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { FollowRows, RowPackage } from './roof-program';
	import type { querySnapshot } from '../../game/resources/query-line';
	import { kitFrame } from './grid-floor';
	import type { Mark } from './types';

	type Frame = ReturnType<typeof querySnapshot>;
	let { frame, time, seek, watch, watching, riding, fieldKey }: {
		frame: Frame;
		fieldKey: Snippet;
		time: number;
		seek: (at: number, delivery?: Mark) => void;
		watch: FollowRows;
		riding?: RowPackage['row'];
		watching: boolean;
	} = $props();
	const ticket = $derived(frame.trip.input.request);
	const ticketLabel = $derived('Ticket ' + (frame.trip.input.key + 1));
	const failed = $derived(frame.outcome && (frame.outcome.op === 'drop' || !frame.outcome.slip?.complete || frame.outcome.slip.late));
	const judged = $derived(frame.reviewed);
	const wrong = $derived(judged?.review?.field);
	const empty = [0, 1, 2, 3, 4, 5];
	let strip = $state<HTMLDivElement>();

	function variants(columns: Frame['trip']['fields'], row: Frame['page'][number]['row'] | Frame['trip']['fields']) {
		let detail = '';
		for (const name in columns) {
			if (Object.hasOwn(row, name)) detail += (detail ? ' · ' : '') + name + ' ' + row[name];
		}
		return detail;
	}

	function more() {
		if (!strip) return;
		strip.scrollLeft = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1
			? 0 : strip.scrollLeft + strip.clientWidth + 2;
	}

	// Follow the inspected car, not the tail. A manual scroll can still
	// browse the rest of the train while paused.
	$effect(() => {
		if (!strip || (!riding && !judged)) return;
		const row = strip.querySelector<HTMLElement>('.chosen');
		if (!row) return;
		const left = row.offsetLeft;
		const right = left + row.offsetWidth - strip.clientWidth;
		if (right > strip.scrollLeft) strip.scrollLeft = right;
		else if (left < strip.scrollLeft) strip.scrollLeft = left;
	});
</script>

{#snippet tile(item: Frame['page'][number])}
	{@const review = item.review}
	{@const at = review?.at ?? item.at}
	{@const status = review ? review.rejected ?? 'Kept' : frame.outcome ? 'Stopped' : 'In transit'}
	{@const label = '#' + item.row.id + ' · ' + status}
	{@const fields = variants(frame.trip.fields, item.row)}
	<button class="well" class:kept={review && !review.rejected} class:skipped={review?.cause === 'limit'} class:failed={review?.cause === 'mismatch'}
		class:chosen={riding ? riding === item.row : judged === item}
		title={label + ' · ' + fields + ' · ' + (review ? 'Inspect at ' : 'Follow from ') + at + ' ms'} aria-label={label}
		onclick={() => watch(frame.trip, item)}>
		<span class="cargo" style:--frame={kitFrame(item.row.cargo)}></span>
		<span>{review ? review.cause === 'limit' ? '−' : review.rejected ? '×' : '✓' : ''}#{item.row.id}</span>
	</button>
{/snippet}

<div class="rack">
	{#if frame.saves}
		<div class="counts">
			<span>{frame.saves.length} saves</span><span>{frame.receipts} receipts</span>
			<span class:failed={frame.late > 0}>{frame.late} late</span>
		</div>
		<div class="load" role="group" aria-label="Save receipts">
			<div class="slots" style:--n={6}>
				{#each frame.saves as save (save.trip)}
					{@const id = save.trip.input.request?.order.actual[0]?.key}
					{@const late = save.result?.slip?.late}
					{@const status = save.receipt ? late ? 'Late receipt' : 'Receipt delivered'
						: save.result ? 'No receipt' : save.committed !== undefined ? 'Saved' : save.writing ? 'Writing' : 'Sent'}
					{@const label = '#' + id + ' · ' + status}
					{@const fields = variants(save.trip.fields, save.trip.fields)}
					<button class="well" disabled={!save.result && save.committed === undefined}
						class:kept={save.receipt && !late} class:failed={late || (save.result && !save.receipt)}
						class:working={save.writing} aria-label={label} title={label + ' · ' + fields}
						class:chosen={save.trip === frame.trip && !!save.result}
						onclick={() => seek(save.result?.at ?? save.committed ?? save.trip.at, save.result)}>
						<span class="cargo" style:--frame={kitFrame(save.trip.traces[0].initial, save.receipt)}></span>
						<span>{save.receipt ? late ? '!' : '✓' : save.result ? '×' : ''}#{id}</span>
					</button>
				{/each}
			</div>
		</div>
	{:else}
		<div class="counts">
			<span>{frame.examined} checked</span><span>{frame.received} fetched</span>
			<span class="kept">{frame.kept} kept</span>
			{#if frame.received > empty.length}
				<button class="more" aria-label={'Show more rows · ' + frame.skipped + ' skipped'}
					title="Browse all rows" onclick={more}>{frame.skipped} skipped ›</button>
			{:else}
				<span class:skipped={frame.skipped > 0}>{frame.skipped} skipped</span>
			{/if}
		</div>
		<div class="load" role="group" aria-label="Packages from PostgreSQL">
			{#key frame.trip}
				<div class="slots train" style:--n={6} bind:this={strip}>
					{#each frame.rows as item (item.row)}{@render tile(item)}{/each}
					{#each empty as i}
						{#if i >= frame.received}<span class="well vacant"></span>{/if}
					{/each}
				</div>
			{/key}
		</div>
	{/if}
	<div class="verdict">
	{#if !frame.saves && (frame.received || watching)}
		<button class="watch" aria-label={'Follow rows for ' + ticketLabel + ' at ' + frame.trip.at + ' ms'}
			title={'Follow rows to delivery · ' + (ticket?.address ?? ticketLabel) + ' · ' + frame.trip.at + ' ms'}
			onclick={() => watch(frame.trip)}>▶ {ticketLabel}</button>
	{/if}
	<p class:failed>
		{#if time >= frame.trip.at}
			{#if frame.saves || (!frame.received && !watching)}{ticketLabel} · {/if}
			{#if riding}
				#{riding.id} · In transit
			{:else if judged}
				<span class:skipped={judged.review?.cause === 'limit'} class:failed={!!wrong} class:kept={!judged.review?.rejected}>#{judged.row.id} · {judged.review?.rejected ?? 'Kept'}</span>
				{#if wrong}
					<br />{judged.row[wrong]} · needs {frame.trip.fields[wrong]}
				{:else if judged.review?.cause === 'limit'}
					<br />Matches but the page is full
				{/if}
			{:else if frame.saves && frame.outcome?.op === 'reply' && !frame.outcome.slip?.complete}
				No receipt for #{ticket?.order.actual[0]?.key} · {frame.outcome.roundTripMs} ms
			{:else if !frame.saves && frame.outcome?.op === 'reply' && frame.outcome.order && frame.outcome.slip}
				{@const { order, slip, roundTripMs } = frame.outcome}
				{slip.matched}/{order.wanted.length} in order · {slip.late ? slip.lateByMs + ' ms late' : roundTripMs + ' ms'}
				{#if frame.skippedWireMs > 0}<br /><span class="skipped">Skipped rows · {frame.skippedWireMs} ms on cable</span>{/if}
			{:else}
				{frame.outcome?.text ?? ticket?.address}
			{/if}
		{/if}
	</p>
	{@render fieldKey()}
	</div>
</div>

<style>
	.rack { padding: 0; font: var(--game-label); container: rack / inline-size; }
	.counts { display: flex; justify-content: space-between; align-items: center; font-size: 10px; min-height: 18px; }
	button { font: inherit; color: var(--lunar-light); background: var(--lunar-panel); cursor: pointer; }
	button:disabled { cursor: default; }
	.more { color: var(--lunar-sand); padding: 1px; border: 0; }
	.verdict { display: flex; align-items: center; gap: 6px; margin-bottom: 3px; }
	.verdict p { flex: 1; }
	.watch { flex: none; min-height: 44px; padding: 1px 6px; color: var(--lunar-mint); border: 1px solid currentColor; }
	.train { position: relative; }
	.load { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 2px; margin-block: 1px 2px; }
	.slots {
		grid-column: span var(--n); display: grid; grid-auto-flow: column; gap: 2px;
		grid-auto-columns: calc((100% + 2px) / var(--n) - 2px);
		overflow-x: auto; overflow-anchor: none; overscroll-behavior-x: contain; scrollbar-width: none;
	}
	.well {
		display: grid; justify-items: center; align-content: end; box-sizing: border-box; min-height: 42px; padding: 0 0 1px;
		border: 0; font-size: 10px; line-height: 11px;
	}
	.vacant { background: var(--lunar-inset); }
	.kept { color: var(--lunar-mint); }
	.skipped, .working { color: var(--lunar-amber); }
	.well.kept { border-color: currentColor; background: #d4e5d4; }
	.well.skipped { border-color: currentColor; background: #eee3cc; }
	.well.failed { background: #efd6d6; }
	.well.working, .well.failed { border-color: currentColor; }
	.well.chosen { outline: 1px solid currentColor; outline-offset: -3px; }
	button:enabled:hover, button:focus-visible { border-color: var(--lunar-sand); color: var(--lunar-light); }
	button:focus-visible { outline: 1px solid var(--lunar-sand); outline-offset: -3px; }
	.cargo {
		--u: max(var(--physical-pixel), round(down, 1px, var(--physical-pixel)));
		width: calc(32 * var(--u)); height: calc(28 * var(--u));
		background: url('/machines/grid-cargo.png') calc(-32 * var(--u) * var(--frame)) center / auto calc(40 * var(--u)) no-repeat;
		image-rendering: pixelated;
	}
	p { margin: 0; color: var(--lunar-sand); min-height: 26px; font-size: 11px; line-height: 13px; }
	.failed { color: var(--lunar-coral); }
	@media (min-height: 521px), (min-width: 960px) {
		@container program (min-width: 651px) {
			.rack { padding-top: 5px; }
			.counts { min-height: 22px; }
			.load { margin-block: 3px 6px; }
			.well { min-height: 56px; padding-bottom: 3px; }
			.cargo { height: calc(40 * var(--u)); }
			p { font-size: 12px; line-height: 16px; min-height: 32px; }
			@container rack (min-width: 277px) {
				.counts { font-size: 11px; }
				.more { padding: 2px; }
			}
		}
	}
</style>
