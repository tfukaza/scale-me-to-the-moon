<script lang="ts">
	import type { PartConfig } from '$lib/game/placeables/defs';
	import { sqlOf, type Statement, type TableDef, type Verb } from '$lib/game/resources/statement';

	/**
	 * How one fitted module is set: what a Query asks its store, or which requests a Filter picks out. It shows what
	 * the floor declares (its tables and the endpoints its requests name) and reports the choice; the floor applies it.
	 */
	let { type, config, tables, endpoints, onconfigure, legend = 'This Query asks' }: {
		/** The module's type: `read` for a Query, `filter` for a Filter. */
		type: string;
		config?: PartConfig;
		tables: readonly TableDef[];
		endpoints: readonly string[];
		onconfigure: (config: PartConfig) => void;
		/** The title over a statement: what sends it. */
		legend?: string;
	} = $props();

	const verbs: readonly { verb: Verb; label: string; help: string }[] = [
		{ verb: 'select', label: 'SELECT', help: 'Reads a row and brings it back.' },
		{ verb: 'insert', label: 'INSERT', help: 'Saves the row the request carries.' },
		{ verb: 'apply', label: 'UPSERT', help: 'Saves a row unless a newer one is already there.' },
	];

	const statement = $derived(config?.statement);
	const table = $derived(tables.find(t => t.name === statement?.table) ?? tables[0]);
	const columns = $derived(table ? [table.key, ...(table.owner ? [table.owner] : []), ...table.columns.map(c => c.name)] : []);

	function ask(next: Partial<Statement>) {
		if (!table) return;
		const verb = next.verb ?? statement?.verb ?? 'select', name = next.table ?? statement?.table ?? table.name;
		const key = tables.find(t => t.name === name)?.key;
		const where = verb === 'select' ? ('where' in next ? next.where : statement?.where) : undefined;
		onconfigure({ ...config, endpoint: undefined, statement: { verb, table: name, ...(where && where !== key ? { where } : {}) } });
	}
</script>

{#if type === 'query' && table}
	<fieldset class="settings" data-ui="module.statement">
		<legend>{legend}</legend>
		<div class="row" role="group" aria-label="Statement">
			{#each verbs as option (option.verb)}
				<button type="button" title={option.help} data-ui={'module.statement.' + option.verb} aria-pressed={statement?.verb === option.verb}
					onclick={() => ask({ verb: option.verb })}>{option.label}</button>
			{/each}
		</div>
		{#if statement}
			{#if tables.length > 1}
				<label>Table
					<select value={statement.table} onchange={e => ask({ table: e.currentTarget.value, where: undefined })}>
						{#each tables as t (t.name)}<option value={t.name}>{t.name}</option>{/each}
					</select>
				</label>
			{/if}
			{#if statement.verb === 'select'}
				<label>Find the row by
					<select value={statement.where ?? table.key} onchange={e => ask({ where: e.currentTarget.value })}>
						{#each columns as column (column)}<option value={column}>{column}</option>{/each}
					</select>
				</label>
			{/if}
			<code>{sqlOf(statement, table.key)}</code>
		{:else}
			<p>Not set yet. The database is asked nothing.</p>
		{/if}
	</fieldset>
{:else if type === 'filter' && endpoints.length}
	<fieldset class="settings" data-ui="module.match">
		<legend>This Filter turns aside</legend>
		<div class="column" role="group" aria-label="Matches">
			<button type="button" aria-pressed={config?.match === undefined} onclick={() => onconfigure({ ...config, match: undefined })}>Loaded trays</button>
			{#each endpoints as endpoint (endpoint)}
				<button type="button" data-ui={'module.match.' + endpoint} aria-pressed={config?.match === endpoint}
					onclick={() => onconfigure({ ...config, match: endpoint })}>{endpoint}</button>
			{/each}
		</div>
		<p>A match leaves on the Filter's left. Everything else goes straight on.</p>
	</fieldset>
{/if}

<style>
	.settings { margin: 0 0 8px; padding: 4px 6px 6px; border: 1px solid #808080; }
	legend { padding: 0 4px; font-size: 12px; font-weight: bold; }
	.row { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--ui-gap, 4px); }
	.column { display: grid; gap: var(--ui-gap, 4px); }
	button { min-width: 0; padding: 2px 4px; font: 11px 'Space Mono', monospace; }
	button[aria-pressed='true'] { background: var(--desktop-title); color: white; }
	label { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 6px; font-size: 12px; }
	select { min-width: 0; font: 11px 'Space Mono', monospace; }
	code { display: block; margin-top: 6px; padding: 3px 4px; background: #fff; box-shadow: inset 1px 1px #0a0a0a; font: 11px/1.35 'Space Mono', monospace; overflow-wrap: anywhere; }
	p { margin: 6px 0 0; font-size: 11px; line-height: 1.35; }
</style>
