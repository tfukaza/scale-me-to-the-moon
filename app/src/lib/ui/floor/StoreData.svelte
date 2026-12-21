<script lang="ts">
	import { dataPageSize, type DataEntry, type GraphView } from '$lib/game/service/store-reading';
	import type { TableDef } from '$lib/game/resources/statement';
	import { schemaFields, type StoreConfig, type StoreModel } from '$lib/game/resources/store-model';
	import Window from '$lib/ui/kit/Window.svelte';

	let { title, config, model, now, read, onclose }: {
		title: string;
		config?: StoreConfig;
		model?: StoreModel;
		now: number;
		read: (page: number, searchable: boolean, graphView: GraphView) => { rows: DataEntry[]; total: number; table?: TableDef };
		onclose: () => void;
	} = $props();
	let page = $state(0);
	let searchable = $state(false);
	let graphView = $state<GraphView>('all');
	const asyncIndex = $derived(model === 'elasticsearch' || (model === 'dynamodb' && !!config?.secondary));
	const result = $derived.by(() => {
		void now;
		const requested = read(page, searchable, graphView);
		const last = Math.max(0, Math.ceil(requested.total / dataPageSize) - 1);
		return { ...(last < page ? read(last, searchable, graphView) : requested), page: Math.min(page, last), last };
	});
	const sameKey = $derived(result.table && result.rows.every(row => String(row.values?.[result.table!.key]) === row.key) ? result.table.key : undefined);
	const fields = $derived([...new Set([
		...(result.table ? schemaFields(result.table, config) : []),
		...result.rows.flatMap(row => Object.keys(row.values ?? {})),
	])].filter(field => field !== sameKey));
</script>

<Window title={title} key="live-store-data" open size="wide" {onclose}>
	{#if model === 'neo4j'}
		<label>Records
			<select bind:value={graphView} onchange={() => (page = 0)}>
				<option value="all">All</option><option value="nodes">Nodes</option><option value="relationships">Relationships</option>
			</select>
		</label>
	{/if}
	{#if asyncIndex}
		<label><input type="checkbox" bind:checked={searchable} onchange={() => (page = 0)} /> Index view</label>
	{/if}
	{#if result.rows.length}
		<div class="scroll">
			<table>
				<thead><tr>{#if model === 'cassandra'}<th scope="col">Partition</th>{/if}<th scope="col">{sameKey ?? 'Key'}</th><th scope="col">Version</th>
					{#if asyncIndex && !searchable}<th scope="col">Indexed</th>{/if}
					{#if result.rows.some(row => row.expiresIn !== undefined)}<th scope="col">TTL</th>{/if}
					{#each fields as field (field)}<th scope="col">{field}</th>{/each}
				</tr></thead>
				<tbody>
					{#each result.rows as row (row.address ?? row.key)}
						<tr>{#if model === 'cassandra'}<td>{row.partition}</td>{/if}<th scope="row">{row.key}</th><td>{row.version}</td>
							{#if asyncIndex && !searchable}<td>{row.visibleVersion ?? 'Pending'}</td>{/if}
							{#if row.expiresIn !== undefined}<td>{(row.expiresIn / 1000).toFixed(2)} s</td>{/if}
							{#each fields as field (field)}
								<td>{row.values?.[field] === undefined ? (!model || model === 'cassandra' ? 'NULL' : '—') : String(row.values[field])}</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else}
		<p>No entries.</p>
	{/if}
	{#snippet footer()}
		<button type="button" disabled={result.page <= 0} onclick={() => (page = result.page - 1)}>Previous</button>
		<span>Page {result.page + 1} of {result.last + 1}</span>
		<button type="button" disabled={result.page >= result.last} onclick={() => (page = result.page + 1)}>Next</button>
	{/snippet}
</Window>

<style>
	.scroll { overflow: auto; }
	table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; color: var(--lunar-light); }
	th, td { padding: 4px 8px; text-align: left; border-bottom: 1px solid #666; white-space: nowrap; }
</style>
