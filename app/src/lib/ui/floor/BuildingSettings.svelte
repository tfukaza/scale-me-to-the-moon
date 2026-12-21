<script lang="ts">
	import type { PartConfig } from '$lib/game/placeables/defs';
	import type { Building } from '$lib/game/placeables/entities';
	import type { TableDef } from '$lib/game/resources/statement';
	import ModuleSettings from './ModuleSettings.svelte';

	/**
	 * The controls of a building that has any beyond its tier: whether a PostgreSQL takes saves, whether a Trigger
	 * copies existing rows to a newly cabled database first, and how often a Cron runs and what it sends.
	 * It reports each change; the floor applies it.
	 */
	let { kind, building, tables, endpoints, onset, onconfigure }: {
		kind: string | undefined;
		building: Building;
		tables: readonly TableDef[];
		endpoints: readonly string[];
		onset: (key: string, value: number) => void;
		onconfigure: (config: PartConfig) => void;
	} = $props();

	const config = $derived(building.config);
	const every = $derived(Math.max(1, building.setting('every', 1)));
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
{:else if kind === 'trigger'}
	<fieldset class="settings" data-ui="building.snapshot">
		<legend>On every row change</legend>
		<p>Sends an UPSERT of the changed row to each database it is cabled to. Cable a database to the Trigger to feed it changes.</p>
		<div class="row" role="group" aria-label="Snapshot">
			<button type="button" aria-pressed={!!building.setting('snapshot', 1)} onclick={() => onset('snapshot', 1)}>Copy existing rows first</button>
			<button type="button" aria-pressed={!building.setting('snapshot', 1)} onclick={() => onset('snapshot', 0)}>Changes only</button>
		</div>
	</fieldset>
{:else if kind === 'cron'}
	<fieldset class="settings" data-ui="building.cron">
		<legend>Runs every {every} s</legend>
		<div class="row" role="group" aria-label="Period">
			<button type="button" disabled={every <= 1} onclick={() => onset('every', every - 1)}>− 1 s</button>
			<button type="button" onclick={() => onset('every', every + 1)}>+ 1 s</button>
		</div>
		{#if endpoints.length}
			<p>Sends a server platform a request:</p>
			<div class="column" role="group" aria-label="Request">
				{#each endpoints as endpoint (endpoint)}
					<button type="button" aria-pressed={config?.endpoint === endpoint}
						onclick={() => onconfigure({ endpoint, statement: undefined })}>{endpoint}</button>
				{/each}
			</div>
		{/if}
	</fieldset>
	<ModuleSettings type="read" {config} {tables} {endpoints} legend="Or asks a database" {onconfigure} />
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
