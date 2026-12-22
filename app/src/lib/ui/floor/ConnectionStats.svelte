<script lang="ts">
	import { defaultMaxConnections, type ConnectionReading } from '$lib/game/service/connection-pool';
	import Stat from '$lib/ui/kit/Stat.svelte';
	import Stepper from '$lib/ui/kit/Stepper.svelte';
	import PoolUsage from './PoolUsage.svelte';

	let { reading, onsize }: { reading: ConnectionReading; onsize: (size: number) => void } = $props();
	const pg = $derived(reading.postgres);
</script>

{#if reading.pools}
	<Stepper label="Connection pool" icon="Database" name="building.poolSize" value={reading.limit}
		down={reading.limit > 1} up={reading.limit < defaultMaxConnections}
		ondown={() => onsize(reading.limit - 1)} onup={() => onsize(reading.limit + 1)}
		help="Maximum connections per PostgreSQL database, shared across all decks and Queries. A full pool makes new queries wait here. CPU upgrades leave this limit unchanged." />
	{#each reading.pools as pool (pool.id)}
		<PoolUsage {pool} />
	{/each}
{:else if pg && reading.database}
	<div class="stats">
		<Stat label="Open" value={reading.opened} unit={'/' + reading.limit} help="All open connections, including idle ones. At the limit PostgreSQL refuses new connections." />
		<Stat label="Busy" value={reading.busy} help="Connections checked out by callers, including queries in transit." />
		<Stat label="CPU" value={pg.coresBusy} unit={'/' + reading.database.cores} help="CPU cores processing queries right now." />
		<Stat label="Disk" value={pg.utilization} unit="%" help="Time the elevator spent moving a package over the last simulated second." />
	</div>
	<div class="stats">
		<Stat label="CPU wait" value={pg.cpu} tone={pg.cpu ? 'bad' : undefined} help="Queries waiting for a free CPU core." />
		<Stat label="Lock wait" value={pg.locks} tone={pg.locks ? 'bad' : undefined} help="Writes waiting for another write on the same row to commit." />
		<Stat label="Disk wait" value={pg.disk} tone={pg.disk ? 'bad' : undefined} help="Queries ready for the elevator. It carries one package at a time in arrival order." />
		{#if reading.refused}<Stat label="Refused" value={reading.refused} tone="bad" help="Recent connection refusals at this database." />{/if}
	</div>
{/if}

<style>
	.stats { display: flex; gap: var(--ui-gap, 4px); }
</style>
