<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { AudienceRow } from './service';
	let { rows }: { rows: readonly (AudienceRow & { promise?: string })[] } = $props();
	const group = $props.id();
	const icons: Record<string, import('./pixel-glyphs').Glyph> = {
		Readers: 'BookOpen', Authors: 'Pencil', Merchants: 'Pencil', Shoppers: 'ShoppingBag', 'Link visitors': 'Link2', Creators: 'Film',
	};
</script>

<section aria-label="Public audience">
	<h3>Audience <small>All visits</small></h3>
	{#each rows as row (row.label)}
		<details name={group}>
			<summary>
				<PixelIcon name={icons[row.label] ?? 'Users'} size={15} />
				{row.label}
			</summary>
			<dl>
				<dt>Satisfaction</dt>
				<dd>{row.satisfaction === null ? 'No visits yet' : row.satisfaction + '%'}</dd>
				<dt>Visits</dt><dd>{row.visits.toLocaleString()}</dd>
				{#if row.promise}
					<dt>Expects</dt><dd>{row.promise}</dd>
				{/if}
			</dl>
		</details>
	{/each}
</section>

<style>
	section { margin: 8px 0 16px; border: 1px solid var(--lunar-edge); background: var(--lunar-inset); }
	h3, summary { display: flex; gap: 8px; align-items: center; padding: 0 10px; }
	h3 { margin: 10px 0; font: var(--game-reading); }
	small { margin-left: auto; font: var(--game-label); color: var(--lunar-muted); }
	details { border-top: 1px solid var(--lunar-edge); }
	summary { min-height: 44px; cursor: pointer; list-style: none; font: var(--game-label); }
	summary::-webkit-details-marker { display: none; }
	summary::after { content: '+'; margin-left: auto; }
	details[open] summary::after { content: '−'; }
	details[open] summary, summary:hover { background: var(--lunar-raised); color: var(--lunar-sand); }
	summary:focus-visible { outline: 2px solid var(--lunar-sand); outline-offset: -2px; }
	dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 10px; margin: 0; padding: 10px; font: var(--game-label); }
	dt { color: var(--lunar-muted); }
	dd { margin: 0; text-align: right; }
</style>
