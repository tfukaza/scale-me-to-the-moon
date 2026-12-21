<script lang="ts">
	import cells from './scenario-cells.json';
	import { stageArt } from './scenario-art';

	let { id, tutorial = false }: { id: string; tutorial?: boolean } = $props();
	const cell = $derived(cells[stageArt(id)]);
</script>

<!-- Tutorials show the guide book; other stages show one 48 × 56 cell of the
     native-resolution scenario sheet. -->
{#if tutorial}
	<img class="thumb" src="/lunar/tutorial-book.png" width="48" height="56" alt="" />
{:else}
	<svg class="thumb" aria-hidden="true" width="48" height="56" viewBox={`${cell[0] * 48} ${cell[1] * 56} 48 56`}>
		<image width="384" height="280" href="/lunar/scenarios.png" />
	</svg>
{/if}

<style>
	.thumb { display: block; flex: none; image-rendering: pixelated; }
</style>
