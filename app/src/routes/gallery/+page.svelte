<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';

	// The gallery opens as a window over the main menu. Old links keep the
	// entity in the hash.
	onMount(() => void goto('/?window=gallery' + location.hash, { replaceState: true, noScroll: true }));
</script>

<svelte:head><title>Gallery · Scale Me to the Moon</title></svelte:head>
