<script lang="ts">
	import { allowedColumns, type TableDef } from '$lib/game/resources/statement';
	import { fieldType, schemaFields, storeTitle, type StoreConfig, type StoreModel } from '$lib/game/resources/store-model';

	let { table, model, config, indexes, populated, onconfigure, onindex, ondata }: {
		table?: TableDef;
		model?: StoreModel;
		config?: StoreConfig;
		indexes: readonly string[];
		populated: boolean;
		onconfigure: (config: StoreConfig) => void;
		onindex: (name: string, enabled: boolean) => void;
		ondata: (opener: HTMLButtonElement) => void;
	} = $props();

	const fields = $derived(table ? schemaFields(table, config) : []);
	const flexible = $derived(model === 'mongodb' || model === 'dynamodb' || model === 'neo4j' || model === 'elasticsearch');
	const columnChoices = $derived(allowedColumns.filter(c => !fields.includes(c.name)));
	const keyChoices = $derived(flexible ? [...fields, ...columnChoices.map(c => c.name)] : fields);
	let chosen = $state('');
	const set = (change: StoreConfig) => onconfigure({ ...config, ...change });
	function add() {
		if (!chosen) return;
		set({ columns: [...config?.columns ?? [], chosen] });
		chosen = '';
	}
</script>

{#if table}
	<h3>{model ? storeTitle[model] : 'Schema'} · {table.name}</h3>
	{#if !flexible || model === 'mongodb' || model === 'neo4j'}
		<table>
			<thead><tr><th scope="col">Field</th><th scope="col">Type</th>
				{#if model === 'mongodb'}<th scope="col">Required</th>{/if}
				{#if model !== 'cassandra'}<th scope="col">Index</th>{/if}
			</tr></thead>
			<tbody>
				{#each fields as field (field)}
					<tr><th scope="row">{field}</th><td>{fieldType(table, field)}</td>
						{#if model === 'mongodb'}
							<td>{#if field !== table.key}
								<input type="checkbox" aria-label={'Require ' + field} checked={config?.required?.includes(field)}
									onchange={e => set({ required: e.currentTarget.checked ? [...config?.required ?? [], field] : config?.required?.filter(f => f !== field) })} />
							{/if}</td>
						{/if}
						{#if model !== 'cassandra'}
							<td>{#if field === table.key}Primary key{:else}
								<input type="checkbox" aria-label={'Index ' + field} checked={indexes.includes(field)}
									onchange={e => onindex(field, e.currentTarget.checked)} />
							{/if}</td>
						{/if}
					</tr>
				{/each}
			</tbody>
		</table>
		{#if columnChoices.length && model !== 'neo4j'}
			<div class="control">
				<select aria-label={flexible ? 'Field to configure' : 'Column to add'} bind:value={chosen}>
					<option value="">{flexible ? 'Choose field' : 'Choose column'}</option>
					{#each columnChoices as column (column.name)}<option value={column.name}>{column.name}</option>{/each}
				</select>
				<button type="button" disabled={!chosen} onclick={add}>{flexible ? 'Configure field' : 'Add column'}</button>
			</div>
		{/if}
	{/if}
	{#if model === 'dynamodb' || model === 'cassandra'}
		<label>Partition key
			<select value={config?.partition ?? table.key} disabled={populated} onchange={e => set({ partition: e.currentTarget.value })}>
				{#each keyChoices as field (field)}<option value={field}>{field}</option>{/each}
			</select>
		</label>
		{#if model === 'cassandra'}
			<label>Partition bucket
				<select value={config?.bucket ?? ''} disabled={populated} onchange={e => set({ bucket: e.currentTarget.value || undefined })}>
					<option value="">None</option>
					{#each keyChoices as field (field)}<option value={field}>{field}</option>{/each}
				</select>
			</label>
		{/if}
		<label>{model === 'cassandra' ? 'Clustering field' : 'Sort key'}
			<select value={config?.sort ?? ''} disabled={populated} onchange={e => set({ sort: e.currentTarget.value || undefined })}>
				<option value="">None</option>
				{#each keyChoices as field (field)}<option value={field}>{field}</option>{/each}
			</select>
		</label>
		{#if model === 'cassandra' && config?.sort}
			<label>Clustering order
				<select value={config.descending ? 'desc' : 'asc'} disabled={populated} onchange={e => set({ descending: e.currentTarget.value === 'desc' })}>
					<option value="asc">Ascending</option><option value="desc">Descending</option>
				</select>
			</label>
		{/if}
		{#if model === 'dynamodb'}
			<label>Secondary index
				<select value={config?.secondary ?? ''} onchange={e => set({ secondary: e.currentTarget.value || undefined })}>
					<option value="">None</option>
					{#each keyChoices as field (field)}<option value={field}>{field}</option>{/each}
				</select>
			</label>
		{/if}
	{:else if model === 'elasticsearch'}
		{#each keyChoices.filter(field => fieldType(table!, field) === 'string') as field (field)}
			<label>{field}
				<select value={config?.mapping?.[field] ?? ''} disabled={populated && !!config?.mapping?.[field]} onchange={e => {
					const value = e.currentTarget.value;
					const mapping = { ...config?.mapping };
					if (value === 'text' || value === 'keyword') mapping[field] = value;
					else delete mapping[field];
					set({ mapping });
				}}>
					<option value="">Stored only</option><option value="text">Text</option><option value="keyword">Keyword</option>
				</select>
			</label>
		{/each}
	{:else if model === 'neo4j'}
		<label>Start label
			<select value={config?.label ?? ''} onchange={e => set({ label: e.currentTarget.value || undefined })}>
				<option value="">Any</option>
				{#each ['Part', 'Assembly'] as label (label)}<option value={label}>{label}</option>{/each}
			</select>
		</label>
		<label>Return label
			<select value={config?.targetLabel ?? ''} onchange={e => set({ targetLabel: e.currentTarget.value || undefined })}>
				<option value="">Any</option>
				{#each ['Part', 'Assembly'] as label (label)}<option value={label}>{label}</option>{/each}
			</select>
		</label>
		<label>Relationship
			<select value={config?.relationship ?? 'USES'} onchange={e => set({ relationship: e.currentTarget.value })}>
				{#each ['USES', 'FITS'] as relation (relation)}<option value={relation}>{relation}</option>{/each}
			</select>
		</label>
		<label>Hops
			<select value={config?.depth ?? 1} onchange={e => set({ depth: e.currentTarget.value === '2' ? 2 : 1 })}>
				<option value="1">1</option><option value="2">2</option>
			</select>
		</label>
	{/if}
{:else if model}
	<p>No collection or table is assigned.</p>
{/if}
<button class="data" type="button" onclick={e => ondata(e.currentTarget)}>View live data</button>

<style>
	h3 { margin: 0 0 6px; }
	table { width: 100%; text-align: left; }
	th, td { padding: 3px; }
	label, .control { display: flex; justify-content: space-between; align-items: center; gap: 4px; margin-top: 5px; }
	select { min-width: 0; max-width: 60%; }
	.data { margin: 8px 0; }
</style>
