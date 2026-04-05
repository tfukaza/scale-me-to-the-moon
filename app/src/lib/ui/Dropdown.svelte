<script lang="ts">
	import { ChevronDown } from 'lucide-svelte';

	interface Props {
		id?: string;
		label?: string;
		options: string[];
		value?: string;
		onchange?: (value: string) => void;
	}

	let { id, label, options, value = $bindable(options[0]), onchange }: Props = $props();
	let open = $state(false);

	function select(option: string) {
		value = option;
		open = false;
		onchange?.(option);
	}
</script>

<div class="input-group">
	{#if label}
		<label for={id}>{label}</label>
	{/if}
	<div class="dropdown-wrapper">
		<button {id} class="dropdown-trigger" onclick={() => open = !open}>
			<span>{value}</span>
			<ChevronDown size={14} />
		</button>
		{#if open}
			<div class="dropdown-panel">
				{#each options as option}
					<button
						class="dropdown-item"
						class:selected={option === value}
						onclick={() => select(option)}
					>
						{option}
					</button>
				{/each}
			</div>
		{/if}
	</div>
</div>

<style>
	.input-group {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
	}

	label {
		font-size: 11px;
		font-weight: 500;
		color: var(--text-secondary);
	}

	.dropdown-wrapper { position: relative; }

	.dropdown-trigger {
		font-family: var(--font-body);
		font-size: 13px;
		width: 100%;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		padding: var(--space-sm) var(--space-md);
		color: var(--text-primary);
		cursor: pointer;
		display: flex;
		justify-content: space-between;
		align-items: center;
		transition: border-color 150ms ease;
	}

	.dropdown-trigger:hover { border-color: var(--primary); }

	.dropdown-panel {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		overflow: hidden;
		z-index: 10;
		/* flat — no shadow */
	}

	.dropdown-item {
		font-family: var(--font-body);
		font-size: 13px;
		width: 100%;
		background: none;
		border: none;
		padding: var(--space-sm) var(--space-md);
		color: var(--text-secondary);
		cursor: pointer;
		text-align: left;
		transition: all 150ms ease;
	}

	.dropdown-item:hover { background: var(--surface); color: var(--text-primary); }
	.dropdown-item.selected { color: var(--primary); font-weight: 500; }
</style>
