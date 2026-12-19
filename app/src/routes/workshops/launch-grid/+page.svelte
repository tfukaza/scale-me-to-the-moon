<script lang="ts">
	import { page } from '$app/state';
	import LaunchGrid from '$lib/factory/city/LaunchGrid.svelte';
	import '../../factory.css';

	const size = $derived(page.url.searchParams.get('size') === '60' ? 60 : 100);
	const hybrid = $derived(page.url.searchParams.get('hybrid') === '1');
	const variant = $derived(page.url.searchParams.get('roof-study'));
	const round = $derived(variant === 'audience' && page.url.searchParams.get('round') === '2' ? 2 : 1);
	const study = $derived(variant === 'parallel' || variant === 'keys' || variant === 'batch' || variant === 'refit' || variant === 'flight-record' || variant === 'deadline' || variant === 'rollout' || variant === 'audience' || variant === 'outage' || variant === 'receipts' || variant === '1' ? variant : undefined);
</script>

<svelte:head><title>Everything app · Scale Me to the Moon</title></svelte:head>
{#key `${size}:${hybrid}:${variant}`}<LaunchGrid {size} {hybrid} {study} {round} />{/key}
