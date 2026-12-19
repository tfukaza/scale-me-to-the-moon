<script lang="ts">
	import { glyphPath, type Glyph } from './pixel-glyphs';
	import { iconLayers, iconSize, type ColorGlyph } from './pixel-icons';
	let {
		name,
		size = 16,
		color = 'currentColor',
		class: className = '',
	}: {
		name: Glyph;
		size?: number;
		color?: string;
		class?: string;
		'aria-hidden'?: string | boolean;
	} = $props();

	function inColor(glyph: Glyph): glyph is ColorGlyph {
		return glyph in iconLayers;
	}
	const layers = $derived(inColor(name) ? iconLayers[name] : undefined);
	const grid = $derived(layers ? iconSize : 9);
</script>

<svg
	class={className}
	class:inked={!!layers}
	width={size}
	height={size}
	viewBox="0 0 {grid} {grid}"
	aria-hidden="true"
	style:--size={size + 'px'}
	style:color
	shape-rendering="crispEdges"
	focusable="false"
>
	{#if layers}
		{#each layers as layer (layer.fill)}<path d={layer.d} fill={layer.fill} stroke="none" />{/each}
	{:else if !inColor(name)}
		<path d={glyphPath[name]} fill="currentColor" stroke="none" />
	{/if}
</svg>

<style>
	svg {
		flex: none;
		--step: var(--icon-step, 9px);
		width: round(nearest, var(--size), var(--step));
		height: round(nearest, var(--size), var(--step));
	}
	/* A sixteen-pixel face needs a sixteen-pixel pitch to land on whole device pixels. */
	.inked {
		--step: calc(var(--icon-step, 9px) * 16 / 9);
		width: max(var(--step), round(nearest, var(--size), var(--step)));
		height: max(var(--step), round(nearest, var(--size), var(--step)));
	}
</style>
