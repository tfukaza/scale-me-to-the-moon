<script lang="ts">
	import { visibleRead, sourceName, title, copyAge } from './template';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import {
		copyAt,
		tripAt,
		tripPlace,
		unavailableRead,
		type LineStage,
		type LineTrip,
	} from '../game/infrastructure/line-trip';
	import type { runLine } from '../game/infrastructure/service-line';

	let {
		trip,
		line,
		now,
		onseek,
		onexit,
		onprogram,
		ram,
	}: {
		trip: LineTrip;
		line: ReturnType<typeof runLine>;
		now: number;
		onseek: (at: number) => void;
		onexit: () => void;
		onprogram: () => void;
		ram: boolean;
	} = $props();

	const names = { api: 'API', render: 'Renderer', db: 'Postgres', replica: 'Replica' };
	const ms = (n: number) => Math.round(n * 10) / 10;
	const stage = $derived(tripAt(trip, now));
	// A dispatch and its first wire share a timestamp. Always step to a
	// distinct instant, including when a dispatch failed immediately.
	const copy = $derived(copyAt(trip, now));
	const previous = $derived(trip.times.findLast((t) => t < now));
	const next = $derived(trip.times.find((t) => t > now));
	const elapsed = $derived(ms(Math.max(0, Math.min(now, trip.end) - trip.at)));
	const settled = $derived(now >= trip.end);
	const read = $derived(visibleRead(trip, now));
	const storage = $derived(
		trip.stages.find((s) => s.kind === 'cpu' && (s.role === 'db' || s.role === 'replica')),
	);

	function endpoint(id: string) {
		const role = trip.stages.find((s) => s.host === id)?.role;
		return role ? names[role] : 'Crew';
	}

	function action(s?: LineStage) {
		if (!s) return 'Awaiting dispatch';
		const name = s.role ? names[s.role] : 'Service';
		switch (s.kind) {
			case 'send':
				return 'Crew sent request';
			case 'flight':
				return endpoint(s.leg!.from) + ' → ' + endpoint(s.leg!.to);
			case 'wait':
				return read?.leader ? 'Waiting for #' + read.leader : 'Sharing a table read';
			case 'queue':
				return name + ' · queue #' + tripPlace(line, s, now);
			case 'cpu':
				if (s.role === 'db' || s.role === 'replica')
					return name + (trip.mode === 'save' ? ' · save ' : ' · read ') + (trip.key ?? 'row');
				if (s.role === 'api' && trip.mode === 'open') return 'API · open ' + (trip.key ?? 'drawing');
				return name + ' · CPU';
			case 'empty':
				return name + ' · no row for ' + (trip.key ?? 'this key');
			case 'commit':
				return 'Postgres committed the row';
			case 'served':
				if (trip.mode === 'save') return 'Receipt delivered';
				return 'Delivered' + (trip.revision === undefined ? '' : ' v' + trip.revision);
			case 'incorrect':
				return 'Got v' + trip.revision + ' · wanted v' + trip.wanted;
			case 'refused':
				return name + ' refused';
			case 'offline':
				return name + ' offline';
			case 'deadline':
				return 'Time ran out';
			case 'cutoff':
				return 'Unfinished at close';
			case 'interrupted':
				return name + ' interrupted';
			case 'unavailable':
				if (read && unavailableRead(trip, now)) return sourceName(read) + ' unavailable';
				return storage && storage.end <= now ? 'No drawing returned' : 'No ready ' + name + ' Pod';
		}
	}

	function waitAt(role: LineStage['role']) {
		const wait = trip.stages.find((s) => s.kind === 'queue' && s.role === role);
		return wait && wait.end <= now ? ms(wait.end - wait.at) : 0;
	}

	function replication(s: LineStage) {
		switch (s.kind) {
			case 'flight':
				return 'Copy crossing fabric to B';
			case 'queue':
				return 'Standby queue #' + tripPlace(line, s, now);
			case 'cpu':
				return 'Standby B is writing';
			case 'apply': {
				const lag = trip.copy?.lag;
				if (lag === undefined || !settled || trip.result !== 'served') return 'Standby B updated';
				return lag === 0
					? 'Standby updated with receipt'
					: 'B updated ' + ms(Math.abs(lag)) + ' ms ' + (lag > 0 ? 'later' : 'earlier');
			}
			case 'interrupted':
				return 'Standby write interrupted';
			case 'refused':
				return 'Standby refused the copy';
			case 'cutoff':
				return 'Copy unfinished';
			default:
				return 'Copy undelivered';
		}
	}

	function detail(s?: LineStage) {
		if (!s) return 'Starts at ' + ms(trip.at) + ' ms';
		const duration = ms(now - s.at) + ' ms';
		if (s.kind === 'commit') return 'Receipt on the way';
		if (s.refusal) {
			const r = s.refusal;
			if (r.cause === 'pool') return 'Pool wait ' + ms(r.wait) + ' ms · limit ' + ms(r.maxWait) + ' ms';
			if (r.required !== undefined && r.remaining < r.required)
				return ms(r.remaining) + ' ms left · needs ' + ms(r.required) + ' ms';
			return 'Slot in ' + ms(r.wait) + ' ms · can wait ' + ms(r.maxWait) + ' ms';
		}
		if (s.kind === 'wait') return 'Pod ' + s.pod + ' · ' + (trip.key ?? 'same key') + ' · ' + duration;
		if (s.kind === 'queue') return now === s.at ? 'Joined the queue' : 'Waiting ' + duration + ' for CPU';
		if (s.kind === 'cpu') {
			const wait = waitAt(s.role);
			return (now === s.at ? 'Started' : duration) + (wait ? ' · waited ' + wait + ' ms' : ' · no wait');
		}
		// Cache evidence first exists when the caller has finished its work.
		const hit = read?.source === 'memory';
		if (s.kind === 'flight') {
			const via =
				trip.mode === 'save'
					? s.leg!.reply
						? 'Receipt'
						: 'Save'
					: hit
						? 'Cache hit'
						: s.leg!.reply
							? 'Reply'
							: read
								? ram
									? 'RAM miss'
									: 'Table read'
								: 'Request';
			const transit = ms((s.leg!.due ?? s.leg!.end) - s.leg!.start);
			return via + ' · ' + (now === s.at ? transit + ' ms hop' : duration + ' in flight');
		}
		if (s.kind === 'served' || s.kind === 'incorrect') {
			if (trip.mode === 'save') return copy ? '' : 'Saved ' + trip.key + ' v' + trip.revision;
			if (read?.source === 'shared') return 'Shared the same table read';
			if (hit) return title[read.role] + ' RAM · ' + copyAge(read) + ' old';
			if (storage?.role) return 'Read from ' + names[storage.role];
		}
		if (settled && trip.limit) {
			const wait = waitAt(trip.limit);
			if (wait) return names[trip.limit] + ' wait · ' + wait + ' ms';
		}
		if (s.kind === 'refused') return 'No slot in time';
		if (s.kind === 'interrupted' && !settled) return 'Waiting for reply';
		return settled ? 'No reply to crew' : 'Request sent';
	}
