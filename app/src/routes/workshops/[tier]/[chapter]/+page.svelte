<script lang="ts">
	import WorkshopGame from '$lib/campaign/WorkshopGame.svelte';
	let { data } = $props();
</script>

<svelte:head><title>{data.chapter.title} · Scale Me to the Moon</title></svelte:head>
{#key data.chapter.id + '/' + data.workload}
	<WorkshopGame chapter={data.chapter} id={data.workload} tier={data.tier} />
{/key}
