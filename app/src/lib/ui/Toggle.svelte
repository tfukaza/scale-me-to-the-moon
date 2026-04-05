<script lang="ts">
	interface Props {
		label: string;
		checked?: boolean;
		onchange?: (checked: boolean) => void;
	}

	let { label, checked = $bindable(false), onchange }: Props = $props();
</script>

<label class="toggle">
	<input type="checkbox" bind:checked onchange={() => onchange?.(checked)} />
	<span class="toggle-track"></span>
	<span>{label}</span>
</label>

<style>
	.toggle {
		display: flex;
		align-items: center;
		gap: 10px;
		cursor: pointer;
		font-size: 13px;
		color: var(--text-secondary);
	}

	.toggle input { display: none; }

	.toggle-track {
		width: 36px;
		height: 20px;
		background: var(--border);
		border-radius: 10px;
		position: relative;
		transition: background 150ms ease;
		flex-shrink: 0;
	}

	.toggle-track::after {
		content: '';
		position: absolute;
		top: 3px;
		left: 3px;
		width: 14px;
		height: 14px;
		background: #ffffff;
		border-radius: 50%;
		transition: all 150ms ease;
		/* flat — no shadow */
	}

	.toggle input:checked + .toggle-track { background: var(--primary); }

	.toggle input:checked + .toggle-track::after {
		left: 19px;
		background: #ffffff;
	}
</style>
