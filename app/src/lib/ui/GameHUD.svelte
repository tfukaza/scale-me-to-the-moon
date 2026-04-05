<script lang="ts">
	interface Props {
		served: number;
		active: number;
		avgLatency: number;
		timedOut?: number;
		dropped?: number;
	}

	let { served, active, avgLatency, timedOut = 0, dropped = 0 }: Props = $props();
</script>

<div class="hud">
	<div class="hud-item">
		<span class="hud-label">SERVED</span>
		<span class="hud-value">{served}</span>
	</div>
	<div class="hud-divider"></div>
	<div class="hud-item">
		<span class="hud-label">ACTIVE</span>
		<span class="hud-value">{active}</span>
	</div>
	<div class="hud-divider"></div>
	<div class="hud-item">
		<span class="hud-label">AVG LATENCY</span>
		<span class="hud-value">{avgLatency}ms</span>
	</div>
	<div class="hud-divider"></div>
	<div class="hud-item">
		<span class="hud-label">TIMED OUT</span>
		<span class="hud-value" class:bad={timedOut > 0}>{timedOut}</span>
	</div>
	<div class="hud-divider"></div>
	<div class="hud-item">
		<span class="hud-label">DROPPED</span>
		<span class="hud-value" class:bad={dropped > 0}>{dropped}</span>
	</div>
</div>

<style>
	.hud {
		position: fixed;
		bottom: 0;
		left: 0;
		right: 0;
		height: 44px;
		background: var(--surface);
		border-top: 1px solid var(--border);
		display: flex;
		align-items: center;
		gap: 24px;
		padding: 0 24px;
		z-index: 10;
	}

	.hud-item {
		display: flex;
		align-items: baseline;
		gap: 8px;
	}

	.hud-label {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--text-dim);
	}

	.hud-value {
		font-family: var(--font-mono);
		font-size: 13px;
		color: var(--text-primary);
	}

	.hud-value.bad {
		color: var(--red);
	}

	.hud-divider {
		width: 1px;
		height: 20px;
		background: var(--border);
	}
</style>
