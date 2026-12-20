<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import type { Glyph } from '$lib/factory/pixel-glyphs';
	import TitleBar from './TitleBar.svelte';
	import { dragWindow } from './drag-window';

	let {
		title, icon, onclose, closeLabel = 'Close', key, remember = true, element = $bindable(), class: className = '',
		titleControls, children, footer, ...rest
	}: Omit<HTMLAttributes<HTMLElement>, 'title' | 'children'> & {
		title: string;
		icon?: Glyph;
		/** The × button. A window without a natural close hides itself and offers a way back. */
		onclose: () => void;
		closeLabel?: string;
		/** Session key for the remembered position. Defaults to the title. */
		key?: string;
		/** False opens the window at its default position every time. */
		remember?: boolean;
		element?: HTMLElement;
		/** Extra controls in the title bar, before the × button. */
		titleControls?: Snippet;
		children?: Snippet;
		footer?: Snippet;
	} = $props();
	const titleId = $props.id();
</script>

<!-- A non-modal Windows 98 window. Callers position it through `class`; use GameWindow for a dialog. -->
<section
	{...rest}
	bind:this={element}
	class={['window desktop-panel desktop-window kit-window', className]}
	aria-labelledby={titleId}
	{@attach dragWindow({ handle: '.kit-titlebar', key: () => key ?? title, remember })}
>
	<TitleBar id={titleId} {title} {icon} {onclose} {closeLabel} children={titleControls} />
	<div class="kit-body">{@render children?.()}</div>
	{#if footer}<footer class="kit-footer">{@render footer()}</footer>{/if}
</section>

<style>
	.kit-window { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; min-width: 0; }
	.kit-body { min-height: 0; min-width: 0; padding: var(--ui-inset); overflow: auto; }
	.kit-footer {
		display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap;
		gap: var(--ui-gap); padding: var(--ui-gap) var(--ui-inset); background: var(--lunar-inset);
	}
</style>
