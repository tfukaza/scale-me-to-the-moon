<script lang="ts">
	import cells from './scenario-cells.json';
	import type { scenarioArt, scenarioMachine } from './scenario-art';

	let { id, machine }: {
		id: ReturnType<typeof scenarioArt>;
		machine: ReturnType<typeof scenarioMachine>;
	} = $props();
</script>

<span aria-hidden="true" data-art={id}>
	<i style:--col={cells[id][0]} style:--row={cells[id][1]}></i>
	<i style:--col={cells[machine][0]} style:--row={cells[machine][1]}></i>
</span>

<style>
	/* Each subject and host is baked once per size in lunar/bake-scenarios.mjs. */
	span {
		--width: calc(90 * var(--art-unit, 1px));
		--height: calc(105 * var(--art-unit, 1px));
		display: flex;
		align-self: stretch;
		align-items: center;
		justify-content: center;
		background: var(--orbital-scene);
		image-rendering: pixelated;
	}
	i {
		flex: none;
		width: var(--width);
		height: var(--height);
		overflow: hidden;
	}
	/* Translate the complete atlas by whole cells. Cropping with fractional
	   CSS background offsets can steal a physical pixel from one edge. */
	i::before {
		content: '';
		display: block;
		width: calc(8 * var(--width));
		height: calc(5 * var(--height));
		background: url('/lunar/scenarios-large.png') 0 0 / 100% 100% no-repeat;
		transform: translate(calc(-1 * var(--col) * var(--width)), calc(-1 * var(--row) * var(--height)));
	}
	@media (max-width: 680px), (min-height: 1240px) {
		span {
			--width: calc(48 * var(--art-unit, 1px));
			--height: calc(56 * var(--art-unit, 1px));
		}
		i::before { background-image: url('/lunar/scenarios.png'); }
	}
	@media (max-width: 680px) {
		span { flex-direction: column; }
	}
	@media (max-width: 360px) {
		span {
			--width: calc(36 * var(--art-unit, 1px));
			--height: calc(42 * var(--art-unit, 1px));
		}
		i::before { background-image: url('/lunar/scenarios-small.png'); }
	}
</style>
