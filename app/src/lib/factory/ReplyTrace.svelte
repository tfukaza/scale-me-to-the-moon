<script lang="ts">
	import PixelIcon from './PixelIcon.svelte';
	import type { Trace } from './workload';
	let { trace }: { trace: Trace } = $props();
</script>

{#if trace.replies?.length}
	<strong>Return path</strong>
	<ol aria-label="Return path">
		{#each trace.replies as hop}
			<li class:lost={hop.lost}>
				<span class="hop">{hop.from} <PixelIcon name="ArrowRight" size={12} /> {hop.to}</span>
				<span class="delivery"><PixelIcon name={hop.lost ? 'X' : 'Check'} size={12} /> {hop.lost ? 'Lost' : 'Received'} <time>+{Math.round(hop.at - trace.start)} ms</time></span>
			</li>
		{/each}
	</ol>
{/if}

<style>
	ol { display:grid; gap:4px; margin:4px 0 8px; padding:0; list-style:none; }
	li, .hop, .delivery { display:flex; align-items:center; flex-wrap:wrap; gap:4px; }
	li { justify-content:space-between; padding:5px 7px; border:1px solid var(--edge); overflow-wrap:anywhere; font-size:12px; }
	.lost { border-color:#ac7159; background:#402d27; color:#ffbf9c; }
	.delivery time { margin-left:3px; font-family:var(--mono); }
</style>
