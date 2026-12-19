<script lang="ts">
	import cells from './scenario-cells.json';
	import type { scenarioArt, scenarioMachine } from './scenario-art';

	let { id, machine }: {
		id: ReturnType<typeof scenarioArt>;
		machine: ReturnType<typeof scenarioMachine>;
	} = $props();
</script>

<span aria-hidden="true" data-art={id}>
	<!-- Clip both subjects and the sky in one coordinate space. The overscan
	     keeps the sky behind tall cards when their descriptions wrap. -->
	<svg class="pair" viewBox="0 0 210 630">
		<image width="960" height="640" href="/orbital-sky.webp" />
		{#each [cells[id], cells[machine]] as [col, row], index}
			<svg x={index * 90} y="263" width="90" height="105" viewBox={`${col * 90} ${row * 105} 90 105`}>
				<image width="720" height="525" href="/lunar/scenarios-large.png" />
			</svg>
		{/each}
	</svg>
</span>

<style>
	span {
		--pitch: var(--art-unit, 1px);
		position: relative;
		overflow: hidden;
		width: calc(180 * var(--pitch));
		min-height: calc(105 * var(--pitch));
		display: flex;
		align-self: stretch;
		align-items: center;
		background: var(--lunar-inset);
	}
	.pair {
		position: absolute;
		display: block;
		width: calc(210 * var(--pitch));
		height: calc(630 * var(--pitch));
	}
	image { image-rendering: pixelated; }
	@media (max-width: 680px), (min-height: 1240px) {
		span {
			--pixel: var(--physical-pixel, 1px);
			--pitch: max(var(--pixel), round(nearest, var(--art-unit, 1px) / 2, var(--pixel)));
		}
	}
	@media (max-width: 680px) {
		span {
			width: calc(90 * var(--pitch));
			min-height: calc(210 * var(--pitch));
		}
		.pair svg { transform: translateY(-53px); }
		.pair svg:last-child { transform: translate(-90px, 52px); }
	}
</style>
