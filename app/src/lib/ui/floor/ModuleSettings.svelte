<script lang="ts">
	import type { PartConfig } from '$lib/game/placeables/defs';
	import { sqlOf, type Condition, type Statement, type TableDef, type Verb } from '$lib/game/resources/statement';
	import ConditionList from './ConditionList.svelte';
	import RouteRulesEditor from './RouteRulesEditor.svelte';
	import { endpointRouter, missRouter } from '$lib/game/placeables/layouts';
	import { requestFieldNames } from '$lib/game/service/workload';
	import type { RouteRules } from '$lib/game/resources/route-rules';

	/**
	 * How one fitted module is set: what a Query asks its store, or where a Router sends each request and how long it
	 * is. It shows what the floor declares (its tables and the endpoints its requests name) and reports the choice;
	 * the floor applies it.
	 */
	let { type, config, tables, endpoints, onconfigure, legend = 'This Query asks' }: {
		/** The module's type: `query` for a Query, `router` for a Router. */
		type: string;
		config?: PartConfig;
		tables: readonly TableDef[];
		endpoints: readonly string[];
		onconfigure: (config: PartConfig) => void;
		/** The title over a statement: what sends it. */
		legend?: string;
	} = $props();

	const verbs: readonly { verb: Verb; label: string; help: string }[] = [
		{ verb: 'select', label: 'SELECT', help: 'Reads a row and brings it back. From a cache, a key it does not hold is a miss: the tray leaves by the failed lift.' },
		{ verb: 'insert', label: 'INSERT', help: 'Saves the row the tray carries: the one the request brought, or one a store answered with.' },
		{ verb: 'apply', label: 'UPSERT', help: 'Saves the row the tray carries unless a newer one is already there.' },
		{ verb: 'delete', label: 'DELETE', help: "Removes the request's row, or a cache's copy of it." },
	];

	const statement = $derived(config?.statement);
	const table = $derived(tables.find(t => t.name === statement?.table) ?? tables[0]);
	const columns = $derived(table ? [table.key, ...(table.owner ? [table.owner] : []), ...table.columns.map(c => c.name)] : []);
	/** What a request gives to compare with: the row it asks for and the customer it is for. */
	const sources = $derived(table ? [table.key, ...(table.owner ? [table.owner] : [])] : []);
	const limits: readonly (number | undefined)[] = [undefined, 1, 5, 20];

	/** A Router's length in cells, and its outlets: one on the left of each cell, then straight on out of the last. */
	const length = $derived(Math.max(1, config?.length ?? 1));
	const outlets = $derived(Array.from({ length: length + 1 }, (_, i) =>
		({ id: String(i + 1), label: i === length ? (i + 1) + ' ↑' : (i + 1) + ' ←' })));
	/** What a Router's rules can test: the request's own fields and the columns of the rows it may carry. */
	const routeFields = $derived([...requestFieldNames, ...tables.flatMap(t => t.columns.map(c => c.name)).filter(c => !requestFieldNames.includes(c))]);
	/** The field and value a Router sends left while everything else goes straight on, when its rules say just that. */
	const preset = $derived.by(() => {
		const rules = config?.routes?.rules;
		const when = rules?.length === 1 ? rules[0].when : undefined;
		const only = when?.length === 1 ? when[0] : undefined;
		return only && only.op === '=' && 'value' in only && rules![0].to.join() === '1' && config?.routes?.otherwise?.join() === '2'
			? only.field + '=' + String(only.value) : undefined;
	});
	const route = (routes: RouteRules | undefined) => onconfigure({ ...config, routes });
	const resize = (next: number) => onconfigure({ ...config, length: next > 1 ? next : undefined });

	function ask(next: { verb?: Verb; table?: string; where?: readonly Condition[]; limit?: number | undefined }) {
		if (!table) return;
		const verb = next.verb ?? statement?.verb ?? 'select', name = next.table ?? statement?.table ?? table.name;
		const select = verb === 'select';
		const where = select ? ('where' in next ? next.where : statement?.where) : undefined;
		const limit = select ? ('limit' in next ? next.limit : statement?.limit) : undefined;
		const asked: Statement = { verb, table: name, ...(where?.length ? { where } : {}), ...(limit ? { limit } : {}) };
		onconfigure({ ...config, endpoint: undefined, statement: asked });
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
				<p class="where">WHERE {statement.where?.length ? '' : '(the row the request asks for)'}</p>
				<ConditionList label="WHERE" conditions={statement.where ?? []} fields={columns} {sources} onchange={where => ask({ where })} />
				<div class="limit" role="group" aria-label="Rows">
					<span>Rows</span>
					{#each limits as limit (limit ?? 0)}
						<button type="button" aria-pressed={statement.limit === limit} onclick={() => ask({ limit })}>{limit ?? 'All'}</button>
					{/each}
				</div>
			{/if}
			<code>{sqlOf(statement, table.key)}</code>
		{:else}
			<p>Not set yet. The database is asked nothing.</p>
		{/if}
	</fieldset>
{:else if type === 'router'}
	<fieldset class="settings" data-ui="module.routes">
		<legend>This Router sends</legend>
		{#if endpoints.length}
			<div class="column" role="group" aria-label="By endpoint">
				{#each endpoints as endpoint (endpoint)}
					<button type="button" data-ui={'module.match.' + endpoint} aria-pressed={preset === 'endpoint=' + endpoint}
						onclick={() => onconfigure({ ...config, ...endpointRouter(endpoint) })}>{endpoint} ← left, the rest ↑ on</button>
				{/each}
			</div>
		{/if}
		<div class="column" role="group" aria-label="By result">
			<button type="button" data-ui="module.match.miss" aria-pressed={preset === 'result=miss'}
				title="After a Query: a key the store did not hold goes left; any other failure, such as a busy or down store, goes straight on."
				onclick={() => onconfigure({ ...config, ...missRouter() })}>Misses ← left, other failures ↑ on</button>
		</div>
		<RouteRulesEditor routes={config?.routes} {outlets} fields={routeFields} sources={requestFieldNames} onchange={route} />
		<div class="limit" role="group" aria-label="Length">
			<span>Length</span>
			<button type="button" data-ui="module.length.shorter" disabled={length <= 1} onclick={() => resize(length - 1)}>−</button>
			<span class="count">{length} {length === 1 ? 'cell' : 'cells'}</span>
			<button type="button" data-ui="module.length.longer" onclick={() => resize(length + 1)}>+</button>
		</div>
		<p>A longer Router has more outlets: one on the left of each cell and one straight on.</p>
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
	.where { font-weight: bold; }
	.count { text-align: center; grid-column: span 2; }
	.limit { display: grid; grid-template-columns: auto repeat(4, 1fr); gap: var(--ui-gap, 4px); align-items: center; margin-top: 6px; font-size: 12px; }
	code { display: block; margin-top: 6px; padding: 3px 4px; background: #fff; box-shadow: inset 1px 1px #0a0a0a; font: 11px/1.35 'Space Mono', monospace; overflow-wrap: anywhere; }
	p { margin: 6px 0 0; font-size: 11px; line-height: 1.35; }
</style>
