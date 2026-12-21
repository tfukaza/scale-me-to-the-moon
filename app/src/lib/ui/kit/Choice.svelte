<script lang="ts" generics="T extends string | number">
	import HelpTip from './HelpTip.svelte';
	import PixelIcon from './PixelIcon.svelte';
	import type { Glyph } from './pixel-glyphs';

	/** One choice among a few, as a row of keys with the chosen one pressed in. Each key's explanation is its tooltip. */
	let { label, options, value, onchange, columns, name }: {
		label: string;
		options: readonly { readonly id: T; readonly label: string; readonly icon?: Glyph; readonly help?: string }[];
		value: T | undefined;
		onchange: (id: T) => void;
		/** Keys in a row. Left out, they share one row. */
		columns?: number;
		/** Marks each key `name.<id>` for the coach. */
		name?: string;
	} = $props();
</script>

<div class="choice" role="group" aria-label={label} style:--columns={columns ?? options.length}>
	{#each options as option (option.id)}
		<HelpTip text={option.help ?? option.label}>
			{#snippet target(id)}
				<button type="button" aria-pressed={value === option.id} aria-describedby={id} data-ui={name && name + '.' + option.id}
					onclick={() => onchange(option.id)}>
					{#if option.icon}<PixelIcon name={option.icon} size={16} />{/if}<span>{option.label}</span>
				</button>
			{/snippet}
		</HelpTip>
	{/each}
</div>

<style>
	.choice { display: grid; grid-template-columns: repeat(var(--columns), minmax(0, 1fr)); gap: var(--ui-gap, 4px); width: 100%; }
	button { display: flex; align-items: center; justify-content: center; gap: 5px; width: 100%; min-width: 0; min-height: 30px; padding: 2px 4px; font: 13px 'Space Mono', monospace; }
	button span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	button[aria-pressed='true'] { background: var(--desktop-title); color: white; box-shadow: inset 1px 1px #0a0a0a, inset -1px -1px #fff; }
</style>
