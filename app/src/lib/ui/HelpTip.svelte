<script lang="ts">
	import { onDestroy, type Snippet } from 'svelte';
	const defaultId = $props.id();
	let { label, triggerLabel, text, id = defaultId, hold = false, target }: {
		hold?: boolean;
		label?: string;
		triggerLabel?: string;
		text: string;
		id?: string;
		target?: Snippet<[string, () => void]>;
	} = $props();
	let trigger: HTMLSpanElement;
	let tooltip: HTMLSpanElement;
	let visible = $state(false);
	let pinned = false;
	let pointerInside = false;
	let leaveTimer: ReturnType<typeof setTimeout> | undefined;

	function position() {
		if (!tooltip?.matches(':popover-open') || !trigger) return;
		const anchor = trigger.getBoundingClientRect();
		const width = document.documentElement.clientWidth;
		const height = document.documentElement.clientHeight;
		const scroller = trigger.closest('.window-body');
		const bounds = scroller?.getBoundingClientRect();
		if (anchor.bottom <= (bounds?.top ?? 0) || anchor.top >= (bounds?.bottom ?? height)) {
			hide();
			return;
		}

		const tip = tooltip.getBoundingClientRect();
		const area = trigger.closest('[data-tool-group]')?.getBoundingClientRect() ?? anchor;
		const side = area.right + tip.width + 8 <= width ? area.right + 4
			: area.left - tip.width >= 8 ? area.left - tip.width - 4 : undefined;
		const left = side ?? Math.max(8, Math.min(anchor.left, width - tip.width - 8));
		let top = side !== undefined ? Math.max(8, Math.min(anchor.top, height - tip.height - 8))
			: area.top - tip.height < 8 && area.bottom + tip.height + 8 <= height ? area.bottom + 4
			: Math.max(8, area.top - tip.height - 4);
		// Keep the highlighted action readable when its cue shares the edge of the rack.
		if (hold) {
			for (const cue of trigger.closest('main')?.querySelectorAll('[data-tool-cue]') ?? []) {
				const box = cue.getBoundingClientRect();
				if (left < box.right && left + tip.width > box.left && top < box.bottom && top + tip.height > box.top &&
					box.top > tip.height + 8 && box.bottom <= area.top) top = box.top - tip.height - 4;
			}
		}
		tooltip.style.left = left + 'px';
		tooltip.style.top = top + 'px';
	}

	function show() {
		clearTimeout(leaveTimer);
		tooltip.showPopover();
		document.addEventListener('keydown', escape, true);
		position();
	}

	function toggle() {
		if (pinned) hide();
		else { pinned = true; show(); }
	}

	function escape(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !tooltip?.matches(':popover-open')) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		hide();
	}

	function hide() {
		clearTimeout(leaveTimer);
		pinned = false;
		tooltip?.hidePopover();
		document.removeEventListener('keydown', escape, true);
	}

	function scheduleHide() {
		clearTimeout(leaveTimer);
		leaveTimer = setTimeout(() => {
			if (!pinned && !pointerInside && !trigger?.querySelector(':focus-visible')) hide();
		}, 120);
	}

	// A long touch inspects a tool without selecting it. Leave short taps
	// and drags to the control, and let the popover dismiss on outside tap.
	function inspectOnHold(node: HTMLElement) {
		if (!hold) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let inspected = false;
		let x = 0, y = 0;
		const events = new AbortController();
		const options = { signal: events.signal, capture: true };
		const cancel = () => clearTimeout(timer);
		node.addEventListener('pointerdown', event => {
			cancel();
			inspected = false;
			if (!event.isPrimary || event.pointerType !== 'touch') return;
			x = event.clientX;
			y = event.clientY;
			timer = setTimeout(() => {
				inspected = pinned = true;
				show();
			}, 450);
		}, options);
		node.addEventListener('pointermove', event => {
			if (event.pointerType === 'touch' && Math.hypot(event.clientX - x, event.clientY - y) >= 6) {
				cancel();
				if (inspected) hide();
			}
		}, options);
		node.addEventListener('pointercancel', cancel, options);
		node.addEventListener('pointerup', cancel, options);
		node.addEventListener('click', event => {
			if (!inspected || !event.detail) return;
			inspected = false;
			event.preventDefault();
			event.stopPropagation();
			// The browser can light-dismiss on release outside the popover.
			pinned = true;
			show();
		}, options);
		return () => { cancel(); events.abort(); };
	}

	onDestroy(() => {
		clearTimeout(leaveTimer);
		if (typeof document !== 'undefined') document.removeEventListener('keydown', escape, true);
	});

	$effect(() => {
		if (!visible) return;
		const dialog = trigger.closest('dialog');
		const observer = new MutationObserver(() => {
			if (!dialog?.open) hide();
		});
		if (dialog) observer.observe(dialog, { attributeFilter: ['open'] });
		document.addEventListener('scroll', position, true);
		globalThis.addEventListener('resize', position);
		return () => {
			clearTimeout(leaveTimer);
			observer.disconnect();
			document.removeEventListener('scroll', position, true);
			globalThis.removeEventListener('resize', position);
		};
	});
</script>

<span class="help-tip" class:custom-target={!!target} role="group" bind:this={trigger} {@attach inspectOnHold}
	onfocusin={event => { if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) show(); }}
	onfocusout={scheduleHide}
	onpointerenter={event => {
		if (event.pointerType === 'touch') return;
		pointerInside = true;
		show();
	}}
	onpointerleave={() => {
		pointerInside = false;
		scheduleHide();
	}}>
	{#if target}
		{@render target(id, toggle)}
	{:else}
	<button type="button" class="help-trigger"
		aria-label={triggerLabel}
		aria-describedby={id}
		onclick={toggle}>{label}</button>
	{/if}
	<span role="tooltip" {id} popover="auto" bind:this={tooltip}
		ontoggle={event => {
			visible = event.currentTarget.matches(':popover-open');
			if (!visible) {
				pinned = false;
				pointerInside = false;
				document.removeEventListener('keydown', escape, true);
			}
		}}>{text}</span>
</span>

<style>
	.help-tip {
		display: inline-flex;
		max-width: 100%;
		vertical-align: middle;
	}
	.help-tip.custom-target { display: flex; min-width: 0; }
	.help-tip > .help-trigger {
		display: inline;
		background: transparent;
		box-shadow: none;
		color: inherit;
		border: 0;
		border-radius: 0;
		font: inherit;
		text-align: inherit;
		min-height: 0;
		padding: 0;
		cursor: help;
	}
	.help-trigger:hover { text-decoration: underline dotted; text-underline-offset: 3px; }
	.help-trigger:focus-visible { outline: 2px solid var(--lunar-cyan); outline-offset: 1px; }
	[popover] {
		position: fixed;
		inset: auto;
		margin: 0;
		box-sizing: border-box;
		width: max-content;
		max-width: min(260px, calc(100vw - 16px));
		padding: 4px 7px;
		border: 1px solid #111;
		background: var(--tooltip-paper);
		color: #000;
		font: 13px/1.4 var(--lunar-pixel);
		white-space: normal;
		overflow-wrap: anywhere;
	}
</style>
