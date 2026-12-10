<script lang="ts">
	import { glyphPath, type Glyph } from './pixel-glyphs';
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
</script>

<svg
	class={className}
	width={size}
	height={size}
	viewBox="0 0 9 9"
	aria-hidden="true"
	style:--size={size + 'px'}
	style:color
	shape-rendering="crispEdges"
	focusable="false"
>
	<path d={glyphPath[name]} fill="currentColor" stroke="none" />
</svg>

<style>
	svg {
		flex: none;
		width: round(nearest, var(--size), var(--icon-step, 9px));
		height: round(nearest, var(--size), var(--icon-step, 9px));
	}
</style>
