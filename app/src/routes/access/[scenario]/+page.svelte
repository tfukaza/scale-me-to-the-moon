<script lang="ts">
	import AccessGame from '$lib/factory/AccessGame.svelte';
	import type { PageData } from './$types';
	import '../../factory.css';
	let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>{data.scenario.name} · Scale Me to the Moon</title></svelte:head>
{#key data.scenario.id}<AccessGame scenario={data.scenario} />{/key}
