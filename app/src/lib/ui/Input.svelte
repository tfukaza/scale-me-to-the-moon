<script lang="ts">
	interface Props {
		id?: string;
		label?: string;
		type?: 'text' | 'number';
		value?: string | number;
		placeholder?: string;
		disabled?: boolean;
		oninput?: (e: Event) => void;
	}

	let { id, label, type = 'text', value = $bindable(''), placeholder, disabled = false, oninput }: Props = $props();
</script>

<div class="input-group">
	{#if label}
		<label for={id}>{label}</label>
	{/if}
	<input {id} {type} bind:value {placeholder} {disabled} {oninput} />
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

	input {
		font-family: var(--font-body);
		font-size: 13px;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		padding: var(--space-sm) var(--space-md);
		color: var(--text-primary);
		outline: none;
		transition: border-color 150ms ease;
		width: 200px;
	}

	input:focus { border-color: var(--primary); }

	input:disabled {
		color: var(--text-dim);
		background: var(--surface);
		cursor: not-allowed;
	}

	input::placeholder { color: var(--text-dim); }
</style>
