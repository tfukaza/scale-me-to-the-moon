<script lang="ts">
	let { text }: { text: string } = $props();
	// Capture only deliberate [[term]] spans. All content stays escaped plain text.
	const parts = $derived(text.split(/\[\[([^\[\]\n]+)\]\]/g));
</script>

{#each parts as part, i}{#if i % 2}<mark>{part}</mark>{:else}{part}{/if}{/each}

<style>
	mark { color: var(--lunar-amber); background: transparent; }
</style>
