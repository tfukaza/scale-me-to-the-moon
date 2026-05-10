<script lang="ts">
	import { Pause, Play, FastForward, ChevronsRight } from 'lucide-svelte';

	interface Props {
		timeScale: number;
		onchange: (scale: number) => void;
	}

	let { timeScale, onchange }: Props = $props();

	const speeds = [
		{ scale: 0, icon: Pause, label: 'Pause' },
		{ scale: 0.25, icon: Play, label: '0.25×' },
		{ scale: 1, icon: FastForward, label: '1×' },
		{ scale: 4, icon: ChevronsRight, label: '4×' },
	];
</script>

<div class="time-controls">
	{#each speeds as speed}
		<button
			class="time-btn"
			class:active={timeScale === speed.scale}
			onclick={() => onchange(speed.scale)}
			title={speed.label}
		>
			<speed.icon size={14} />
		</button>
	{/each}
</div>

<style>
	.time-controls {
		display: flex;
		gap: 2px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		padding: 4px;
	}

	.time-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 28px;
		background: none;
		border: none;
		border-radius: var(--radius-md);
		cursor: pointer;
		color: var(--text-dim);
		transition: all 150ms ease;
	}

	.time-btn:hover {
		color: var(--text-primary);
		background: var(--bg);
	}

	.time-btn.active {
		color: var(--text-primary);
		background: var(--bg);
		border: 1px solid var(--border);
	}
</style>