</script>

<section class="ticket" aria-label="Request journey">
	<div class="order">
		<span
			>{trip.mode === 'save'
				? 'Save'
				: '#' + trip.ordinal + ' · ' + (trip.mode === 'open' ? 'Open' : 'Print')}
			{trip.key ?? ''}{trip.wanted === undefined ? '' : ' v' + trip.wanted}</span
		>
		<time aria-label="{elapsed} ms elapsed of {ms(trip.due - trip.at)} ms"
			>{elapsed} / {ms(trip.due - trip.at)} ms</time
		>
		<button aria-label="Close request journey" title="Back to tools" onclick={onexit}
			><PixelIcon name="X" /></button
		>
	</div>
	<div class="steps">
		<button
			aria-label="Previous step"
			disabled={previous === undefined}
			onclick={() => previous !== undefined && onseek(previous)}
		>
			<PixelIcon name="ChevronLeft" />
		</button>
		{#if read && settled}
			<button
				class="inspect"
				onclick={onprogram}
				aria-label={'Inspect ' + title[read.role] + ' Pod ' + read.pod + ' · ' + sourceName(read) +
					(stage?.refusal ? ' · ' + action(stage) + ' · ' + detail(stage) : '')}
				title={'Open the ' + title[read.role] + ' program (P)'}
			>
				<span aria-live="polite" class:served={trip.result === 'served'} class:bad={trip.result === 'missed'}
					>{action(stage)}</span
				>
				{#if stage?.refusal}
					<span class="detail">{detail(stage)}</span>
					<span class="edit">
						{#if trip.limit && waitAt(trip.limit)}{names[trip.limit]} wait {waitAt(trip.limit)} ms · {/if}
						{title[read.role]} program ›
					</span>
				{:else}
					<span class="edit"
						>{title[read.role]} Pod {read.pod} · {sourceName(read)}
						{read.source === 'memory' ? copyAge(read) + ' old' : ''}&nbsp;›</span
					>
				{/if}
			</button>
		{:else}
			<div>
				<div
					aria-live="polite"
					class:served={settled && trip.result === 'served'}
					class:bad={settled && trip.result === 'missed'}
				>
					{action(stage)}
				</div>
				<div class="detail">{detail(stage)}</div>
				{#if copy}
					<div
						class="copy"
						class:served={copy.kind === 'apply'}
						class:bad={!['cpu', 'flight', 'queue', 'apply'].includes(copy.kind)}
					>
						{replication(copy)}
					</div>
				{:else if stage?.refusal && trip.limit && waitAt(trip.limit)}
					<div class="detail">{names[trip.limit]} wait · {waitAt(trip.limit)} ms</div>
				{/if}
			</div>
		{/if}
		<button
			aria-label="Next step"
			disabled={next === undefined}
			onclick={() => next !== undefined && onseek(next)}
		>
			<PixelIcon name="ChevronRight" />
		</button>
	</div>
</section>

<style>
	.ticket {
		grid-column: 1 / -1;
		width: min(540px, 100vw - 16px);
		max-width: 650px;
		border: var(--edge);
		background: var(--face);
	}
	.order,
	.steps {
		display: grid;
		align-items: center;
	}
	.order {
		grid-template-columns: 1fr auto 44px;
		padding-left: 10px;
		color: var(--lunar-sand);
	}
	.steps {
		grid-template-columns: 44px 1fr 44px;
		text-align: center;
		min-height: 58px;
		border-top: var(--edge);
	}
	.steps button {
		height: 100%;
	}
	.steps .inspect {
		display: grid;
		justify-content: stretch;
		align-content: center;
		gap: 4px;
		padding: 4px 2px;
		min-height: 44px;
		font: inherit;
	}
	.inspect .edit {
		color: #8dccff;
	}
	.steps .inspect:hover .edit,
	.steps .inspect:focus-visible .edit {
		text-decoration: underline;
	}
	time,
	.detail {
		color: var(--lunar-muted);
	}
	.copy {
		color: #8dccff;
	}
	.steps:has(.copy),
	.steps:has(.detail + .detail) {
		min-height: 70px;
	}
	.served {
		color: var(--lunar-mint);
	}
	@media (max-width: 850px) {
		.ticket {
			width: 100%;
			font-size: 12px;
		}
	}
	@media (max-width: 375px) {
		.order {
			padding-left: 6px;
			font-size: 11px;
		}
		.detail,
		.inspect .edit {
			font-size: 11px;
		}
	}
	@media (max-height: 520px) {
		.steps {
			min-height: 46px;
		}
	}
	@media (max-height: 520px) and (min-width: 460px) {
		.ticket {
			width: 100%;
			font-size: 11px;
		}
		.steps:has(.copy),
		.steps:has(.detail + .detail) {
			min-height: 58px;
		}
	}
</style>
