<script lang="ts">
	import { tick } from 'svelte';
	import type { Cue } from './tutorial';
	import { cuePosition, type CuePosition } from './cue-position';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';

	let { cue, ready }: { cue: Cue; ready: boolean } = $props();
	const description = $props.id();
	let strip: HTMLDivElement;
	let control = $state<HTMLElement>();
	let placement = $state<CuePosition>();
	let direction = $state('');

	$effect(() => {
		const root = strip.closest('main');
		const target = ready && cue.target;
		control = undefined;
		placement = undefined;
		direction = '';
		if (!root || !target) return;
		let current: HTMLElement | undefined;
		let previous: string | null;
		const offscreen = (button: HTMLElement, box: DOMRect) => {
			const dock = button.closest('.transport, [data-stock], [data-build], [data-fiber], [data-remove]');
			const bottom = dock ? innerHeight : root.getBoundingClientRect().bottom;
			const center = box.top + box.height / 2;
			return center < 0 ? '↑' : center > bottom ? '↓' : '';
		};
		const unmark = () => {
			if (!current) return;
			current.removeAttribute('data-cue');
			if (previous) current.setAttribute('aria-describedby', previous);
			else current.removeAttribute('aria-describedby');
			resize.unobserve(current);
			current = undefined;
		};
		const update = () => {
			const button = root.querySelector<HTMLElement>(target) ?? undefined;
			if (current !== button) {
				unmark();
				control = current = button;
				if (!button) return;
				previous = button.getAttribute('aria-describedby');
				button.setAttribute('aria-describedby', previous ? previous + ' ' + description : description);
				button.setAttribute('data-cue', '');
				resize.observe(button);
				// Wait for a newly opened panel to settle and scroll itself into
				// view. Reveal this step once, then leave scrolling to the player.
				void tick().then(() => {
					if (current === button && offscreen(button, button.getBoundingClientRect()))
						button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
				});
			}
			if (!button) return;
			const box = button.getBoundingClientRect();
			direction = offscreen(button, box);
			const avoid = [];
			const obstacles = 'button, nav, .console, .transport .row, [data-stock], [data-foundation] canvas';
			for (const el of root.querySelectorAll(obstacles)) {
				if (el === button || strip.contains(el)) continue;
				const bounds = el.getBoundingClientRect();
				if (bounds.width && bounds.height) avoid.push(bounds);
			}
			placement = cuePosition(box, strip.getBoundingClientRect(), { width: innerWidth, height: innerHeight }, avoid);
		};
		const resize = new ResizeObserver(update);
		for (const el of [root, strip, ...root.querySelectorAll('.console, .stage, .fitter, .transport')])
			resize.observe(el);
		// Changing tools can move or replace a button without resizing it.
		const changes = new MutationObserver((records) => {
			if (records.some((r) => !strip.contains(r.target))) update();
		});
		changes.observe(root, { subtree: true, childList: true, attributeFilter: ['class', 'style', 'hidden'] });
		window.addEventListener('scroll', update, true);
		window.addEventListener('resize', update);
		update();
		return () => {
			unmark();
			changes.disconnect();
			resize.disconnect();
			window.removeEventListener('scroll', update, true);
			window.removeEventListener('resize', update);
		};
	});
	function locate() {
		control?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		control?.focus({ preventScroll: true });
	}
</script>

<div
	bind:this={strip}
	class="prompt"
	class:floating={!!control}
	data-side={control ? placement?.side : undefined}
	style:left={placement && placement.x + 'px'}
	style:top={placement && placement.y + 'px'}
	style:--pointer={placement && placement.pointer + 'px'}
	aria-live="polite"
	aria-atomic="true"
>
	{#if control}
		<button onclick={locate} title="Focus the highlighted control">
			<PixelIcon name="Crosshair" size={16} /><span id={description}>{cue.text}</span>
			{#if direction}<b aria-label="Show control">{direction}</b>{/if}
		</button>
	{:else}
		<span>{cue.text}</span>
	{/if}
</div>

<style>
	.prompt {
		border-top: 1px solid var(--lunar-rim);
		margin-top: 3px;
	}
	.prompt button,
	.prompt > span {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 7px;
		color: var(--lunar-mint);
		background: transparent;
		padding: 6px 2px 2px;
		width: 100%;
		font: var(--game-reading);
		line-height: 1.4;
		text-align: left;
		border: none;
	}
	.prompt button {
		cursor: pointer;
	}
	.floating {
		position: fixed;
		z-index: 6;
		box-sizing: border-box;
		margin: 0;
		width: max-content;
		max-width: min(318px, calc(100vw - 16px));
		border: 1px solid var(--lunar-mint);
		background: var(--lunar-panel);
	}
	.floating button {
		padding: 8px 10px;
		color: var(--lunar-light);
		font-size: 14px;
		line-height: 1.35;
	}
	.floating::before {
		content: '';
		position: absolute;
		border: 7px solid transparent;
		pointer-events: none;
	}
	[data-side='below']::before,
	[data-side='above']::before {
		left: calc(var(--pointer) - 8px);
	}
	[data-side='left']::before,
	[data-side='right']::before {
		top: calc(var(--pointer) - 8px);
	}
	[data-side='below']::before {
		bottom: 100%;
		border-bottom-color: var(--lunar-mint);
	}
	[data-side='above']::before {
		top: 100%;
		border-top-color: var(--lunar-mint);
	}
	[data-side='left']::before {
		left: 100%;
		border-left-color: var(--lunar-mint);
	}
	[data-side='right']::before {
		right: 100%;
		border-right-color: var(--lunar-mint);
	}
	.prompt b {
		font-size: 20px;
		color: var(--lunar-light);
		margin-left: auto;
	}
	.prompt button:hover,
	.prompt button:focus-visible,
	.prompt :global(svg) {
		color: var(--lunar-mint);
	}
	.prompt :global(svg) {
		flex: none;
	}
	:global(main.flight button[data-cue]) {
		/* Leave room for a wrapped line as the direction arrow changes. */
		scroll-margin-block: 28px;
	}
	/* The floor draws its own orthographic marks. Keep the dashed focus
	   treatment on toolbar buttons and menus. */
	:global(main.flight button[data-cue]:not([data-pad], [data-pod], [data-foundation], [data-cut], [data-module-pad], [data-reply], [data-core-pad], [data-intake-pad])) {
		outline: var(--cue-outline, 2px dashed var(--lunar-mint));
		outline-offset: 1px;
	}
	:global(main.flight button[data-cue]:focus-visible) {
		--cue-outline: 3px solid var(--lunar-light);
	}
	@media (max-width: 740px) {
		.prompt button,
		.prompt > span {
			font-size: 13px;
		}
	}
</style>
