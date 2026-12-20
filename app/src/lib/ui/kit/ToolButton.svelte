<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import HelpTip from '../HelpTip.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { Glyph } from '$lib/factory/pixel-glyphs';

	/**
	 * One square toolbar key. Every key is exactly `--ui-tool-size` on both
	 * axes whatever it holds: an icon, or a thumbnail fitted inside the square.
	 */
	let { label, help, icon, thumb, pressed, danger = false, ...rest }: {
		/** Accessible name, also the hover label when `help` is absent. */
		label: string;
		help?: string;
		icon?: Glyph;
		/** Artwork drawn inside the square, contained without stretching. */
		thumb?: Snippet;
		pressed?: boolean;
		danger?: boolean;
	} & Omit<HTMLButtonAttributes, 'children'> = $props();
</script>

<HelpTip hold text={help ?? label}>
	{#snippet target(id)}
		<button type="button" class="tool-button" class:danger aria-label={label} aria-describedby={id}
			aria-pressed={pressed} {...rest}>
			{#if thumb}<span class="thumb">{@render thumb()}</span>{:else if icon}<PixelIcon name={icon} size={18} />{/if}
		</button>
	{/snippet}
</HelpTip>

<style>
	.tool-button {
		box-sizing: border-box;
		display: grid;
		place-items: center;
		flex: none;
		width: var(--ui-tool-size);
		height: var(--ui-tool-size);
		min-width: 0;
		min-height: 0;
		padding: 0;
		cursor: pointer;
	}
	.thumb {
		display: grid;
		place-items: center;
		width: calc(var(--ui-tool-size) - 2 * var(--ui-seam) - 4px);
		height: calc(var(--ui-tool-size) - 2 * var(--ui-seam) - 4px);
		overflow: hidden;
	}
	.thumb :global(:is(canvas, img)) {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
		image-rendering: pixelated;
	}
	.tool-button.danger:is(:hover, [aria-pressed='true']) { color: var(--lunar-coral); }
	@media not ((min-width: 960px) and (pointer: fine)) {
		/* Touch keeps a finger-sized square. */
		.tool-button { width: 44px; height: 44px; }
		.thumb { width: 36px; height: 36px; }
	}
</style>
