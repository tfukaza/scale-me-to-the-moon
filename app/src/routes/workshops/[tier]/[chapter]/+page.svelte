<script lang="ts">
	import CalendarGame from '$lib/campaign/CalendarGame.svelte';
	import { seasonById } from '$lib/campaign/seasons';
	import WorkshopGame from '$lib/campaign/WorkshopGame.svelte';
	let { data } = $props();
</script>

<svelte:head><title>{data.chapter.title} · Scale Me to the Moon</title></svelte:head>
{#key data.chapter.id + '/' + data.workload}
	{@const calendar = seasonById.get(data.chapter.id)}
	{#if calendar}
		<CalendarGame chapter={calendar} id={data.workload} />
	{:else}
		<WorkshopGame chapter={data.chapter} id={data.workload} tier={data.tier} />
	{/if}
{/key}
