<script lang="ts">
	import DatabaseGame from '$lib/factory/DatabaseGame.svelte';
	import type { PageData } from './$types';
	import '../../factory.css';
	let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>{data.definition.name} · Scale Me to the Moon</title></svelte:head>
{#key data.definition.id}<DatabaseGame definition={data.definition} />{/key}
