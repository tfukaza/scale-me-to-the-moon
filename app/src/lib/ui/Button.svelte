<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		variant?: 'primary' | 'secondary' | 'danger';
		disabled?: boolean;
		onclick?: () => void;
		children: Snippet;
	}

	let { variant = 'secondary', disabled = false, onclick, children }: Props = $props();
</script>

<button class="btn btn-{variant}" {disabled} {onclick}>
	{@render children()}
</button>

<style>
	.btn {
		font-family: var(--font-mono);
		font-size: 13px;
		font-weight: 500;
		border: 1px solid transparent;
		border-radius: var(--radius-md);
		padding: var(--space-sm) var(--space-lg);
		cursor: pointer;
		transition: all 150ms ease;
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.btn:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	.btn-primary {
		background: var(--primary);
		color: #ffffff;
		border-color: var(--primary);
	}
	.btn-primary:hover:not(:disabled) { background: var(--primary-hover); }

	.btn-secondary {
		background: transparent;
		color: var(--text-secondary);
		border-color: var(--border);
	}
	.btn-secondary:hover:not(:disabled) { background: var(--surface); color: var(--text-primary); }

	.btn-danger {
		background: var(--red);
		color: #ffffff;
		border-color: var(--red);
	}
	.btn-danger:hover:not(:disabled) { background: #b91c1c; }
</style>
