<script lang="ts">
	import type { PartConfig } from '$lib/game/placeables/defs';
	import type { Building } from '$lib/game/placeables/entities';
	import type { TableDef } from '$lib/game/resources/statement';
	import type { EventName } from '$lib/game/service/request-path';
	import { requestFieldNames } from '$lib/game/service/workload';
	import { defaultCachePolicy } from '$lib/game/service/cache-policy';
	import Choice from '$lib/ui/kit/Choice.svelte';
	import Stepper from '$lib/ui/kit/Stepper.svelte';
	import StatementEditor from './StatementEditor.svelte';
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

	/** What a Trigger can react to. `copy` is no event at all: it copies each changed row on. */
	type Reaction = 'copy' | 'change' | EventName;
	const events: readonly { id: Reaction; label: string; help: string }[] = [
		{ id: 'copy', label: 'Copy rows', help: 'Sends an UPSERT of each changed row to each database and cache it is cabled to.' },
		{ id: 'change', label: 'Row saved', help: 'A database it listens to saved a row.' },
		{ id: 'down', label: 'Goes down', help: 'A building it listens to lost power.' },
		{ id: 'up', label: 'Comes back', help: 'A building it listens to has power again.' },
		{ id: 'busy', label: 'Busy', help: 'Requests waiting at a building it listens to reached the threshold.' },
		{ id: 'calm', label: 'Calm', help: 'Requests waiting fell back below the threshold.' },
		{ id: 'expired', label: 'Key expired', help: 'A cache it listens to discarded a stale copy.' },
		{ id: 'evicted', label: 'Key evicted', help: 'A cache it listens to dropped a copy to make room.' },
	];
	const saves = [
		{ id: 0, label: 'Takes saves', help: 'Answers reads and saves rows.' },
		{ id: 1, label: 'Read-only', help: "Answers reads and refuses saves. Only a Trigger's UPSERTs change its rows." },
	] as const;
	const snapshots = [
		{ id: 1, label: 'Existing rows first', help: 'Copies every row there already, then each change.' },
		{ id: 0, label: 'Changes only', help: 'Copies only the rows that change from now on.' },
	] as const;
	const requests = $derived(endpoints.map(endpoint => ({ id: endpoint, label: endpoint, help: 'Sends this request to the server platform or load balancer it is cabled to.' })));
	/** What a rule can test: the request's fields, the table a query names, and the columns of the rows it carries. */
	const routeFields = $derived([...requestFieldNames, ...(kind === 'datarouter' ? ['table'] : []),
		...tables.flatMap(t => t.columns.map(c => c.name)).filter(c => !requestFieldNames.includes(c))]);
	const outlets = $derived(targets.map(t => ({ id: t.id, label: t.name })));
	function react(on: Reaction) {
		const { on: _, ...rest } = config ?? {};
		onconfigure(on === 'copy' ? { ...rest, statement: undefined, endpoint: undefined } : { ...rest, on });
	}
</script>

{#if kind === 'primary' && !building.def.storeModel && tables.length}
	<section class="settings" data-ui="building.readOnly">
		<Choice label="Saves" options={saves} value={building.setting('readOnly') ? 1 : 0} onchange={value => onset('readOnly', value)} />
	</section>
{:else if kind === 'cache'}
	<section class="settings" data-ui="building.cache">
		<Stepper label="Keeps a copy" icon="Timer" value={ttl + ' s'} down={ttl > 1} ondown={() => onset('ttl', ttl - 1)} onup={() => onset('ttl', ttl + 1)}
			help="A copy older than this is stale and discarded. The cache never fetches anything itself: Queries fill it with a SET after a miss, a DELETE after a save, or a Trigger's UPSERT." />
		<Stepper label="Holds" icon="Boxes" value={entries + ' copies'} down={entries > 8} up={entries < 1024} ondown={() => onset('entries', entries / 2)} onup={() => onset('entries', entries * 2)}
			help="When it is full, the least recently used copy goes." />
	</section>
{:else if kind === 'trigger'}
	<section class="settings" data-ui="building.trigger">
		<h3>Reacts to</h3>
		<Choice label="Event" options={events} columns={2} value={config?.on ?? 'copy'} onchange={react} />
		{#if config?.on === undefined}
			<Choice label="Snapshot" options={snapshots} value={building.setting('snapshot', 1) ? 1 : 0} onchange={value => onset('snapshot', value)} />
		{:else if config.on === 'busy' || config.on === 'calm'}
			<Stepper label="Busy at" icon="Users" value={above + ' waiting'} down={above > 1} ondown={() => onset('above', above - 1)} onup={() => onset('above', above + 1)}
				help="The number of requests waiting at a building it listens to that counts as busy." />
		{/if}
		{#if config?.on !== undefined}
			{#if endpoints.length}
				<h3>Then sends</h3>
				<Choice label="Request" options={requests} columns={1} value={config?.endpoint} onchange={endpoint => onconfigure({ ...config, endpoint, statement: undefined })} />
			{/if}
			<h3>{endpoints.length ? 'Or asks a database' : 'Then asks a database'}</h3>
			<StatementEditor {config} {tables} {onconfigure} />
		{/if}
	</section>
{:else if (kind === 'router' || kind === 'datarouter') && targets.length}
	<section class="settings" data-ui="building.routes">
		<h3>{kind === 'datarouter' ? 'Each query goes to' : 'Each request goes to'}</h3>
		<RouterEditor routes={config?.routes} {outlets} fields={routeFields} sources={requestFieldNames} values={routeValues(endpoints, tables)}
			onchange={routes => onconfigure({ ...config, routes })} />
	</section>
{:else if kind === 'cron'}
	<section class="settings" data-ui="building.cron">
		<Stepper label="Runs every" icon="Clock3" value={every + ' s'} down={every > 1} ondown={() => onset('every', every - 1)} onup={() => onset('every', every + 1)}
			help="How often the Cron sends its request or statement." />
		{#if endpoints.length}
			<h3>Sends</h3>
			<Choice label="Request" options={requests} columns={1} value={config?.endpoint} onchange={endpoint => onconfigure({ endpoint, statement: undefined })} />
		{/if}
		<h3>{endpoints.length ? 'Or asks a database' : 'Asks a database'}</h3>
		<StatementEditor {config} {tables} {onconfigure} />
	</section>
{/if}

<style>
	.settings { display: grid; gap: 8px; margin: 0 0 10px; }
	h3 { margin: 2px 0 -2px; font: bold 13px 'Space Mono', monospace; }
</style>
