<script lang="ts">
	import type { PoolReading } from '$lib/game/service/connection-pool';
	import Stat from '$lib/ui/kit/Stat.svelte';

	let { pool }: { pool: PoolReading } = $props();
</script>

<div class="pool">
	<Stat wide label="Database" value={pool.id} help="All Queries on every deck share the pool for this database." />
	<Stat label="Open" value={pool.opened} unit={'/' + pool.limit} help="Open connections and the pool limit. Lowering the limit lets active queries finish." />
	<Stat label="Busy" value={pool.busy} help="Connections held from dispatch until the reply arrives." />
	<Stat label="Waiting" value={pool.waiting} tone={pool.waiting ? 'bad' : undefined} help="Queries waiting on this platform for a free connection to this database." />
</div>

<style>
	.pool { display: flex; gap: var(--ui-gap, 4px); }
</style>
