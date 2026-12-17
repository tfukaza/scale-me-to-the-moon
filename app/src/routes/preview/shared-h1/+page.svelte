<script lang="ts">
	import PalletWorks from '$lib/pallet/works/PalletWorks.svelte';
	import { sharedHostLab } from '$lib/pallet/works/shared-h1';

	// Keep trial installations outside the live lab and campaign save slots.
	const storage = {
		getItem: (key: string) => localStorage.getItem('shared-h1:' + key),
		setItem: (key: string, data: string) => localStorage.setItem('shared-h1:' + key, data),
	};
</script>

<PalletWorks campaign={sharedHostLab} {storage} lab />
