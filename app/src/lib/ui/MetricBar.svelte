<script lang="ts">
	interface Metric {
		value: string;
		label: string;
		color?: 'green' | 'yellow' | 'red';
	}

	interface Props {
		/** Array of metric groups, separated by dividers */
		groups: Metric[][];
	}

	let { groups }: Props = $props();
</script>

<div class="metric-bar">
	{#each groups as group, gi}
		{#if gi > 0}
			<div class="divider"></div>
		{/if}
		{#each group as metric}
			<div class="metric-item">
				<span class="metric-value" class:green={metric.color === 'green'} class:yellow={metric.color === 'yellow'} class:red={metric.color === 'red'}>
					{metric.value}
				</span>
				<span class="metric-label">{metric.label}</span>
			</div>
		{/each}
	{/each}
</div>

<style>
	.metric-bar {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: var(--space-md) 20px;
		display: flex;
		align-items: center;
		gap: 20px;
	}

	.metric-item {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.metric-value {
		font-size: 15px;
		font-weight: 600;
		color: var(--text-primary);
	}

	.metric-value.green { color: var(--green); }
	.metric-value.yellow { color: var(--orange); }
	.metric-value.red { color: var(--red); }

	.metric-label {
		font-size: 10px;
		color: var(--text-dim);
		text-transform: uppercase;
		letter-spacing: 0.3px;
	}

	.divider {
		width: 1px;
		height: 32px;
		background: var(--border);
	}
</style>
