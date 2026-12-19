<script lang="ts">
	import { kitLabel, type AssemblyWindow, type Interruption } from './assembly-trace';
	import type { Playback } from './playback';
	import type { Receipt } from './types';

	let { play, time, onwatch, onservice, focus, previous, recovery }: {
		play: Playback;
		time: number;
		onwatch: (window: AssemblyWindow) => void;
		onservice?: () => void;
		focus?: AssemblyWindow;
		previous?: Receipt;
		recovery?: boolean;
	} = $props();
	const line = $derived(play.assembly!);
	const kit = $derived.by(() => { void time; void focus; return line.current; });
	const multiple = $derived(line.kits.length > 1);
	const item = $derived(line.item);
	// A refusal or a bill can be the selected evidence while all packages
	// succeeded. Don't present a different, successful receipt as the cause.
	const breakdown = $derived(time >= play.receipt.duration && !focus && !play.passed && !line.inspecting
		? play.receipt.review?.note : undefined);
	const finished = $derived(time >= kit.outcome.at && kit.outcome.stage !== 'Held');
	const missed = $derived(finished ? !kit.outcome.slip?.complete || !!kit.outcome.slip.late : time >= kit.due);
	const pickup = $derived(kit.attempts.find(a => a.work.op === 'work' && a.start <= play.receipt.duration));
	// Keep the forward seek available without printing a future time
	// or disclosing a missing pickup before the shift has closed.
	const pickedUp = $derived(pickup && pickup.start <= time ? pickup.start : undefined);
	const prior = $derived(line.previous(kit, previous));
	const timing = $derived(line.timing(kit, time, prior));
	let reviewing = $state.raw<Interruption>();
	const loss = $derived.by(() => {
		void focus;
		void kit;
		return recovery ? line.interruption(time, reviewing) : undefined;
	});
	function review(at: number) {
		if (!loss) return;
		reviewing = loss;
		onwatch(line.inspect(loss.order, at));
	}
	const handoff = $derived(kit !== loss?.order && line.handoff(kit, time, focus));
	function select(step: number) {
		onwatch(line.inspect(line.neighbor(kit, step), time));
	}
</script>

<div class="trip" data-assembly-trip role="group" aria-label={'Follow ' + item}>
	{#if breakdown}
		<div class="status">{breakdown}</div>
		<button onclick={() => onwatch(line.inspect(kit, time))}>Browse packages</button>
	{:else}
		<div class="run">
			{#if multiple}<button aria-label={'Previous ' + item} onclick={() => select(-1)}>‹</button>{/if}
			<button class="watch" aria-label={'Watch ' + kitLabel(kit)} onclick={() => onwatch(line.watch(kit))}>
				▶ {kitLabel(kit)}
			</button>
			{#if multiple}<button aria-label={'Next ' + item} onclick={() => select(1)}>›</button>{/if}
		</div>
		<div class="status">
			<div class:missed>{line.detail(kit, time)}</div>
			{#if handoff && handoff.status}{handoff.status}
			{:else if timing}<div class="timing">{timing}</div>{/if}
		</div>
		{#if kit !== loss?.order}
			<div class="steps">
				<button onclick={() => onwatch(line.inspect(kit, kit.queued.at))}>
					Queue <span>{kit.queued.at / 1000} s</span>
				</button>
				{#if handoff}
					<button aria-label={handoff.name} title={handoff.name} onclick={() => handoff && onwatch(handoff.window)}>
						{handoff.label}
					</button>
				{/if}
				<button disabled={!pickup && time >= play.receipt.duration}
					onclick={() => onwatch(line.inspect(kit, pickup?.start ?? play.receipt.duration))}>
					Pickup <span>{pickedUp !== undefined ? pickedUp + ' ms' : time < play.receipt.duration ? 'Find ↗' : '—'}</span>
				</button>
				<button class:missed onclick={() => onwatch(line.inspect(kit, kit.due))}>
					Due <span>{kit.due / 1000} s</span>
				</button>
				{#if onservice}
					<button title={'Keep this ' + item + ' in view on the service floor'} onclick={onservice}>Floor ↗</button>
				{/if}
			</div>
		{/if}
	{/if}
	{#if loss}
		{@const retry = loss.retry}
		{@const boot = loss.boot}
		{@const pod = loss.pod}
		<div class="recovery" role="group" aria-label={'Recovery of ' + kitLabel(loss.order)}>
			<div>
				{#if kit !== loss.order}Other order · {/if}{kitLabel(loss.order)} · {#if time === loss.before}Before interruption
				{:else if time === loss.at}Lost {loss.discarded} ms · {loss.short} ms left
				{:else if time === boot}Host booting · no Pods
				{:else if time === pod}Host ready · Pod starting
				{:else if time === retry}Retry at 0% · {loss.retryWork} ms left
				{:else if loss.order.outcome.stage === 'Result' && time >= loss.order.outcome.at && loss.order.outcome.slip?.complete}
					{#if line?.current === loss.order}Retry took {loss.retryWork} ms
					{:else}Retried · shipped {loss.order.outcome.at} ms{/if}
				{:else if retry !== undefined && time > retry}Retry underway
				{:else}Interrupted with {loss.short} ms left{/if}
			</div>
			<div class="steps recovery-steps">
				<button aria-pressed={time === loss.before} onclick={() => review(loss.before)}>Before</button>
				<button aria-pressed={time === loss.at} onclick={() => review(loss.at)}>Requeue</button>
				{#if boot !== undefined && (time >= boot || reviewing === loss)}
					<button aria-pressed={time === boot} onclick={() => review(boot)}>Boot</button>
				{/if}
				{#if pod !== undefined && (time >= pod || reviewing === loss)}
					<button aria-pressed={time === pod} onclick={() => review(pod)}>Pod</button>
				{/if}
				{#if retry !== undefined && (time >= retry || reviewing === loss)}
					<button aria-pressed={time === retry} onclick={() => review(retry)}>Retry</button>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.trip { display: grid; gap: 4px; border-top: 1px solid var(--lunar-edge); padding-top: 6px; }
	.run, .steps { display: flex; gap: 4px; }
	button { background: var(--lunar-panel); font: var(--game-label); font-size: 12px;
		color: var(--lunar-light); border: 1px solid var(--lunar-edge); cursor: pointer;
		min-height: 44px; min-width: 44px; padding: 3px; }
	button:hover, button:focus-visible { border-color: var(--lunar-sand); }
	button:disabled { cursor: default; color: var(--lunar-muted); }
	.watch { flex: 1; color: var(--lunar-mint); }
	.status { font-size: 12px; line-height: 19px; color: var(--lunar-sand); text-align: center; }
	.timing { font-size: 11px; }
	.recovery { text-align: center; color: var(--lunar-sand); font-size: 12px; }
	.recovery-steps { flex-wrap: wrap; margin-top: 4px; }
	.recovery-steps button[aria-pressed=true] { border-color: var(--lunar-mint); }
	.steps button { flex: 1; font-size: 11px; }
	.steps span { display: block; white-space: nowrap; color: var(--lunar-sand); }
	.missed, .missed span { color: var(--lunar-coral); }
</style>
