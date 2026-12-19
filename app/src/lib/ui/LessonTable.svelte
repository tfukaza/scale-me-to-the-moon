<script lang="ts">
	let { caption, label, headers, rows, highlightRows }: {
		caption?: string;
		label?: string;
		headers: string[];
		rows: string[][];
		highlightRows?: number[];
	} = $props();
</script>

<table aria-label={label}>
	{#if caption}<caption>{caption}</caption>{/if}
	<thead>
		<tr>{#each headers as header}<th scope="col">{header}</th>{/each}</tr>
	</thead>
	<tbody>
		{#each rows as row, i}
			<tr class:highlight={highlightRows?.includes(i)}>{#each row as value}<td>{value}</td>{/each}</tr>
		{/each}
	</tbody>
</table>

<style>
	table {
		width: 100%;
		border-collapse: collapse;
		background: var(--lunar-inset);
		color: var(--lunar-text);
		overflow-wrap: anywhere;
		line-height: 1.4;
	}
	caption {
		text-align: left;
		color: var(--lunar-sand);
		font: var(--game-label);
		padding-bottom: 6px;
	}
	th, td { text-align: left; vertical-align: top; padding: 7px 10px; }
	.highlight { color: var(--lunar-amber); }
	th { background: var(--lunar-raised); font-weight: normal; }
	tr + tr, tbody { border-top: 1px solid var(--lunar-edge); }
	th + th, td + td { border-left: 1px solid var(--lunar-edge); }
	@media (max-width: 520px) {
		table { font-size: 0.875em; }
		th, td { padding: var(--lesson-cell-padding, 6px) 4px; }
	}
</style>
