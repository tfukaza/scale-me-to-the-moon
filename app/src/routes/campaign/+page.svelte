<script lang="ts">
	import PalletWorks from '$lib/pallet/works/PalletWorks.svelte';
	import Shipyard from '$lib/shipyard/Shipyard.svelte';
	import { campaign } from '$lib/pallet/works/course';
</script>

<PalletWorks {campaign} {Shipyard} />
