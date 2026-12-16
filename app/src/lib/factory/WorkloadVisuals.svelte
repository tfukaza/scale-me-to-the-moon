<script lang="ts">
	import type { RunVisual } from '../game/model-run';
	import PixelIcon from './PixelIcon.svelte';
	import type { Glyph } from './pixel-glyphs';
	let { items, paused = false, inspect }: {
		items: readonly (RunVisual & { target?: string; portrait?: Glyph })[];
		paused?: boolean;
		inspect?: (target: string) => void;
	} = $props();
</script>

{#if items.length}
	<div class="conditions" class:paused aria-label="Workload state">
		{#each items as item (item.label)}
			<article class:good={item.status === 'good'} class:waiting={item.status === 'waiting'} class:missed={item.status === 'missed'}>
				<strong>{#if item.portrait}<span class="portrait" aria-hidden="true"><PixelIcon name={item.portrait} /></span>{/if}{item.label}</strong>
				{#if item.tiles?.length}
					<div class="tiles" aria-hidden="true">
						{#each item.tiles as tile}<span>{tile}</span>{/each}
					</div>
				{/if}
				{#if item.transfers !== undefined}
					<div class="link" aria-hidden="true">
						{#if item.transfers > 0}{#key item.transfers}<i></i>{/key}{/if}
					</div>
				{/if}
				<small>{item.detail}</small>
				{#if item.target && inspect}
					{@const target = item.target}
					<button onclick={() => inspect?.(target)}>Trace {item.label}</button>
				{/if}
			</article>
		{/each}
	</div>
{/if}

<style>
	.conditions { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%, 145px),1fr)); gap:6px; }
	article { min-width:0; display:grid; align-content:start; gap:4px; padding:6px 8px; border:1px solid var(--lunar-rim,#384050); border-left:3px solid var(--lunar-rim,#657083); background:var(--lunar-raised,#242930); }
	article.good { border-left-color:var(--green,#8fad8a); }
	article.waiting { border-left-color:var(--orange,#ddaf72); }
	article.missed { border-left-color:var(--red,#e08176); }
	strong, small { overflow-wrap:anywhere; }
	.portrait { display:inline-grid; place-items:center; width:1.45em; height:1.45em; margin-right:5px; border:1px solid currentColor; background:var(--lunar-track,#303846); font:11px var(--mono); }
	.tiles { display:flex; flex-wrap:wrap; gap:2px; color:var(--ink,#ddd); font:10px var(--mono); }
	.tiles span { padding:1px 3px; min-width:8px; min-height:9px; background:var(--lunar-inset,#16191f); border:1px solid currentColor; animation:arrive calc(6 * var(--frame-duration)) steps(3); }
	.link { height:7px; position:relative; overflow:hidden; background:var(--lunar-inset,#16191f); }
	.link i { position:absolute; width:7px; inset:1px 0 1px auto; background:var(--lunar-accent,#9cb1c6); animation:cross calc(6 * var(--frame-duration)) steps(6); }
	.paused .tiles span { animation:none; }
	.paused .link i { animation-play-state:paused; }
	button { justify-self:start; font:11px var(--mono); }
	@keyframes arrive { from { transform:translateY(-4px); opacity:.4; } }
	@keyframes cross { from { right:calc(100% - 7px); } }
	@media(prefers-reduced-motion:reduce) { .tiles span, .link i { animation:none; } }
</style>
