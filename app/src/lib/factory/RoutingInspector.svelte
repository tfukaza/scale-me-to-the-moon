<script lang="ts">
	import type { RouteInspection } from './connections';
	let {
		view,
		locked = false,
		promote,
		change,
	}: {
		view: RouteInspection;
		locked?: boolean;
		promote: () => void;
		change: (field: 'writerId' | 'sourceId' | 'replicationPaused', value: string | boolean) => void;
	} = $props();
</script>

{#if view.web}
	<p>{view.web}</p>
{/if}
{#each view.issues as issue}<p>{issue}</p>{/each}
{#if view.kind === 'app' || view.kind === 'cache'}
	{#if view.primaries.length > 1 || view.writer}
		<label
			>Writer<select aria-label="Writer"
				disabled={locked}
				value={view.writer ?? ''}
				onchange={(e) => change('writerId', e.currentTarget.value)}
			>
				{#if !view.primaries.some((n) => n.id === view.writer)}<option value={view.writer ?? ''}
						>Disconnected writer</option
					>{/if}
				{#each view.primaries as n}<option value={n.id}>{n.label}</option>{/each}
			</select></label
		>
	{/if}
{:else if view.kind === 'replica'}
	<label
		>Replication source<select aria-label="Replication source"
			disabled={locked}
			value={view.source ?? ''}
			onchange={(e) => change('sourceId', e.currentTarget.value)}
		>
			{#if !view.primaries.some((n) => n.id === view.source)}<option value={view.source ?? ''}
					>Source disconnected</option
				>{/if}
			{#each view.primaries as n}<option value={n.id}>{n.label}</option>{/each}
		</select></label
	>
	<label
		><input
			type="checkbox"
			disabled={locked}
			checked={view.paused}
			onchange={(e) => change('replicationPaused', e.currentTarget.checked)}
		/> Pause replication</label
	>
	<button class="secondary" disabled={locked || view.version === undefined} onclick={promote}
		>Promote this copy to independent writer</button
	>
	<p>{view.version === undefined ? 'Initializing reader' : 'Featured record · v' + view.version}</p>
{/if}

<style>
	label {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 6px 0;
	}
	select {
		max-width: 100%;
		color: var(--ink);
		background: var(--panel);
		border: 1px solid var(--edge);
	}
</style>
