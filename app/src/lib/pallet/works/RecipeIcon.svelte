<script lang="ts">
	import { engines, rockets, links } from './models.json';
	import { frames } from './parts.json';

	const pieces = {
		tank: frames[4][5],
		nozzle: frames[2][5],
		cone: frames[0][5],
		engine: engines[0],
		rocket: rockets[0][5],
		key: links[0],
	};
	let { kind }: { kind: keyof typeof pieces } = $props();
	const model = $derived(kind === 'engine' || kind === 'rocket' || kind === 'key');
	const rect = $derived(pieces[kind]);
</script>

<i
	aria-hidden="true"
	class:model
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
		background-image: url(/machines/pallet-models.png);
		background-size: calc(112 * var(--art-unit)) auto;
	}
</style>
