<script lang="ts">
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import TutorialPrompt from '$lib/factory/TutorialPrompt.svelte';
	import type { TutorialAction, TutorialMessage } from '$lib/factory/tutorial-prompts';
	import { dismissOtherInspectors, trackInspector } from './window-stack';
	import GameButton from './GameButton.svelte';
	import type { Snippet } from 'svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { Glyph } from '$lib/factory/pixel-glyphs';
	import { dragWindow } from './kit/drag-window';

	let {
		dialog = $bindable(), body = $bindable(), open, title, subtitle, icon, titleTarget, titleHelp, monitorEvidence, result = false,
		size = 'standard', fillHeight = false, height, position = 'center', compactHeader = false, inspection = false, modeless = false, tone = 'neutral', closeLabel = 'Close',
		closeTarget, dismiss, onclose, backdropEffect, toolbar, children, footer, dismissOnBackdrop = true, dimBackdrop = true,
		frameBackdrop = false, floatingGuide = false, guide, guideAction = () => {}, remember = true,
	}: {
		dialog?: HTMLDialogElement;
		body?: HTMLDivElement;
		open?: boolean;
		title: string;
		subtitle?: string;
		icon: Glyph;
		titleTarget?: string;
		titleHelp?: string;
		monitorEvidence?: boolean;
		result?: boolean;
		size?: 'compact' | 'standard' | 'wide' | 'large';
		fillHeight?: boolean;
		height?: string;
		position?: 'center' | 'corner';
		compactHeader?: boolean;
		inspection?: boolean;
		/** Open without blocking the floor, but keep the regular window layout. */
		modeless?: boolean;
		tone?: 'neutral' | 'live' | 'success' | 'warning';
		closeLabel?: string;
		closeTarget?: string;
		dismiss: () => void;
		onclose?: () => void;
		backdropEffect?: Snippet;
		toolbar?: Snippet;
		children?: Snippet;
		footer?: Snippet;
		dismissOnBackdrop?: boolean;
		dimBackdrop?: boolean;
		frameBackdrop?: boolean;
		guide?: TutorialMessage | null;
		floatingGuide?: boolean;
		guideAction?: (action: TutorialAction) => void;
		/** False opens the window at its default position every time instead of where it was dragged. */
		remember?: boolean;
	} = $props();

	const titleId = $props.id();
	let pressedOutside = false;
	let internalCloses = 0;
	const narrow = new MediaQuery('(max-width: 680px)');
	$effect(() => {
		if (dialog && inspection) return trackInspector(dialog, dismiss);
	});
	$effect(() => {
		if (open === undefined || !dialog) return;
		const modal = !(inspection || modeless) || narrow.current;
		if (open) {
			const focus = dialog.contains(document.activeElement) ? document.activeElement : null;
			if (dialog.open && dialog.matches(':modal') !== modal) {
				internalCloses++;
				dialog.close();
			}
			if (!dialog.open) {
				if (inspection) dismissOtherInspectors(dialog);
				if (modal) dialog.showModal();
				else dialog.show();
				if (focus instanceof HTMLElement) focus.focus({ preventScroll: true });
			}
		} else if (dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	{@attach dragWindow({ handle: '.window-frame > .title-bar', key: () => icon + ':' + title, remember })}
	class="game-window window desktop-panel desktop-window" class:fill-height={fillHeight || !!height} class:clear-backdrop={!dimBackdrop}
	class:frame-backdrop={frameBackdrop} class:inspection class:modeless class:compact-header={compactHeader || inspection}
	style:--window-height={height}
	data-size={size}
	data-position={position}
	data-tone={tone}
	aria-labelledby={titleId}
	id={titleId + "-window"}
	onclose={() => { if (internalCloses) internalCloses--; else onclose?.(); }}
	onkeydown={event => {
		if (inspection && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); }
	}}
	oncancel={event => { event.preventDefault(); dismiss(); }}
	onpointerdown={event => { pressedOutside = event.target === event.currentTarget; }}
	onclick={event => {
		if (dismissOnBackdrop && pressedOutside && event.target === event.currentTarget) dismiss();
		pressedOutside = false;
	}}
>
	{@render backdropEffect?.()}
	<div class="window-frame" class:has-backdrop-effect={!!backdropEffect}>
		<header class="title-bar game-titlebar">
			<span class="emblem"><PixelIcon name={icon} size={18} /></span>
			<div class="window-caption">
				<h2 id={titleId} tabindex="-1" data-teach={titleTarget} data-monitor-evidence={monitorEvidence ? '' : undefined} data-benchmark-result={result ? '' : undefined}>
					{#if titleHelp}<HelpTip label={title} text={titleHelp} />{:else}{title}{/if}
				</h2>
				{#if subtitle}<p>{subtitle}</p>{/if}
			</div>
			<GameButton variant="quiet" class="window-close" data-teach={closeTarget} aria-label={closeLabel} title={closeLabel} onclick={dismiss}>
				<PixelIcon name="X" size={inspection || compactHeader ? 12 : 16} />
			</GameButton>
		</header>
		{#if toolbar}<div class="window-toolbar">{@render toolbar()}</div>{/if}
		<div class="window-body" bind:this={body}>
			{#if guide && open && !floatingGuide}<TutorialPrompt message={guide} act={guideAction} scope={'#' + titleId + '-window'} inline />{/if}
			{@render children?.()}
		</div>
		{#if footer}<footer>{@render footer()}</footer>{/if}
	</div>
	{#if guide && open && floatingGuide}
		<TutorialPrompt message={guide} act={guideAction} scope={'#' + titleId + '-window'} anchored reveal />
	{/if}
</dialog>

<style>
	.game-window {
		--window-gutter: var(--ui-inset);
		--window-width: 620px;
		--window-accent: var(--lunar-sand);
		box-sizing: border-box;
		width: min(var(--window-width), calc(100% - 24px));
		max-width: none;
		--window-height: min(88dvh, calc(100dvh - 24px));
		max-height: var(--window-height);
		overflow: hidden;
		color: var(--lunar-light);
		border-radius: 0;
		font: var(--game-reading);
		color-scheme: light;
	}
	.game-window.fill-height { height: var(--window-height); }
	.fill-height .window-frame { height: 100%; }
	.game-window[data-size='compact'] { --window-width: 420px; }
	.game-window[data-size='wide'] { --window-width: 810px; }
	.game-window[data-size='large'] { --window-width: 1040px; }
	.game-window[data-tone='live'] { --window-accent: var(--lunar-cyan); }
	.game-window[data-tone='success'] { --window-accent: var(--lunar-mint); }
	.game-window[data-tone='warning'] { --window-accent: var(--lunar-coral); }
	.game-window[data-position='corner'] {
		--window-width: 460px;
		z-index: 7;
		margin: 0;
		inset: auto max(12px, env(safe-area-inset-right)) calc(var(--dock-clearance, 0px) + 8px) auto;
	}
	.game-window::backdrop { background: rgb(0 0 0 / 52%); }
	.game-window[data-position='corner']::backdrop { background: rgb(0 0 0 / 35%); }
	.game-window.clear-backdrop::backdrop { background: transparent; }
	.window-frame {
		display: grid;
		grid-template-rows: auto auto minmax(0, 1fr) auto;
		max-height: inherit;
		min-width: 0;
	}
	.has-backdrop-effect { position: relative; z-index: 1; background: var(--lunar-panel); }
	header {
		grid-row: 1;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 6px;
	}
	.emblem {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		color: white;
	}
	h2 {
		margin: 0;
		font: 16px/1.2 var(--lunar-pixel);
		overflow-wrap: anywhere;
	}
	h2:focus { outline: none; }
	header p {
		margin: 0;
		color: white;
		font: 12px/1.3 var(--lunar-pixel);
	}
	:global(.game-window .window-close) {
		width: min(30px, var(--ui-key-height));
		height: min(28px, var(--ui-key-height));
	}
	.window-toolbar { grid-row: 2; padding: 4px var(--window-gutter); }
	.window-toolbar:has(:global([role='tablist'])) {
		padding-bottom: 0;
		background: var(--lunar-inset);
		border-bottom-color: var(--lunar-rim);
	}
	.window-body {
		grid-row: 3;
		min-height: 0;
		min-width: 0;
		margin: 0;
		padding: 8px var(--window-gutter);
		overflow: auto;
		overscroll-behavior: contain;
	}
	footer {
		grid-row: 4;
		margin: 0;
		font: inherit;
		color: inherit;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--ui-gap);
		flex-wrap: wrap;
		padding: var(--ui-gap) var(--window-gutter);
		background: var(--lunar-inset);
	}
	footer :global(.primary), footer :global(.secondary) { border-radius:0; }
	.inspection {
		position: fixed;
		z-index: 8;
		inset: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) auto auto;
		margin: 0;
		--window-width: 390px;
		--window-height: min(72dvh, calc(100dvh - var(--dock-clearance, 106px) - 24px));
	}
	/* A modeless window is not in the top layer: center it over the floor itself. */
	.modeless { position: fixed; z-index: 8; inset: 0; margin: auto; height: fit-content; }
	.inspection { font: var(--game-label); }
	.compact-header header { padding-block: 0; gap: 3px; }
	.compact-header h2 { font: 15px/1.25 var(--lunar-pixel); }
	.compact-header .emblem,
	.compact-header :global(.window-close) { width: 26px; height: 26px; }
	.inspection .window-body { padding: 6px var(--window-gutter); }
	.window-body > :global(p) { margin-block: 4px 8px; }
	.window-body > :global(h3) { font-size: 15px; margin-block: 10px 4px; }
	@media (max-width: 680px) {
		.inspection { inset: auto 8px calc(var(--dock-clearance, 0px) + max(8px, env(safe-area-inset-bottom))); margin-inline: auto; }
	}

	@media (max-width: 480px) {
		.game-window { width: calc(100% - 16px); }
		header { gap: 9px; }
	}
</style>
