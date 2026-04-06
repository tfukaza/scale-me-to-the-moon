<script lang="ts">
	import type { GuideTable } from './types';

	let { table }: { table: GuideTable } = $props();
</script>

<table>
	<thead>
		<tr>
			{#each table.headers as header}
				<th>{header}</th>
			{/each}
		</tr>
	</thead>
	<tbody>
		{#each table.rows as row}
			<tr>
				{#each row as cell}
					<td>{cell}</td>
				{/each}
			</tr>
		{/each}
	</tbody>
</table>

<style>
	table {
		width: 100%;
		border-collapse: collapse;
		margin: 0 0 12px;
		font-size: 15px;
	}

	th {
		font-family: var(--font-mono);
		font-size: 13px;
		font-weight: 400;
		color: var(--text-dim);
		text-align: left;
		padding: 8px 12px;
		border-bottom: 2px solid var(--border);
	}

	td {
		padding: 8px 12px;
		border-bottom: 1px solid var(--border);
		color: var(--text-primary);
	}
</style>
