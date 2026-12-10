<script lang="ts">
	import type { Offer } from './topology';
	import PixelIcon from './PixelIcon.svelte';
	let { offer }: { offer: Offer } = $props();
	const popular = $derived(Math.round(100 * offer.hot));
</script>

<figure class="distribution">
	<figcaption>Expected traffic per 100 reads</figcaption>
	<div class="flow">
		<div class="dest"><PixelIcon name="FileText"/><span>One featured item</span></div>
		<div class="lane"><i style:width={popular + '%'}></i><strong>{popular}</strong></div>
		<div class="dest"><PixelIcon name="Layers3"/><span>{offer.keys.toLocaleString()} other items</span></div>
		<div class="lane rest"><i style:width={100 - popular + '%'}></i><strong>{100 - popular}</strong></div>
	</div>
</figure>

<style>
	.distribution { padding:10px 12px; margin:10px 0; border:1px solid var(--lunar-edge); background:var(--lunar-inset); }
	figcaption { font:600 16px var(--lunar-pixel); color:var(--lunar-light); margin-bottom:9px; }
	.flow { display:grid; grid-template-columns:auto minmax(0,1fr); align-items:center; gap:7px 12px; }
	.dest { display:flex; align-items:center; gap:6px; color:var(--lunar-text); font:12px var(--body); }
	.lane { position:relative; height:18px; margin-right:24px; display:flex; align-items:center; background:var(--lunar-panel); }
	.lane i { height:9px; background:var(--lunar-sand); flex:none; }
	.rest i { background:repeating-linear-gradient(90deg,var(--lunar-stone) 0 4px,var(--lunar-edge) 4px 5px); }
	.lane strong { padding-left:4px; font:600 14px var(--lunar-pixel); color:var(--lunar-light); }
</style>
