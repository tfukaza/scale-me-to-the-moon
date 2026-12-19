<script lang="ts">
	import { streamReading, type StreamTicket } from './stream-trace';
	import type { Pad } from './types';

	let { ticket, ahead, time, closeAt, pads, seek, close }: {
		ticket: StreamTicket;
		ahead?: StreamTicket;
		time: number;
		closeAt: number;
		pads: readonly Pad[];
		seek: (at: number) => void;
		close: () => void;
	} = $props();

	const stopped = $derived(!ticket.stream && ticket.queue && time >= ticket.queue.at);
	const queue = $derived(ticket.queue);
	const service = $derived(ticket.service);
	const reading = $derived(ahead ? 'Behind ' + ahead.label : streamReading(ticket, time, pads));
</script>

<div class="stream">
	<div class="readout" class:blocked={stopped || (time === closeAt && !ticket.delivery)}>
		{ticket.label} · {reading}
	</div>
	<div class="steps">
		<button disabled={!queue} aria-pressed={time === queue?.at} onclick={() => seek(queue!.at)}
			title="Follow the request to its queue or refusal">{queue?.op === 'drop' ? 'Gate' : 'Queue'}</button>
		<button disabled={!service} aria-pressed={time === service?.at} onclick={() => seek(service!.at)}
			title="When a GPU starts this request">GPU</button>
		<button disabled={!ticket.first} aria-pressed={time === ticket.first?.at} onclick={() => seek(ticket.first!.at)}
			title="First token received by the crew">First</button>
		{#if !ticket.delivery}
			<button aria-pressed={time === closeAt} onclick={() => seek(closeAt)}
				title="See how much reached the crew by closing time">Close</button>
		{:else}
			<button aria-pressed={time === ticket.delivery.at} onclick={() => seek(ticket.delivery!.at)}
				title="Last token received by the crew">Last</button>
		{/if}
		<button aria-label="Stop following reply" onclick={close}>×</button>
	</div>
</div>

<style>
	.stream { width: 100%; display: grid; gap: 4px; }
	.readout { font: var(--game-label); color: var(--lunar-light); }
	.blocked { color: var(--lunar-coral); }
	.steps { display: flex; gap: 3px; }
	button {
		flex: 1 1 auto;
		padding: 3px;
		min-height: 35px;
		color: var(--lunar-light);
		font: var(--game-label);
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-rim);
		cursor: pointer;
	}
	button:disabled { opacity: 0.45; cursor: default; }
	button:enabled:is(:hover, :focus-visible) { border-color: var(--lunar-mint); }
	button[aria-pressed=true] { border-color: var(--lunar-mint); background: #224440; }
	button:last-child { flex: 0 0 35px; }
</style>
