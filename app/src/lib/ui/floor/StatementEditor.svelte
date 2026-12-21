<script lang="ts">
	import type { PartConfig } from '$lib/game/placeables/defs';
	import { allowedColumns, sqlOf, type Condition, type Statement, type TableDef, type Verb } from '$lib/game/resources/statement';
	import { accessLabel, accessOptions, type StoreAccess, type StoreModel } from '$lib/game/resources/store-model';
	import Choice from '$lib/ui/kit/Choice.svelte';
	import ConditionList from './ConditionList.svelte';

	/**
	 * The statement something sends a store: a Query module, a Trigger or a Cron. The verb is one of four keys, a SELECT
	 * adds its conditions and how many rows, and the line at the bottom reads the statement back. It reports the choice;
	 * the floor applies it.
	 */
	let { config, tables, storeModel, onconfigure }: {
		config?: PartConfig;
		tables: readonly TableDef[];
		/** The kind of store the statement goes to, when it is not a SQL database: it offers that store's ways to read. */
		storeModel?: StoreModel;
		onconfigure: (config: PartConfig) => void;
	} = $props();

	const verbs: readonly { id: Verb; label: string; help: string }[] = [
		{ id: 'select', label: 'SELECT', help: 'Reads a row and brings it back. From a cache, a key it does not hold is a miss: the tray leaves by the failed lift.' },
		{ id: 'insert', label: 'INSERT', help: 'Saves the row the tray carries: the one the request brought, or one a store answered with.' },
		{ id: 'apply', label: 'UPSERT', help: 'Saves the row the tray carries unless a newer one is already there.' },
		{ id: 'delete', label: 'DELETE', help: "Removes the request's row, or a cache's copy of it." },
	];
	const limits: readonly { id: number; label: string; help: string }[] = [
		{ id: 0, label: 'All', help: 'Brings back every row that passes.' }, { id: 1, label: '1', help: 'Brings back one row.' },
		{ id: 5, label: '5', help: 'Brings back at most 5 rows.' }, { id: 20, label: '20', help: 'Brings back at most 20 rows.' },
	];

	const statement = $derived(config?.statement);
	const table = $derived(tables.find(t => t.name === statement?.table) ?? tables[0]);
	const columns = $derived(table ? [...new Set([table.key, ...(table.owner ? [table.owner] : []), ...table.columns.map(c => c.name), ...allowedColumns.map(c => c.name)])] : []);
	/** What a request gives to compare with: the row it asks for and the customer it is for. */
	const sources = $derived(table ? [table.key, ...(table.owner ? [table.owner] : [])] : []);

	function ask(next: { verb?: Verb; access?: StoreAccess; table?: string; where?: readonly Condition[]; limit?: number | undefined }) {
		if (!table) return;
		const verb = next.verb ?? statement?.verb ?? 'select', name = next.table ?? statement?.table ?? table.name;
		const select = verb === 'select';
		const where = select ? ('where' in next ? next.where : statement?.where) : undefined;
		const limit = select ? ('limit' in next ? next.limit : statement?.limit) : undefined;
		const access = select ? next.access ?? statement?.access ?? (storeModel ? accessOptions[storeModel][0] : undefined) : undefined;
		const asked: Statement = { verb, table: name, ...(access ? { access } : {}), ...(where?.length ? { where } : {}), ...(limit ? { limit } : {}) };
		onconfigure({ ...config, endpoint: undefined, statement: asked });
	}
</script>

{#if table}
	<div class="statement" data-ui="module.statement">
		<Choice label="Statement" name="module.statement" options={verbs} value={statement?.verb} onchange={verb => ask({ verb })} />
		{#if statement}
			{#if tables.length > 1}
				<label>FROM
					<select value={statement.table} onchange={e => ask({ table: e.currentTarget.value, where: undefined })}>
						{#each tables as t (t.name)}<option value={t.name}>{t.name}</option>{/each}
					</select>
				</label>
			{/if}
			{#if statement.verb === 'select'}
				{#if storeModel}
					<label>Access
						<select value={statement.access ?? accessOptions[storeModel][0]} onchange={e => {
							const access = accessOptions[storeModel!].find(option => option === e.currentTarget.value);
							if (access) ask({ access });
						}}>
							{#each accessOptions[storeModel] as access (access)}<option value={access}>{accessLabel[access]}</option>{/each}
						</select>
					</label>
				{/if}
				<div class="clause">
					<span class="word">WHERE</span>
					<ConditionList label="WHERE" conditions={statement.where ?? []} fields={columns} {sources} empty="the row the request asks for" onchange={where => ask({ where })} />
				</div>
				<div class="clause">
					<span class="word">ROWS</span>
					<Choice label="Rows" options={limits} value={statement.limit ?? 0} onchange={limit => ask({ limit: limit || undefined })} />
				</div>
			{/if}
			<code>{storeModel ? (statement.verb === 'select' ? accessLabel[statement.access ?? accessOptions[storeModel][0]] : statement.verb.toUpperCase()) + ' · ' + statement.table : sqlOf(statement, table.key)}</code>
		{:else}
			<code class="unset">Asks nothing yet</code>
		{/if}
	</div>
{:else}
	<!-- A level whose requests carry no rows has no statement to choose. -->
	<code>Sends the request's own read or save</code>
{/if}

<style>
	.statement { display: grid; gap: 8px; }
	label { display: flex; align-items: center; justify-content: space-between; gap: 8px; font: bold 13px 'Space Mono', monospace; }
	select { min-width: 0; font: 13px 'Space Mono', monospace; }
	.clause { display: grid; grid-template-columns: 4.5em minmax(0, 1fr); gap: 8px; align-items: start; }
	.word { padding-top: 6px; font: bold 13px 'Space Mono', monospace; }
	code { display: block; padding: 6px 8px; background: #fff; box-shadow: inset 1px 1px #0a0a0a; font: 13px/1.4 'Space Mono', monospace; overflow-wrap: anywhere; }
	.unset { opacity: 0.6; }
</style>
