<script lang="ts">
	import type { YardArt } from '../scene';
	import type { Receipt } from './types';
	import { outcome, type Playback } from './playback';
	import type { Layout } from './construction';
	import type { DispatchWindow } from './dispatch-trace';
	import { dispatchAt, type DispatchLane, type DispatchTicket } from './dispatch-board';
	import { dispatchControl } from './dispatch-floor';

	let { play, time, layout, art, focus, missing, previous, selected, onselect, onindex, onwatch, locate, follow, seek }: {
		play: Playback;
		time: number;
		layout: Layout;
		art?: YardArt;
		focus?: DispatchWindow;
		missing?: DispatchTicket;
		previous?: Receipt;
		selected: number;
		onselect: (i: number) => void;
		onindex: (slot: number, index: number) => void;
		onwatch: (contact: DispatchWindow) => void;
		locate: (pad: number) => void;
		follow: (pad: number, at: number, ticket?: DispatchTicket) => void;
		seek: (at: number) => void;
	} = $props();

	// Read the same visit the crane, queue and worker are following.
	// This instrument owns neither a second camera nor a separate clock.
	const line = $derived(play.dispatch!);
	const lanes = $derived(line.log.lanes);
	const lane = $derived(lanes[selected]);
	const sockets = $derived(play.shift.card.sockets);
	const socket = $derived(sockets[lane.slot]);
	const pin = $derived(play.pins[lane.slot]);
	const via = $derived(!!pin);
	const receiver = $derived(lane.receiver);
	const blocked = $derived(!!receiver && via && !play.pins[receiver.slot]);
	const tracked = $derived(focus?.dispatch);
	const cursor = $derived.by(() => {
		void time;
		const picked = tracked ?? line.current;
		return dispatchAt(lane, time, picked && line.lane(picked) === selected ? lane.tickets.indexOf(picked) : undefined);
	});
	const ticket = $derived(missing ? undefined : cursor.ticket);
	const build = $derived(ticket?.build);
	const held = $derived(ticket && line.holder(ticket, time));
	const before = $derived(previous && previous !== play.receipt && ticket ? line.prior(ticket, previous) : undefined);
	const comparison = $derived(ticket && before && !build ? line.compare(ticket, before) : undefined);
	const meter = $derived(lane.batches?.at(time));
	const delay = $derived(play.receipt.checks.find(c => c.resource === 'counter'));
	const closed = $derived(time >= play.receipt.duration);
	const firstStamp = $derived(lane.batches?.firstEntry);
	const firstBatch = $derived(lane.batches?.postings[0]);
	const stampTicket = $derived(firstStamp === undefined ? undefined :
		lane.tickets.find(t => t.stops.some(s => s.phase === 'commit' && s.at === firstStamp)));
	const batchTicket = $derived(firstBatch && lane.tickets.find(t => t.id === firstBatch.id));
	const cut = $derived(line.log.cuts?.find(c => time >= c.start && time < c.end));
	const ms = (value: number) => Number(value.toFixed(2)) + ' ms';
	const reached = (at?: number) => at !== undefined && at <= time;

	// A read can be blocked by another crew's build. Keep the original
	// instant while following the holder, even through a new measurement.
	let origin = $state.raw<DispatchWindow>();
	const back = $derived(origin && line.refit(origin.dispatch));
	function inspectHolder() {
		if (!ticket || !held) return;
		origin = line.watch(ticket, time);
		onwatch(line.watch(held));
	}
	function restore() {
		if (back && origin) onwatch(line.watch(back, origin.from));
		origin = undefined;
	}
	function sample(t: DispatchTicket, at = time) {
		onwatch(line.watch(t, at));
	}
	function select(i: number) {
		if (i === selected && !missing) return;
		onselect(i);
	}
	function route(alternate: boolean) {
		const size = socket.options.length;
		onindex(lane.slot, alternate ? 1 + pin % (size - 1) : 0);
	}
	function icon(l: DispatchLane, col?: number) {
		return (node: HTMLCanvasElement) => {
			if (art) dispatchControl(node, art, l, col);
		};
	}

	let drag = $state.raw<{ x: number; y: number; over?: number }>();
	let grip: { id: number; lane: number; x: number; y: number } | undefined;
	function start(event: PointerEvent, i: number) {
		if (!event.isPrimary || event.button) return;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		// A tap can shorten the history and scroll the floor under the
		// finger. Wait for click before switching, unless a drag begins.
		grip = { id: event.pointerId, lane: i, x: event.clientX, y: event.clientY };
	}
	function move(event: PointerEvent) {
		if (!grip || grip.id !== event.pointerId) return;
		const x = event.clientX, y = event.clientY;
		if (!drag) {
			if (Math.hypot(grip.x - x, grip.y - y) < 5) return;
			select(grip.lane);
		}
		const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-jack]');
		drag = { x, y, over: target ? Number(target.dataset.jack) : undefined };
	}
	function cancel() {
		grip = drag = undefined;
	}
	function release(event: PointerEvent) {
		if (grip?.id !== event.pointerId) return;
		move(event);
		if (drag?.over !== undefined) route(!!drag.over);
		cancel();
	}
