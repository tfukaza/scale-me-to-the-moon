<script lang="ts">
	import { links, outlineRadius } from './models.json';
	import { cones, engines, rockets } from './model-art';
	import { frames } from './parts.json';

	let { kind, sample }: { kind: 'tank' | 'nozzle' | 'cone' | 'engine' | 'rocket' | 'key'; sample: number } = $props();
	const pieces = $derived({
		tank: frames[4][5],
		nozzle: frames[2][5],
		cone: cones[Math.floor(sample / engines.length)],
		engine: engines[sample % engines.length],
		rocket: rockets[sample][5],
		key: links[0],
	});
	const model = $derived(kind !== 'tank' && kind !== 'nozzle');
	const rect = $derived(pieces[kind]);
</script>

<i
	aria-hidden="true"
	class:model
	style:margin-block={kind === 'key' ? undefined : 'calc(-' + outlineRadius + ' * var(--art-unit))'}
	style:width={'calc(' + rect[2] + ' * var(--art-unit))'}
	style:height={'calc(' + rect[3] + ' * var(--art-unit))'}
	style:background-position={'calc(-' +
		rect[0] +
		' * var(--art-unit)) calc(-' +
		rect[1] +
		' * var(--art-unit))'}
></i>

<style>
	i {
		display: block;
		image-rendering: pixelated;
		background: url(/machines/pallet-parts.png) no-repeat;
		background-size: calc(128 * var(--art-unit)) auto;
	}
	.model {
		background-image: var(--recipe-sheet);
		background-size: calc(112 * var(--art-unit)) auto;
	}
</style>
