<script lang="ts">
	import type { Snippet } from 'svelte';

	/** A fixed strip of toolbar keys pinned to one edge of the play area. */
	let { label, position = 'bottom-center', children, overlay, ...rest }: {
		label: string;
		position?: 'bottom-center' | 'bottom-left' | 'bottom-right';
		children: Snippet;
		/** Content anchored above the strip, such as the current tool's hint. */
		overlay?: Snippet;
		[key: `data-${string}`]: unknown;
	} = $props();
</script>

<nav class="toolbar desktop-panel game-keys" data-position={position} aria-label={label} data-tool-group {...rest}>
	{@render overlay?.()}
	{@render children()}
</nav>

<style>
	.toolbar {
		position: fixed;
		z-index: 4;
		bottom: 2px;
		display: flex;
		align-items: center;
		gap: var(--ui-seam);
		box-sizing: border-box;
		width: max-content;
		margin: 0;
		padding: 0;
		background: var(--lunar-panel);
	}
	[data-position='bottom-center'] { inset-inline: 0; margin-inline: auto; }
	[data-position='bottom-left'] { left: var(--desktop-gap); }
	[data-position='bottom-right'] { right: var(--desktop-gap); }
	@media (min-width: 960px) and (pointer: fine) {
		.toolbar { bottom: var(--ui-bar-inset); }
	}
	/* The center strip takes its own row once it meets either transport panel. */
	@media (max-width: 810px) {
		[data-position='bottom-center'] { bottom: 48px; padding: 2px; }
	}
</style>