</script>

<div class="dispatch">
	<div class="routing">
		<div class="lanes" role="group" aria-label="Orders">
			{#each lanes as l, i}
				<button class="game-key source" aria-label={'Follow ' + l.name} aria-pressed={selected === i}
					title={l.help} onpointerdown={e => start(e, i)} onpointermove={move} onpointerup={release}
					onpointercancel={cancel} onclick={() => select(i)}>
					<canvas width="32" height="40" {@attach icon(l)}></canvas>
					<span>{l.name}<small>{l.demand ?? 'Idle'}</small></span>
				</button>
			{/each}
		</div>
		<div class="route" role="group" aria-label={lane.name + ' route'}>
			{#each [lane.direct, lane.branch] as jack, n}
				{#if n}
					<button class="lever" aria-label={'Switch ' + lane.name + ' to ' + (via ? lane.direct.name : lane.branch.name)}
						onclick={() => route(!via)}>
						<canvas width="48" height="44" {@attach icon(lane, Number(via) + (blocked ? 2 : 0))}></canvas>
					</button>
				{/if}
				<button class="game-key" data-jack={n} class:lit={drag?.over === n} class:failed={!!n && blocked}
					title={socket.help} aria-label={lane.name + ' to ' + jack.name} aria-pressed={via === !!n}
					onclick={() => route(!!n)}>
					{jack.name}
					{#if n && !via && socket.jack !== undefined}
						<small>{layout[socket.pad] ? 'Connect' : 'Fit + wire'}</small>
					{:else if n && via && socket.options.length > 2}
						<small>{socket.options[pin]} ↻</small>
					{:else if !n && via && lane.fallback}<small>On miss</small>{/if}
				</button>
			{/each}
			{#if receiver}
				{@const port = sockets[receiver.slot]}
				{@const value = play.pins[receiver.slot]}
				<button class:failed={blocked} title={port.help} aria-label={receiver.name + ' · ' + port.options[value]}
					onclick={() => onindex(receiver.slot, (value + 1) % port.options.length)}>
					{receiver.name}<small>{port.options[value]} ↻</small>
				</button>
			{/if}
		</div>
		{#if line.log.cuts?.length}
			<div class="pair">
				{#each line.log.cuts as outage}
					{#if reached(outage.start)}
						<button onclick={() => seek(outage.start)}>{outage.site} off · {ms(outage.start)}</button>
					{/if}
				{/each}
			</div>
		{/if}
	</div>
	<div class="journey">
		{#if drag}
			<canvas class="held" width="32" height="40" style:left={drag.x + 'px'} style:top={drag.y + 'px'}
				{@attach icon(lane)}></canvas>
		{/if}
		{#if cut}<p class="failed">{cut.site} offline</p>{/if}
		{#if ticket && cursor.stop}
			{@const t = ticket}
			{@const stop = cursor.stop}
			<div class="follow">
				<button aria-label="Previous sample" disabled={cursor.index <= 0} onclick={() => sample(lane.tickets[cursor.index - 1])}>‹</button>
				<button class="game-key watch" onclick={() => onwatch(line.watch(t))}>
					▶ {t.label}<small>{lane.name} {cursor.index + 1} / {cursor.last + 1} · {ms(t.stops[0].at)}</small>
				</button>
				<button aria-label="Next sample" disabled={cursor.index >= cursor.last} onclick={() => sample(lane.tickets[cursor.index + 1])}>›</button>
				{#if stop.pad !== undefined}
					{@const pad = stop.pad}
					<button aria-label={'Locate ' + play.shift.card.pads[pad].name} onclick={() => locate(pad)}>Locate ↑</button>
				{/if}
			</div>
			<button class="stop" class:failed={stop.failed} onclick={() => sample(t, stop.at)}>
				{ms(stop.at)} · {stop.text}
			</button>
			{#if build}
				{@const ready = build.saved}
				{@const reply = build.receipt}
				<div class="pair">
					<button aria-disabled={!reached(reply)} onclick={() => reached(reply) && sample(t, reply)}>
						Crew receipt<small>{reached(reply) ? ms(reply! - build.sent) : reached(build.failed) || reached(build.closed) ? 'No reply' : 'Waiting'}</small>
					</button>
					<button aria-disabled={!reached(ready)} onclick={() => reached(ready) && sample(t, ready)}>
						S3 saved<small>{reached(ready) ? ms(ready! - build.sent) : reached(build.failed) ? 'Failed' : reached(build.closed) ? 'Unfinished' : 'Pending'}</small>
					</button>
				</div>
				{#if before?.build && reached(ready)}
					<p>Last run · {before.build.saved !== undefined ? 'S3 in ' + ms(before.build.saved - before.build.sent)
						: before.build.failed !== undefined ? 'Failed' : 'Unfinished'}</p>
				{/if}
			{:else}
				{#if comparison && reached(comparison.now.at)}
					<p>App wait {ms(comparison.was.wait)} → {ms(comparison.now.wait)} · Reply {ms(comparison.was.elapsed)} → {ms(comparison.now.elapsed)}</p>
				{/if}
				{#if held}<button class="cause" onclick={inspectHolder}>Behind {held.label} · Watch build ↗</button>{/if}
			{/if}
			{#if back && back !== t}<button class="cause" onclick={restore}>Back to {back.label}</button>{/if}
			<details>
				<summary>Stops · {cursor.count}</summary>
				{#each t.stops as s, k}
					{#if k < cursor.count}
						<button class="stop" class:failed={s.failed} onclick={() => sample(t, s.at)}>{ms(s.at)} · {s.text}</button>
					{/if}
				{/each}
			</details>
		{:else if missing}
			<p>{missing.label} wasn’t sampled in this run. Choose a request above.</p>
		{:else if tracked && line.lane(tracked) === selected}
			<button class="cause" onclick={() => tracked && onwatch(line.watch(tracked))}>▶ {tracked.label} · Sends at {ms(tracked.stops[0].at)}</button>
		{:else}
			<p>{lane.help}</p>
		{/if}
		{#if meter && (meter.logged || meter.counter)}
			<p>{meter.logged} logged · {meter.connected && meter.counter ? meter.counted + ' counted' : meter.counter ? 'No input' : 'No counter'}</p>
			{#if meter.oldestPendingMs !== undefined}
				<p>{meter.pending} pending{closed ? ' at close' : ''} · oldest {ms(meter.oldestPendingMs)}</p>
			{/if}
			{#if closed && delay}<p>{outcome(delay)}</p>{/if}
		{/if}
		{#if firstStamp !== undefined}
			{@const arrival = firstStamp}
			{@const batch = firstBatch}
			<div class="pair">
				<button onclick={() => follow(socket.pad, arrival, stampTicket)}>First stamp ↗</button>
				{#if batch}<button onclick={() => follow(socket.pad, batch.sent, batchTicket)}>First batch ↗</button>{/if}
			</div>
		{/if}
	</div>
</div>

<style>
	.dispatch { display: grid; gap: 4px; padding: 4px; font: var(--game-label); font-size: 12px; }
	button, summary { font: inherit; cursor: pointer; }
	button { padding: 1px 3px; min-width: 0; min-height: 44px; }
	button:enabled:hover, button:focus-visible, button.lit { border-color: var(--lunar-mint); }
	.lanes, .route, .follow, .pair { display: flex; gap: 3px; }
	.lanes button, .route button, .pair button, .follow .watch { flex: 1; }
	.follow button { min-width: 44px; }
	.route .lever { flex: 0 0 max(44px, calc(48 * var(--unit))); padding: 0; }
	.source { touch-action: none; display: flex; align-items: center; justify-content: center; }
	.source canvas, .held { width: calc(32 * var(--unit)); height: calc(40 * var(--unit)); }
	.held { position: fixed; transform: translate(-50%, -50%); z-index: 8; }
	canvas { image-rendering: pixelated; pointer-events: none; }
	.lever canvas { width: calc(48 * var(--unit)); height: calc(44 * var(--unit)); }
	button[aria-disabled=true] { background: transparent; border: 1px solid var(--lunar-edge); cursor: default; }
	.routing, .journey { display: grid; gap: 4px; min-width: 0; align-content: start; }
	@media (min-width: 830px) {
		.dispatch { grid-template-columns: 1.15fr 1fr; }
	}
	button.failed, .failed { color: var(--lunar-coral); }
	small { display: block; font-size: 11px; }
	.stop { width: 100%; }
	.journey:empty { display: none; }
	p { margin: 0; line-height: 1.45; text-align: center; }
	summary { padding: 8px; }
	@media (max-width: 520px) {
		.source { flex-direction: column; }
		.dispatch { font-size: 11px; }
		.follow button { padding-inline: 1px; }
	}
</style>
