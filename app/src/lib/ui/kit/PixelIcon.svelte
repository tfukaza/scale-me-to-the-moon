<script lang="ts">
	import { glyphPath, type Glyph } from './pixel-glyphs';
	import { iconStrips } from './pixel-icon-motion';
	import { iconSize, type ColorGlyph } from './pixel-icons';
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
		return glyph in iconStrips;
	}
	const strip = $derived(inColor(name) ? iconStrips[name] : undefined);
	const grid = $derived(strip ? iconSize : 9);
</script>

<svg
	class={className}
	class:inked={!!strip}
	width={size}
	height={size}
	viewBox="0 0 {grid} {grid}"
	aria-hidden="true"
	style:--size={size + 'px'}
	style:color
	shape-rendering="crispEdges"
	focusable="false"
>
	{#if strip}
		<g class="strip" style:--frames={strip.frames}>
			{#each strip.layers as layer (layer.fill)}<path d={layer.d} fill={layer.fill} stroke="none" />{/each}
		</g>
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
		overflow: hidden;
		--step: calc(var(--icon-step, 9px) * 16 / 9);
		width: max(var(--step), round(nearest, var(--size), var(--step)));
		height: max(var(--step), round(nearest, var(--size), var(--step)));
	}
	/* The frames of a loop lie side by side. Stepping the strip one face width
	   at a time shows each in turn and lands back on the resting face. */
	@keyframes film {
		to { transform: translateX(calc(var(--frames) * -16px)); }
	}
	@media (prefers-reduced-motion: no-preference) {
		:global(:is(button, a, summary, [role='button'], [role='tab']):is(:hover, :focus-visible, [aria-pressed='true'], [aria-selected='true'], [aria-current], .chosen):not(:disabled)) .strip {
			animation: film calc(var(--frames) * 4 * var(--frame-duration, 33.333ms)) steps(var(--frames)) infinite;
		}
	}
</style>
