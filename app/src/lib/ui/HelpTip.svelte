<script lang="ts">
	import { onDestroy, type Snippet } from 'svelte';
	const defaultId = $props.id();
	let { label, text, id = defaultId, target }: {
		label?: string;
		text: string;
		id?: string;
		target?: Snippet<[string]>;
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
		const side = anchor.right + tip.width + 8 <= width ? anchor.right
			: anchor.left - tip.width >= 8 ? anchor.left - tip.width : undefined;
		const left = side ?? Math.max(8, Math.min(anchor.left, width - tip.width - 8));
		const top = side !== undefined ? Math.max(8, Math.min(anchor.top, height - tip.height - 8))
			: anchor.top - tip.height < 8 && anchor.bottom + tip.height + 8 <= height ? anchor.bottom
			: Math.max(8, anchor.top - tip.height);
		tooltip.style.left = left + 'px';
		tooltip.style.top = top + 'px';
	}

	function show() {
		clearTimeout(leaveTimer);
		tooltip.showPopover();
		position();
	}

	function hide() {
		clearTimeout(leaveTimer);
		pinned = false;
		tooltip?.hidePopover();
	}

	function scheduleHide() {
		clearTimeout(leaveTimer);
		leaveTimer = setTimeout(() => {
			if (!pinned && !pointerInside && !trigger?.querySelector(':focus-visible')) hide();
		}, 120);
	}

	onDestroy(() => clearTimeout(leaveTimer));

	$effect(() => {
		if (!visible) return;
		function escape(event: KeyboardEvent) {
			if (event.key !== 'Escape' || !tooltip?.matches(':popover-open')) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			hide();
		}
		const dialog = trigger.closest('dialog');
		const observer = new MutationObserver(() => {
			if (!dialog?.open) hide();
		});
		if (dialog) observer.observe(dialog, { attributeFilter: ['open'] });
		document.addEventListener('keydown', escape, true);
		document.addEventListener('scroll', position, true);
		globalThis.addEventListener('resize', position);
		return () => {
			clearTimeout(leaveTimer);
			observer.disconnect();
			document.removeEventListener('keydown', escape, true);
			document.removeEventListener('scroll', position, true);
			globalThis.removeEventListener('resize', position);
		};
	});
</script>

<span class="help-tip" class:custom-target={!!target} role="group" bind:this={trigger}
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
		{@render target(id)}
	{:else}
	<button type="button" class="help-trigger"
		aria-describedby={id}
		onclick={() => {
			if (pinned) hide();
			else { pinned = true; show(); }
		}}>{label}</button>
	{/if}
	<span role="tooltip" {id} popover="auto" bind:this={tooltip}
		ontoggle={event => {
			visible = event.currentTarget.matches(':popover-open');
			if (!visible) { pinned = false; pointerInside = false; }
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
		padding: 7px 9px;
		border: 1px solid var(--lunar-rim);
		background: var(--lunar-night);
		color: var(--lunar-light);
		font: 13px/1.4 var(--lunar-pixel);
		white-space: normal;
		overflow-wrap: anywhere;
	}
</style>
