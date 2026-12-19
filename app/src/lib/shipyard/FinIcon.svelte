<script lang="ts">
	import { pixelDensity } from '../factory/pixel-density';
	import { finArt, finFrame, type FinLoad } from './fin-cargo';

	let { load }: { load: FinLoad } = $props();
	const frame = $derived(finFrame(load));
</script>

<span
	class="fin"
	use:pixelDensity
	aria-hidden="true"
	style:background-image={'url(' + finArt + ')'}
	style:background-position={'calc(' +
		-frame[0] +
		' * var(--art-unit)) calc(' +
		-frame[1] +
		' * var(--art-unit))'}
></span>

<style>
	.fin {
		display: inline-block;
		width: calc(32 * var(--art-unit));
		height: calc(32 * var(--art-unit));
		flex: none;
		background-size: calc(128 * var(--art-unit)) calc(64 * var(--art-unit));
		image-rendering: pixelated;
	}
</style>
