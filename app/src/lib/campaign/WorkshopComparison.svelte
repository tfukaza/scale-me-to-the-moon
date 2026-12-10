<script lang="ts">
	let { columns, rows }: {
		columns: readonly string[];
		rows: readonly { label: string; values: readonly (string | number)[] }[];
	} = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users can scroll the comparison on narrow screens.) -->
<div class="comparison" tabindex="0" role="region" aria-label="Workshop comparison">
	<table>
		<thead><tr><th scope="col">Outcome</th>{#each columns as column}<th scope="col">{column}</th>{/each}</tr></thead>
		<tbody>
			{#each rows as row (row.label)}
				<tr><th scope="row">{row.label}</th>{#each row.values as value}<td>{value}</td>{/each}</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.comparison { overflow-x: auto; }
	table { border-collapse: collapse; width: 100%; font-size: 12px; }
	th, td { border-bottom: 1px solid var(--lunar-edge); padding: 7px 5px; text-align: left; }
	td { font-family: var(--mono); }
</style>
