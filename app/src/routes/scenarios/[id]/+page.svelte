<script lang="ts">
	import WorkshopGame from '$lib/campaign/WorkshopGame.svelte';
	import { missionById } from '$lib/campaign/catalog';
	import { drillById } from '$lib/redundancy/scenarios';
	let {data}=$props();
	const mission=$derived(missionById.get(data.id) ?? drillById.get(data.id)!);
</script>
<svelte:head><title>{mission.title} · Scale Me to the Moon</title></svelte:head>
{#key mission.id}
	<WorkshopGame id={mission.id} tier={mission.tier} chapter={{tier:mission.tier,id:mission.id,title:mission.title,brief:mission.objective,workloads:[mission.id]}} />
{/key}
