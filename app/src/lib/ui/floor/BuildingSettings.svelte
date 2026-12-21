<script lang="ts">
	import type { PartConfig } from '$lib/game/placeables/defs';
	import type { Building } from '$lib/game/placeables/entities';
	import type { TableDef } from '$lib/game/resources/statement';
	import type { EventName } from '$lib/game/service/request-path';
	import { requestFieldNames } from '$lib/game/service/workload';
	import { defaultCachePolicy } from '$lib/game/service/cache-policy';
	import ModuleSettings from './ModuleSettings.svelte';
	import RouterEditor from './RouterEditor.svelte';
	import { routeValues } from './route-values';

	/**
	 * The controls of a building that has any beyond its tier: whether a PostgreSQL takes saves, how long a cache keeps
	 * copies and how many it holds, what a Trigger reacts
	 * to and sends, how often a Cron runs and what it sends, and where a Router building or a data router sends each
	 * request or query.
	 * It reports each change; the floor applies it.
	 */
	let { kind, building, tables, endpoints, targets, onset, onconfigure }: {
		kind: string | undefined;
		building: Building;
		tables: readonly TableDef[];
		endpoints: readonly string[];
		/** The buildings this one sends requests to over its cables. */
		targets: readonly { id: string; name: string }[];
		onset: (key: string, value: number) => void;
		onconfigure: (config: PartConfig) => void;
	} = $props();

	const config = $derived(building.config);
	const every = $derived(Math.max(1, building.setting('every', 1)));
	const above = $derived(Math.max(1, building.setting('above', 10)));
	const ttl = $derived(building.setting('ttl') || defaultCachePolicy.ttl);
	const entries = $derived(building.setting('entries') || defaultCachePolicy.entries);

	const events: readonly { on: 'change' | EventName | undefined; label: string; help: string }[] = [
		{ on: undefined, label: 'Copy rows', help: 'Copies each changed row to the databases and caches it is cabled to.' },
		{ on: 'change', label: 'Row saved', help: 'A database it listens to saved a row.' },
		{ on: 'down', label: 'Goes down', help: 'A building it listens to lost power.' },
		{ on: 'up', label: 'Comes back', help: 'A building it listens to has power again.' },
		{ on: 'busy', label: 'Busy', help: 'Requests waiting at a building it listens to reached the threshold.' },
		{ on: 'calm', label: 'Calm', help: 'Requests waiting fell back below the threshold.' },
		{ on: 'expired', label: 'Key expired', help: 'A cache it listens to discarded a stale copy.' },
		{ on: 'evicted', label: 'Key evicted', help: 'A cache it listens to dropped a copy to make room.' },
	];
	/** What a rule can test: the request's fields, the table a query names, and the columns of the rows it carries. */
	const routeFields = $derived([...requestFieldNames, ...(kind === 'datarouter' ? ['table'] : []),
		...tables.flatMap(t => t.columns.map(c => c.name)).filter(c => !requestFieldNames.includes(c))]);
	const outlets = $derived(targets.map(t => ({ id: t.id, label: t.name })));
	function react(on: 'change' | EventName | undefined) {
		const { on: _, ...rest } = config ?? {};
		onconfigure(on ? { ...rest, on } : on === undefined ? { ...rest, statement: undefined, endpoint: undefined } : rest);
	}
</script>

