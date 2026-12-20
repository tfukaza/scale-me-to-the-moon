<script lang="ts">
	import { tick } from 'svelte';
	import type { Cue } from './campaign-lessons';
	import { cuePosition, type CuePosition } from './cue-position';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { Glyph } from '$lib/factory/pixel-glyphs';

	let { cue, ready }: { cue: Cue; ready: boolean } = $props();
	const description = $props.id();
	let strip: HTMLDivElement;
	let control = $state<HTMLElement>();
	let inline = $state(false);
	let placement = $state<CuePosition>();
	let direction = $state('');

	// Mirror the highlighted tool even when the phone tray hides its label.
	function actionIcon(button: HTMLElement): Glyph {
		if (button.matches('[data-buildings]')) return 'Building';
		if (button.matches('[data-build], [data-increase], [data-ui^="picker."]')) return 'Plus';
		if (button.matches('[data-decrease]')) return 'Minus';
		if (button.matches('[data-foundation]')) return 'Pin';
		if (button.matches('[data-fiber]')) return 'Cable';
		if (button.matches('[data-remove]')) return 'Trash2';
		if (button.matches('[data-reset]')) return 'RotateCcw';
		if (button.matches('[data-settings]')) return 'Layers3';
		if (button.matches('.fitter .close')) return 'X';
		if (button.matches('.transport .finish')) return 'StepForward';
		if (button.matches('.transport .play')) return 'Play';
		if (button.matches('[data-delivery], [data-input]')) return 'Search';
		return 'Crosshair';
	}

	function controlsTop(controls: Element | null, bounds: Pick<DOMRect, "top">) {
		const label = controls?.previousElementSibling;
		return label?.matches('.machine') ? Math.min(bounds.top, label.getBoundingClientRect().top) : bounds.top;
	}

	// A building is chosen in the Buildings window: point at its card when
	// the window is open, otherwise at the Buildings key that opens it.
	// A closed window stays in the page; nothing inside it can be pointed at.
	function shown(selector: string, root: Element) {
		for (const el of root.querySelectorAll<HTMLElement>(selector))
			if (!el.closest('dialog:not([open])')) return el;
	}
	function find(root: Element, target: string) {
		const found = shown(target, root);
		if (found) return found;
		const type = /^\[data-build="?([\w-]+)"?\]$/.exec(target)?.[1];
		if (type === undefined) return undefined;
		return shown('[data-ui="picker.' + type + '"]:not(:disabled)', root) ?? shown('[data-buildings]', root);
	}
	$effect(() => {
		const root = strip.closest('main');
		const target = ready && cue.target;
		control = undefined;
		inline = false;
		placement = undefined;
		direction = '';
		if (!root || !target) return;
		let current: HTMLElement | undefined;
		let previous: string | null;
		const visibleBottom = (button: HTMLElement) =>
			button.closest('.transport, [data-build], [data-buildings], [data-fiber], [data-remove]')
				? innerHeight : root.getBoundingClientRect().bottom;
		const offscreen = (button: HTMLElement, box: DOMRect) => {
			const center = box.top + box.height / 2;
			return center < 0 ? '↑' : center > visibleBottom(button) ? '↓' : '';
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
			const button = find(root, target);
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
			// In compact layouts there is no free lane for a full-width
			// callout between machines. Use the existing reading area and
			// let the floor's focus marks point to the selected machine.
			const inHeader = !!button.closest('.brief.magnify') ||
				(button.matches('[data-pad]') && !!strip.closest('.console.compact'));
			inline = inHeader;
			if (inHeader) {
				placement = undefined;
				return;
			}
			const avoid: { left: number; right: number; top: number; bottom: number }[] = [];
			const toolbar = button.closest('.transport, nav');
			const controls = button.closest('.mounts');
			// A platform cell stands among its neighbours: keep the hint off the
			// whole platform and point in from beside it.
			const cells = button.matches('[data-roof-cell]')
				? [...(button.parentElement?.querySelectorAll('[data-roof-cell]') ?? [])].map(e => e.getBoundingClientRect()) : [];
			const platform = cells.length ? {
				left: Math.min(...cells.map(r => r.left)), right: Math.max(...cells.map(r => r.right)),
				top: Math.min(...cells.map(r => r.top)), bottom: Math.max(...cells.map(r => r.bottom)),
			} : undefined;
			const group = controls?.getBoundingClientRect() ?? platform ?? box;
			const panel = strip.getBoundingClientRect();
			const left = Math.max(8, Math.min(innerWidth - panel.width - 8, box.left + (box.width - panel.width) / 2));
			const edge = toolbar ? Math.min(box.top, root.getBoundingClientRect().bottom) : controlsTop(controls, group);
			let top = edge;
			// A machine's hit layers extend above its label. The same camera
			// bounds that receive a tap should also keep the hint off the roof.
			const obstacles = 'button, nav, .console, .mounts, .transport .row, [data-foundation] canvas, [data-sprite-target]';
			for (const el of root.querySelectorAll(obstacles)) {
				if (el === button || strip.contains(el)) continue;
				const bounds = el.getBoundingClientRect();
				if (bounds.width && bounds.height) {
					avoid.push(bounds);
					if (button.contains(el) && el.hasAttribute('data-sprite-target'))
						top = Math.min(top, bounds.top);
				}
				// The bottom row of dials can sit directly above Run or the
				// construction tray, especially after a landscape scroll.
				if (toolbar && el.matches('nav, .mounts') && bounds.height &&
					left < bounds.right && left + panel.width > bounds.left &&
					bounds.top < edge && edge - bounds.bottom < panel.height + 24)
					top = Math.min(top, controlsTop(el, bounds));
			}
			if (platform) avoid.push(platform);
			for (const w of document.querySelectorAll('.kit-window')) avoid.push(w.getBoundingClientRect());
			const anchor = { left: group.left, right: group.right, top: platform ? platform.top : top, bottom: group.bottom };
			placement = cuePosition(box, panel, { width: innerWidth, height: visibleBottom(button) }, avoid, anchor);
		};
		const resize = new ResizeObserver(update);
		for (const el of [root, strip, ...root.querySelectorAll('.console, .stage, .fitter, .transport')])
			resize.observe(el);
		// Changing tools can move or replace a button without resizing it.
		const changes = new MutationObserver((records) => {
			if (records.some((r) => !strip.contains(r.target))) update();
		});
		changes.observe(root, { subtree: true, childList: true, attributeFilter: ['class', 'style', 'hidden', 'aria-pressed'] });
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
	class="prompt desktop-panel" data-tool-cue
	class:floating={!!control && !inline}
	data-callout={control && !inline ? '' : undefined}
	data-side={control ? placement?.side : undefined}
	style:left={placement && placement.x + 'px'}
	style:top={placement && placement.y + 'px'}
	style:--pointer={placement && placement.pointer + 'px'}
	aria-live="polite"
	aria-atomic="true"
>
	{#if control}
		<button onclick={locate} title="Focus the highlighted control">
			<PixelIcon name={actionIcon(control)} size={18} color="var(--lunar-sand)" /><span id={description}>{cue.text}</span>
			{#if direction}<b aria-label="Show control">{direction}</b>{/if}
		</button>
	{:else}
		<span>{cue.text}</span>
	{/if}
</div>

<style>
	.prompt { margin: 0; }
	.prompt button,
	.prompt > span {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 7px;
		color: var(--lunar-sand);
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
		/* The balloon is the frame. A 98 button bevel inside it reads as a second border. */
		box-shadow: none;
		min-width: 0;
	}
	/* Shorter narration during a handoff must not move the platform. */
	:global(.compact .brief.watch) + .prompt > span {
		min-height: calc(2lh + 8px);
	}
	.floating {
		position: fixed;
		/* A cue can point into a window, so it sits above the window band (10–20). */
		z-index: 25;
		box-sizing: border-box;
		margin: 0;
		width: max-content;
		max-width: min(318px, calc(100vw - 16px));
	}
	.floating button {
		padding: 4px 7px; min-height: 34px;
		color: var(--lunar-light);
		font-size: 14px;
		/* Whole-pixel lines keep the border, and the pointer that shares it, on the pixel grid. */
		line-height: 19px;
	}
	/* In landscape the dock fills the strip above Run. The illuminated
	   button takes the label here and keeps its accessible description. */
	@media (max-height: 500px) {
		:global(.flight:has(.transport .play.resume[data-cue])) .floating {
			display: none;
		}
	}
	.prompt b {
		font-size: 20px;
		color: var(--lunar-light);
		margin-left: auto;
	}
	.prompt button:hover,
	.prompt button:focus-visible,
	.prompt :global(svg) {
		color: var(--lunar-sand);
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
	:global(main.flight button[data-cue]:not([data-pad], [data-pod], [data-foundation], [data-cut], [data-intake-pad])) {
		outline: var(--cue-outline, 2px dotted var(--lunar-sand));
		outline-offset: -2px;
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
