<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Bell, AlertTriangle, XCircle } from 'lucide-svelte';

	interface Props {
		variant: 'info' | 'warning' | 'error';
		time?: string;
		children: Snippet;
	}

	let { variant, time, children }: Props = $props();

	const iconMap = { info: Bell, warning: AlertTriangle, error: XCircle };
</script>

<div class="alert alert-{variant}">
	<svelte:component this={iconMap[variant]} size={14} />
	<span class="alert-message">{@render children()}</span>
	{#if time}
		<span class="alert-time">{time}</span>
	{/if}
</div>

<style>
	.alert {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 14px;
		border-radius: var(--radius-md);
		font-size: 12px;
		border: 1px solid;
	}

	.alert-info {
		background: var(--blue-bg);
		border-color: #54aeff66;
		color: var(--blue);
	}

	.alert-warning {
		background: var(--orange-bg);
		border-color: #e16f2444;
		color: var(--orange);
	}

	.alert-error {
		background: var(--red-bg);
		border-color: #ff818266;
		color: var(--red);
	}

	.alert :global(svg) { flex-shrink: 0; }

	.alert-message { flex: 1; }

	.alert-time {
		font-size: 11px;
		opacity: 0.6;
		white-space: nowrap;
	}
</style>
