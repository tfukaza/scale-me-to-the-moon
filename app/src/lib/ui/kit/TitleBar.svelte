<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { Glyph } from '$lib/factory/pixel-glyphs';

	let {
		title = '', icon, onclose, closeLabel = 'Close', closeClass = '', level = 2, id, heading, children, class: className = '', ...rest
	}: Omit<HTMLAttributes<HTMLElement>, 'title' | 'children'> & {
		title?: string;
		icon?: Glyph;
		/** The × button. Every window has one. */
		onclose: () => void;
		closeLabel?: string;
		/** Extra class on the × button, for cues that point at it. */
		closeClass?: string;
		level?: 1 | 2 | 3;
		/** Id of the heading, for the window's aria-labelledby. */
		id?: string;
		/** Replaces the plain title text, e.g. with a toggle. */
		heading?: Snippet;
		/** Extra title-bar controls, placed before the × button. */
		children?: Snippet;
	} = $props();
</script>

<!-- A Windows 98 title bar: icon, title, controls, ×. Pair it with dragWindow on the window root. -->
<header {...rest} class={['title-bar game-titlebar kit-titlebar', className]}>
	{#if icon}<span class="kit-emblem"><PixelIcon name={icon} size={16} /></span>{/if}
	<svelte:element this={'h' + level} class="kit-title" {id}>{#if heading}{@render heading()}{:else}{title}{/if}</svelte:element>
	{@render children?.()}
	<button class={['window-close', closeClass]} aria-label={closeLabel} title={closeLabel} onclick={onclose}><PixelIcon name="X" size={14} /></button>
</header>

<style>
	.kit-titlebar { display: flex; align-items: center; gap: var(--ui-seam); min-width: 0; }
	.kit-emblem { display: grid; flex: none; place-items: center; width: 18px; height: 18px; color: white; }
	.kit-title {
		flex: 1;
		min-width: 0;
		margin: 0;
		color: inherit;
		font: 14px/1.2 var(--lunar-pixel);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.kit-titlebar .window-close {
		flex: none;
		width: 24px;
		min-width: 0;
		height: 22px;
		min-height: 0;
		padding: 0;
	}
</style>
