<script lang="ts">
	import HelpTip from './HelpTip.svelte';
	import PixelIcon from './PixelIcon.svelte';
	import type { Glyph } from './pixel-glyphs';

	/**
	 * One fact of a window as a tile: a picture, a number with its unit and a one-word caption, with an optional bar
	 * for a share of a whole. Its explanation is the tile's tooltip.
	 */
	let { icon, label, value, unit, bar, tone, wide = false, help }: {
		icon?: Glyph;
		/** The caption under the number. */
		label: string;
		value: string | number;
		unit?: string;
		/** A share from 0 to 1, drawn as a bar under the number. */
		bar?: number;
		tone?: 'ok' | 'warn' | 'bad';
		/** Takes twice a tile's share of the row, for a name rather than a number. */
		wide?: boolean;
		help?: string;
	} = $props();
</script>

<span class="slot" class:wide>
<HelpTip text={help ?? label}>
	{#snippet target(id)}
		<div class="stat" data-tone={tone} aria-describedby={id}>
			<span class="figure">
				{#if icon}<PixelIcon name={icon} size={18} />{/if}
				<strong>{value}</strong>{#if unit}<small>{unit}</small>{/if}
			</span>
			{#if bar !== undefined}<span class="bar" aria-hidden="true"><i style:width={Math.round(Math.max(0, Math.min(1, bar)) * 100) + '%'}></i></span>{/if}
			<span class="caption">{label}</span>
		</div>
	{/snippet}
</HelpTip>
</span>

<style>
	.slot { display: flex; flex: 1; min-width: 0; }
	.slot.wide { flex: 2.4; }
	.slot > :global(.help-tip) { flex: 1; }
	.stat {
		display: grid; gap: 2px; align-content: center; justify-items: center; flex: 1; min-width: 0; width: 100%; padding: 5px 4px 4px;
		background: var(--lunar-inset); box-shadow: inset 1px 1px #808080, inset -1px -1px #fff;
	}
	.figure { display: flex; align-items: baseline; justify-content: center; gap: 3px; max-width: 100%; white-space: nowrap; }
	.figure :global(svg) { align-self: center; }
	strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; font: bold 16px 'Space Mono', monospace; }
	small { font: 12px 'Space Mono', monospace; opacity: 0.75; }
	.caption { font: 12px 'Space Mono', monospace; opacity: 0.75; }
	.bar { display: block; width: 100%; height: 5px; background: #fff; box-shadow: inset 1px 1px #808080; }
	.bar i { display: block; height: 100%; background: #2e9e5b; }
	.stat[data-tone='warn'] .bar i { background: #d98a1f; }
	.stat[data-tone='bad'] .bar i { background: #d64545; }
	.stat[data-tone='bad'] strong { color: #b32d2d; }
</style>
