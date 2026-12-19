<script lang="ts">
	import { page } from '$app/state';
	import PalletWorks from '$lib/pallet/works/PalletWorks.svelte';
	import Shipyard from '$lib/shipyard/Shipyard.svelte';
	import { campaign } from '$lib/pallet/works/course';
	import { workshopBoards } from '$lib/pallet/works/workshop-boards';

	// A bookmark to a standalone exercise still opens its original equipment
	// and save. The campaign itself always starts on the new installations.
	const id = $derived(page.url.searchParams.get('chapter'));
	const practice = $derived(!!id && !campaign.some(s => s.card.id === id) && workshopBoards.some(s => s.card.id === id));
</script>

{#key practice}
	<PalletWorks campaign={practice ? workshopBoards : campaign} {practice} {Shipyard} />
{/key}
