<script lang="ts">
	import { availableDifficulties, tierSlug } from '$lib/campaign/availability';
	import type { Tier } from '$lib/campaign/runtime';
	import GameTabs from '$lib/ui/GameTabs.svelte';

	let { tier = $bindable(), panelId }: { tier: Tier; panelId: string } = $props();
	const items = $derived(availableDifficulties.map(value => ({ value, label: value, id: panelId + '-' + tierSlug(value) })));
</script>

<GameTabs {items} bind:active={tier} label="Scenario difficulty" {panelId} />
