<script lang="ts">
	import '$lib/ui/theme.css';

	interface Props {
		ip: string;
		speed: number;
		bufferMax: number;
		connectedTo: string;
		sendDepth: number;
		recvDepth: number;
		/**
		 * If provided, render a slider that lets the user tune the adapter's
		 * bytes/sec live. Omit to keep the card read-only.
		 */
		onSpeedChange?: (speed: number) => void;
		/**
		 * If provided, render a second slider for the per-adapter packet
		 * buffer cap. Omit to keep the card read-only on this dimension.
		 */
		onBufferChange?: (bufferMax: number) => void;
	}

	let {
		ip, speed, bufferMax, connectedTo, sendDepth, recvDepth,
		onSpeedChange, onBufferChange,
	}: Props = $props();

	const MIN_SPEED = 1;
	const MAX_SPEED = 9999;
	const MIN_BUFFER = 1;
	const MAX_BUFFER = 4096;

	// Local mirrors so the sliders stay responsive without waiting for the
	// parent to round-trip the new value through props.
	let localSpeed = $state(speed);
	let localBuffer = $state(bufferMax);
	// Resync if the prop changes externally (scenario switch, programmatic edit).
	$effect(() => { localSpeed = speed; });
	$effect(() => { localBuffer = bufferMax; });

	function handleSpeedInput(e: Event) {
		const next = parseInt((e.target as HTMLInputElement).value, 10);
		if (Number.isNaN(next) || next === localSpeed) return;
		localSpeed = next;
		onSpeedChange?.(next);
	}

	function handleBufferInput(e: Event) {
		const next = parseInt((e.target as HTMLInputElement).value, 10);
		if (Number.isNaN(next) || next === localBuffer) return;
		localBuffer = next;
		onBufferChange?.(next);
	}
</script>

<div class="adapter-card">
	<div class="adapter-header">
		<span class="adapter-ip">{ip}</span>
		<span class="adapter-peer">&larr; {connectedTo}</span>
	</div>
	<div class="adapter-metrics">
		<span class="metric">Speed: {onSpeedChange ? localSpeed : speed} B/s</span>
		<span class="metric-sep">&middot;</span>
		<span class="metric">Buf: {onBufferChange ? localBuffer : bufferMax}</span>
		<span class="metric-sep">&middot;</span>
		<span class="metric">Send: {sendDepth}</span>
		<span class="metric-sep">&middot;</span>
		<span class="metric">Recv: {recvDepth}</span>
	</div>
	{#if onSpeedChange}
		<input
			class="adapter-slider"
			type="range"
			min={MIN_SPEED}
			max={MAX_SPEED}
			step="1"
			value={localSpeed}
			oninput={handleSpeedInput}
			aria-label="Adapter speed (bytes/sec)"
		/>
	{/if}
	{#if onBufferChange}
		<input
			class="adapter-slider"
			type="range"
			min={MIN_BUFFER}
			max={MAX_BUFFER}
			step="1"
			value={localBuffer}
			oninput={handleBufferInput}
			aria-label="Adapter buffer (packets)"
		/>
	{/if}
</div>

<style>
	.adapter-card {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		padding: var(--space-sm) var(--space-md);
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.adapter-header {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
	}

	.adapter-ip {
		font-family: var(--font-mono);
		font-size: 12px;
		color: var(--text-primary);
		font-weight: 700;
	}

	.adapter-peer {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
	}

	.adapter-metrics {
		display: flex;
		align-items: center;
		gap: var(--space-xs);
		flex-wrap: wrap;
	}

	.metric {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-secondary);
	}

	.metric-sep {
		font-size: 11px;
		color: var(--text-dim);
	}

	.adapter-slider {
		appearance: none;
		-webkit-appearance: none;
		width: 100%;
		height: 4px;
		background: var(--border);
		border-radius: 2px;
		margin-top: var(--space-xs);
		cursor: pointer;
	}

	.adapter-slider::-webkit-slider-thumb {
		appearance: none;
		-webkit-appearance: none;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--text-primary);
		border: none;
		cursor: pointer;
	}

	.adapter-slider::-moz-range-thumb {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--text-primary);
		border: none;
		cursor: pointer;
	}
</style>