{#if kind === 'primary' && tables.length}
	<fieldset class="settings" data-ui="building.readOnly">
		<legend>Saves</legend>
		<div class="row" role="group" aria-label="Saves">
			<button type="button" aria-pressed={!building.setting('readOnly')} onclick={() => onset('readOnly', 0)}>Takes saves</button>
			<button type="button" aria-pressed={!!building.setting('readOnly')} onclick={() => onset('readOnly', 1)}>Read-only</button>
		</div>
		<p>A read-only database answers reads and refuses saves. Only a Trigger's UPSERTs change its rows.</p>
	</fieldset>
{:else if kind === 'cache'}
	<fieldset class="settings" data-ui="building.cache">
		<legend>Keeps copies {ttl} s</legend>
		<div class="row" role="group" aria-label="TTL">
			<button type="button" disabled={ttl <= 1} onclick={() => onset('ttl', ttl - 1)}>− 1 s</button>
			<button type="button" onclick={() => onset('ttl', ttl + 1)}>+ 1 s</button>
		</div>
		<p>Holds {entries} copies. When full, the least recently used goes.</p>
		<div class="row" role="group" aria-label="Memory">
			<button type="button" disabled={entries <= 8} onclick={() => onset('entries', entries / 2)}>÷ 2</button>
			<button type="button" disabled={entries >= 1024} onclick={() => onset('entries', entries * 2)}>× 2</button>
		</div>
		<p>It never fetches anything itself. Queries fill it: SET after a miss, DELETE after a save, or a Trigger's UPSERT.</p>
	</fieldset>
{:else if kind === 'trigger'}
	<fieldset class="settings" data-ui="building.trigger">
		<legend>Reacts to</legend>
		<div class="row" role="group" aria-label="Event">
			{#each events as option (option.label)}
				<button type="button" title={option.help} aria-pressed={config?.on === option.on} onclick={() => react(option.on)}>{option.label}</button>
			{/each}
		</div>
		<p>Cable any building into the Trigger to hear its events.</p>
		{#if config?.on === undefined}
			<p>Sends an UPSERT of each changed row to each database and cache it is cabled to.</p>
			<div class="row" role="group" aria-label="Snapshot">
				<button type="button" aria-pressed={!!building.setting('snapshot', 1)} onclick={() => onset('snapshot', 1)}>Copy existing rows first</button>
				<button type="button" aria-pressed={!building.setting('snapshot', 1)} onclick={() => onset('snapshot', 0)}>Changes only</button>
			</div>
		{:else if config.on === 'busy' || config.on === 'calm'}
			<p>Busy at {above} waiting requests.</p>
			<div class="row" role="group" aria-label="Threshold">
				<button type="button" disabled={above <= 1} onclick={() => onset('above', above - 1)}>− 1</button>
				<button type="button" onclick={() => onset('above', above + 1)}>+ 1</button>
			</div>
		{/if}
		{#if config?.on !== undefined && endpoints.length}
			<p>Then sends a server platform or load balancer:</p>
			<div class="column" role="group" aria-label="Request">
				{#each endpoints as endpoint (endpoint)}
					<button type="button" aria-pressed={config?.endpoint === endpoint} onclick={() => onconfigure({ ...config, endpoint, statement: undefined })}>{endpoint}</button>
				{/each}
			</div>
		{/if}
	</fieldset>
	{#if config?.on !== undefined}
		<ModuleSettings type="query" {config} {tables} {endpoints} legend="Or asks a database" {onconfigure} />
	{/if}
{:else if (kind === 'router' || kind === 'datarouter') && targets.length}
	<fieldset class="settings" data-ui="building.routes">
		<legend>{kind === 'datarouter' ? 'Sends each query to' : 'Sends each request to'}</legend>
		<RouterEditor routes={config?.routes} {outlets} fields={routeFields} sources={requestFieldNames} values={routeValues(endpoints, tables)}
			onchange={routes => onconfigure({ ...config, routes })} />
	</fieldset>
{:else if kind === 'cron'}
	<fieldset class="settings" data-ui="building.cron">
		<legend>Runs every {every} s</legend>
		<div class="row" role="group" aria-label="Period">
			<button type="button" disabled={every <= 1} onclick={() => onset('every', every - 1)}>− 1 s</button>
			<button type="button" onclick={() => onset('every', every + 1)}>+ 1 s</button>
		</div>
		{#if endpoints.length}
			<p>Sends a server platform or load balancer a request:</p>
			<div class="column" role="group" aria-label="Request">
				{#each endpoints as endpoint (endpoint)}
					<button type="button" aria-pressed={config?.endpoint === endpoint}
						onclick={() => onconfigure({ endpoint, statement: undefined })}>{endpoint}</button>
				{/each}
			</div>
		{/if}
	</fieldset>
	<ModuleSettings type="query" {config} {tables} {endpoints} legend="Or asks a database" {onconfigure} />
{/if}

<style>
	.settings { margin: 0 0 8px; padding: 4px 6px 6px; border: 1px solid #808080; }
	legend { padding: 0 4px; font-size: 12px; font-weight: bold; }
	.row { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--ui-gap, 4px); }
	.column { display: grid; gap: var(--ui-gap, 4px); margin-top: 4px; }
	button { min-width: 0; padding: 2px 4px; font: 11px 'Space Mono', monospace; }
	button[aria-pressed='true'] { background: var(--desktop-title); color: white; }
	p { margin: 6px 0 0; font-size: 11px; line-height: 1.35; }
</style>
