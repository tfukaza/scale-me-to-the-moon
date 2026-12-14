<script lang="ts">
	import { drawFloorStill } from '../factory/floor-renderer';
	import { project } from '../factory/isometric';
	import { diagramFloor } from './diagram-floor';
	import type { StoryDiagram } from './guided-scripts';

	let { diagram }: { diagram: StoryDiagram } = $props();
	let layer: HTMLDivElement;
	let selected = $state(0);
	const routeLabel = (id: string) => diagram.routes[selected].labels?.[id];
	const floor = $derived(diagramFloor(diagram, selected));
	const view = $derived(floor.frame);
	$effect(() => {
		const controller = new AbortController();
		void drawFloorStill(layer, floor, controller.signal);
		return () => controller.abort();
	});
</script>

<div class="lesson-floor" role="img" aria-label={diagram.description} style:aspect-ratio={view.width + '/' + view.height}>
	<div class="layer" bind:this={layer}></div>
	{#each diagram.nodes as node}
		{@const point = project(node)}
		<span style:left={(point.x - view.left) / view.width * 100 + '%'}
			style:top={(point.y - view.top - 54) / view.height * 100 + '%'}>{routeLabel(node.id) ?? node.label}</span>
	{/each}
</div>
<div class="routes">
	{#each diagram.routes as route, i}
		<button class="secondary" aria-pressed={i === selected}
			aria-label={route.label + ' · destination ' + (route.labels?.[route.path.at(-1)!] ?? diagram.nodes.find(n => n.id === route.path.at(-1))?.label)}
			onclick={() => selected = i}>{route.label}</button>
	{/each}
</div>

<style>
	.lesson-floor {
		position: relative;
		background: var(--orbital-scene);
		border: 1px solid var(--lunar-edge);
	}
	.layer { position: absolute; inset: 0; }
	.layer :global(canvas) { display: block; width: 100%; height: 100%; image-rendering: pixelated; }
	span {
		position: absolute;
		transform: translate(-50%, -100%);
		font: var(--game-label);
		white-space: nowrap;
		background: var(--lunar-inset);
		color: var(--lunar-light);
		padding: 2px 5px;
	}
	.routes { display: flex; gap: 6px; margin: 6px 0 12px; }
	.routes button { flex: 1; }
	.routes button[aria-pressed=true] { border-color: var(--lunar-amber); color: var(--lunar-amber); }
</style>
