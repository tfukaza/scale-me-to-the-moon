<script lang="ts">
	import PixelIcon from './PixelIcon.svelte';
	let { met, pending = false, label }: { met: boolean; pending?: boolean; label?: string } = $props();
	const status = $derived(label ?? (pending ? 'In progress' : met ? 'Target met' : 'Target missed'));
</script>

<span class="status" class:missed={!met && !pending} class:pending role="img" aria-label={status} title={status}>
	<PixelIcon name={pending ? 'Timer' : met ? 'Check' : 'X'} size={14} />
</span>

<style>
	.status { display:inline-flex; align-items:center; justify-content:center; flex:none; width:17px; height:17px; color:var(--lunar-mint); }
	.status.missed { color:var(--lunar-coral); }
	.status.pending { color:var(--lunar-cyan); }
	.status :global(svg) { width:14px; height:14px; }
</style>
