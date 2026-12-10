<script lang="ts">
	import { missionById } from '$lib/campaign/catalog';
	import { drillById } from '$lib/redundancy/scenarios';
	import BoardDrill from '$lib/redundancy/BoardDrill.svelte';
	import { page } from '$app/state';
	import FactoryGame from '$lib/factory/FactoryGame.svelte';
	import RenderGame from '$lib/factory/RenderGame.svelte';
	import GuestbookWorkshop from '$lib/campaign/GuestbookWorkshop.svelte';
	import CatalogWorkshop from '$lib/campaign/CatalogWorkshop.svelte';
	import '$lib/campaign/campaign.css';
	let { data } = $props();
	const drill=$derived(drillById.get(data.id));
	const mission = $derived(missionById.get(data.id));
</script>
<svelte:head><title>{drill?.title ?? mission?.title} · Scale Me to the Moon</title></svelte:head>
{#key data.id}
	{#if drill}
		<BoardDrill {drill} />
	{:else if mission && mission.id === 'redis-hot-key'}
		<FactoryGame workshop={mission} />
	{:else if mission && mission.id === 'worker-capacity'}
		<RenderGame workshop={mission} />
	{:else if mission && mission.id === 'embedded-store'}
		<GuestbookWorkshop {mission} />
	{:else if mission}
		<CatalogWorkshop {mission} />
	{/if}
{/key}
