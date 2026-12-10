<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { AudienceRow } from './service';
	let { rows }: { rows: AudienceRow[] } = $props();
	const icons: Record<string, import('./pixel-glyphs').Glyph> = {
		Readers: 'BookOpen', Authors: 'Pencil', Shoppers: 'ShoppingBag', 'Link visitors': 'Link2', Creators: 'Film',
	};
</script>

<table aria-label="Public audience">
	<thead><tr><th>Audience</th><th>Visits</th><th>Satisfied</th></tr></thead>
	<tbody>{#each rows as row (row.label)}
		{@const Icon = icons[row.label] ?? 'BookOpen'}
		<tr>
			<th scope="row"><span><PixelIcon name={Icon} size={13} />{row.label}</span></th>
			<td>{row.visits.toLocaleString()}</td>
			<td>
				<div class="rating">
					<span>{row.satisfaction === null ? '—' : row.satisfaction + '%'}</span>
					<i aria-hidden="true"><b class:low={row.satisfaction !== null && row.satisfaction < 60}
						style:width={(row.satisfaction ?? 0) + '%'}></b></i>
				</div>
			</td>
		</tr>
	{/each}</tbody>
</table>

<style>
	table { width: 100%; border-collapse: collapse; margin: 0 0 8px; font: 12px var(--body); }
	th, td { text-align: right; padding: 6px 0 6px 5px; font-weight: 450; }
	th:first-child { text-align: left; padding-left: 0; }
	thead th { color: var(--lunar-muted); font-size: 11px; }
	tbody tr { border-top: 1px solid var(--lunar-edge); }
	tbody th span { display: inline-flex; align-items: center; gap: 6px; }
	tbody :global(svg) { color: var(--lunar-muted); }
	td { font: 11px var(--mono); }
	.rating { display: grid; justify-items: end; gap: 3px; }
	i { display: block; width: 45px; height: 4px; background: var(--lunar-track); }
	b { display: block; height: 100%; background: var(--lunar-muted); }
	b.low { background: #e4a57e; }
</style>
