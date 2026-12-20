<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { MediaQuery } from 'svelte/reactivity';
	import type { Glyph } from '$lib/factory/pixel-glyphs';
	import TitleBar from './TitleBar.svelte';
	import { dragWindow } from './drag-window';

	let {
		title, icon, onclose, closeLabel = 'Close', key, remember = true, class: className = '',
		open, modal = false, size = 'standard', height, onclosed, titleControls, children, footer, ...rest
	}: Omit<HTMLAttributes<HTMLElement>, 'title' | 'children'> & {
		title: string;
		icon?: Glyph;
		/** The × button, and Escape or a press outside a dialog. A window without a natural close hides itself and offers a way back. */
		onclose: () => void;
		closeLabel?: string;
		/** Session key for the remembered position. Defaults to the title. */
		key?: string;
		/** False opens the window at its default position every time. */
		remember?: boolean;
		/** Given, the window is a dialog centred over the page that opens and closes with this flag. Left out, the
		 * caller places the window through `class` and shows it with an `{#if}`. */
		open?: boolean;
		/** A dialog that holds the page behind a dimmed backdrop until it is closed. */
		modal?: boolean;
		/** A dialog's width. */
		size?: 'standard' | 'wide';
		/** A dialog's fixed height, as a CSS length. Left out, the dialog is as tall as its contents. */
		height?: string;
		/** After a dialog has closed, e.g. to hand the focus back. */
		onclosed?: () => void;
		/** Extra controls in the title bar, before the × button. */
		titleControls?: Snippet;
		children?: Snippet;
		footer?: Snippet;
	} = $props();
	const titleId = $props.id();

	let dialog = $state<HTMLDialogElement>();
	let pressedOutside = false;
	let reopening = 0;
	// A small screen has no room beside a window: every dialog holds the page there.
	const narrow = new MediaQuery('(max-width: 680px)');
	$effect(() => {
		if (open === undefined || !dialog) return;
		const hold = modal || narrow.current;
		if (!open) {
			if (dialog.open) dialog.close();
			return;
		}
		const focus = dialog.contains(document.activeElement) ? document.activeElement : null;
		if (dialog.open && dialog.matches(':modal') !== hold) {
			reopening++;
			dialog.close();
		}
		if (!dialog.open) {
			if (hold) dialog.showModal();
			else dialog.show();
			if (focus instanceof HTMLElement) focus.focus({ preventScroll: true });
		}
	});
</script>

{#snippet frame()}
	<TitleBar id={titleId} {title} {icon} {onclose} {closeLabel} children={titleControls} />
	<div class="kit-body">{@render children?.()}</div>
	{#if footer}<footer class="kit-footer">{@render footer()}</footer>{/if}
{/snippet}

<!-- The one Windows 98 window: a panel the caller places, or with `open` a dialog centred over the page. -->
{#if open === undefined}
	<section
		{...rest}
		class={['window desktop-panel desktop-window kit-window', className]}
		aria-labelledby={titleId}
		{@attach dragWindow({ handle: '.kit-titlebar', key: () => key ?? title, remember })}
	>
		{@render frame()}
	</section>
{:else}
	<dialog
		{...rest}
		bind:this={dialog}
		class={['window desktop-panel desktop-window kit-window kit-dialog', className]}
		class:fixed-height={!!height}
		class:beside={!modal}
		style:--window-height={height}
		data-size={size}
		aria-labelledby={titleId}
		{@attach dragWindow({ handle: '.kit-titlebar', key: () => key ?? title, remember })}
		onclose={() => { if (reopening) reopening--; else onclosed?.(); }}
		oncancel={event => { event.preventDefault(); onclose(); }}
		onpointerdown={event => { pressedOutside = event.target === event.currentTarget; }}
		onclick={event => {
			if (pressedOutside && event.target === event.currentTarget) onclose();
			pressedOutside = false;
		}}
	>
		{@render frame()}
	</dialog>
{/if}

<style>
	.kit-window { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; min-width: 0; }
	.kit-body { min-height: 0; min-width: 0; padding: var(--ui-inset); overflow: auto; }
	.kit-footer {
		display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap;
		gap: var(--ui-gap); padding: var(--ui-gap) var(--ui-inset);
	}

	.kit-dialog {
		--window-width: 620px;
		--window-height: min(88dvh, calc(100dvh - 24px));
		width: min(var(--window-width), calc(100% - 24px));
		max-width: none;
		max-height: var(--window-height);
		overflow: hidden;
		border-radius: 0;
		color: var(--lunar-light);
		font: var(--game-reading);
	}
	.kit-dialog:not([open]) { display: none; }
	.kit-dialog[data-size='wide'] { --window-width: 810px; }
	.kit-dialog.fixed-height { height: var(--window-height); }
	.kit-dialog::backdrop { background: rgb(0 0 0 / 52%); }
	/* A dialog that does not hold the page is not in the top layer: centre it over the floor itself. */
	.kit-dialog.beside:not(:modal) { position: fixed; z-index: 8; inset: 0; margin: auto; height: fit-content; }
	.kit-dialog .kit-body { padding-block: 8px; overscroll-behavior: contain; }
	.kit-dialog .kit-body > :global(p) { margin-block: 4px 8px; }
	.kit-dialog .kit-body > :global(h3) { font-size: 15px; margin-block: 10px 4px; }
	.kit-dialog .kit-footer { background: var(--lunar-inset); }
	@media (max-width: 480px) {
		.kit-dialog { width: calc(100% - 16px); }
	}
</style>
