<script module lang="ts">
	export interface PickerItem {
		id: string;
		name: string;
		description?: string;
		/** Optional tab this item is listed under. */
		group?: string;
		/** A short tag in the card's corner, such as a count. */
		badge?: string;
		disabled?: boolean;
	}
</script>

<script lang="ts" generics="Item extends PickerItem">
	import type { Snippet } from 'svelte';
	import GameWindow from '../GameWindow.svelte';
	import type { Glyph } from '$lib/factory/pixel-glyphs';


	/**
	 * A gallery of thumbnail cards to choose one item from. Used by the
	 * floor's Buildings window; any list of placeable things fits.
	 */
	let { open, title, icon, items, thumb, onpick, dismiss, empty = 'Nothing to choose here yet.' }: {
		open: boolean;
		title: string;
		icon: Glyph;
		items: readonly Item[];
		thumb: Snippet<[Item]>;
		onpick: (item: Item) => void;
		dismiss: () => void;
		empty?: string;
	} = $props();

	const groups = $derived([...new Set(items.map(i => i.group).filter((g): g is string => !!g))]);
	let group = $state('');
	const shown = $derived(group ? items.filter(i => i.group === group) : items);
	let grid = $state<HTMLElement>();

	function step(e: KeyboardEvent) {
		const keys = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 0, ArrowUp: 0 } as Record<string, number>;
		if (!(e.key in keys) || !grid) return;
		const cards = [...grid.querySelectorAll<HTMLButtonElement>('button.card')];
		const at = cards.indexOf(document.activeElement as HTMLButtonElement);
		if (at < 0) return;
		const columns = Math.max(1, Math.round(grid.clientWidth / cards[0].offsetWidth));
		const delta = keys[e.key] || (e.key === 'ArrowDown' ? columns : -columns);
		cards[Math.max(0, Math.min(cards.length - 1, at + delta))]?.focus();
		e.preventDefault();
	}
</script>

<GameWindow {title} {icon} {open} {dismiss} size="wide" modeless>
	{#if groups.length > 1}
		<div class="tabs" role="tablist">
			{#each ['', ...groups] as g}
				<button role="tab" aria-selected={group === g} onclick={() => (group = g)}>{g || 'All'}</button>
			{/each}
		</div>
	{/if}
	{#if shown.length}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="grid" bind:this={grid} onkeydown={step}>
			{#each shown as item (item.id)}
				<button class="card" data-ui={'picker.' + item.id} disabled={item.disabled} onclick={() => onpick(item)}>
					<span class="art">{@render thumb(item)}</span>
					<span class="name">{item.name}</span>
					{#if item.description}<span class="about">{item.description}</span>{/if}
					{#if item.badge}<span class="badge">{item.badge}</span>{/if}
				</button>
			{/each}
		</div>
	{:else}
		<p class="empty">{empty}</p>
	{/if}
</GameWindow>

<style>
	.tabs { display: flex; gap: var(--ui-seam); margin-bottom: var(--ui-gap); }
	.tabs button[aria-selected='true'] { background: var(--desktop-title); color: white; }
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
		gap: var(--ui-gap);
	}
	.card {
		position: relative;
		display: grid;
		grid-template-rows: 128px auto auto;
		align-content: start;
		justify-items: center;
		gap: 2px;
		min-width: 0;
		padding: var(--ui-inset) 6px;
		text-align: center;
		cursor: pointer;
	}
	.art {
		display: grid;
		place-items: center;
		width: 100%;
		height: 128px;
		background: #1b2332;
		overflow: hidden;
	}
	.art :global(:is(canvas, img)) {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
		image-rendering: pixelated;
	}
	.name { font-weight: bold; }
	.about { font-size: 12px; color: var(--lunar-muted); line-height: 1.3; }
	.badge {
		position: absolute;
		top: 4px;
		right: 4px;
		padding: 0 4px;
		background: var(--desktop-paper);
		border: 1px solid #222;
		font-size: 12px;
	}
	.empty { margin: var(--ui-inset); }
</style>
