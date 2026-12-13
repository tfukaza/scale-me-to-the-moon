<script lang="ts">
	import WorkshopGame from '$lib/campaign/WorkshopGame.svelte';
	import { requireInstalledProfile } from '$lib/campaign/installed-profiles';
	let {data}=$props();
	const mission=$derived(requireInstalledProfile(data.id).goal);
</script>
<svelte:head><title>{mission.title} · Scale Me to the Moon</title></svelte:head>
{#key mission.id}
	<WorkshopGame id={mission.id} tier={mission.tier} chapter={{tier:mission.tier,id:mission.id,title:mission.title,brief:mission.objective,workloads:[mission.id]}} />
{/key}
