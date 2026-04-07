<script lang="ts">
	import '$lib/ui/theme.css';

	interface Props {
		ip: string;
		speed: number;
		connectedTo: string;
		sendDepth: number;
		recvDepth: number;
	}

	let { ip, speed, connectedTo, sendDepth, recvDepth }: Props = $props();
</script>

<div class="adapter-card">
	<div class="adapter-header">
		<span class="adapter-ip">{ip}</span>
		<span class="adapter-peer">&larr; {connectedTo}</span>
	</div>
	<div class="adapter-metrics">
		<span class="metric">Speed: {speed} B/s</span>
		<span class="metric-sep">&middot;</span>
		<span class="metric">Send: {sendDepth}</span>
		<span class="metric-sep">&middot;</span>
		<span class="metric">Recv: {recvDepth}</span>
	</div>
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
</style>
