<script lang="ts">
	import type { Snippet } from 'svelte';

	let { label, help, options, index, icon, inline = false, onselect, onfocus, onblur }: {
		label: string;
		help?: string;
		options: readonly string[];
		index: number;
		icon?: Snippet;
		inline?: boolean;
		onselect: (index: number) => void;
		onfocus?: () => void;
		onblur?: () => void;
	} = $props();
</script>

<label title={help} class:inline>
	{@render icon?.()}
	<span>{label}</span>
	<select class="game-field" value={index} {onfocus} {onblur}
		onchange={e => onselect(e.currentTarget.selectedIndex)}>
		{#each options as option, i}<option value={i}>{option}</option>{/each}
	</select>
</label>

<style>
	label {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		column-gap: var(--ui-gap);
		font: 12px/1.3 var(--lunar-pixel);
	}
	span, select { grid-column: 2; }
	select { min-height: 26px; }
	.inline {
		display: flex;
		gap: var(--ui-gap);
	}
	.inline select { flex: 1; }
	@media (min-width: 960px) and (pointer: fine) {
		.inline select { padding-block: 1px; }
	}
</style>
