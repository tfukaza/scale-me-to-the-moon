<script lang="ts">
	import type { Snippet } from 'svelte';
	import HelpTip from './HelpTip.svelte';
	import PixelIcon from './PixelIcon.svelte';
	import type { Glyph } from './pixel-glyphs';

	/** One number a player steps down or up: a caption, − and +, and the value between them. Its explanation is a tooltip. */
	let { label, value, icon, help, ondown, onup, down = true, up = true, name, children }: {
		label: string;
		/** The value as it reads, unit included. Left out, `children` draws it. */
		value?: string | number;
		icon?: Glyph;
		help?: string;
		ondown: () => void;
		onup: () => void;
		/** False when the value cannot go lower, or higher. */
		down?: boolean;
		up?: boolean;
		/** Marks the two keys `name.down` and `name.up` for the coach. */
		name?: string;
		children?: Snippet;
	} = $props();
</script>

<HelpTip text={help ?? label}>
	{#snippet target(id)}
		<div class="stepper" role="group" aria-label={label} aria-describedby={id}>
			<span class="caption">{#if icon}<PixelIcon name={icon} size={16} />{/if}{label}</span>
			<button type="button" aria-label={'Lower ' + label} data-ui={name && name + '.down'} disabled={!down} onclick={ondown}>−</button>
			<output>{#if children}{@render children()}{:else}{value}{/if}</output>
			<button type="button" aria-label={'Raise ' + label} data-ui={name && name + '.up'} disabled={!up} onclick={onup}>+</button>
		</div>
	{/snippet}
</HelpTip>

<style>
	.stepper { display: grid; grid-template-columns: minmax(0, 1fr) 30px 100px 30px; align-items: center; gap: var(--ui-gap, 4px); width: 100%; }
	.caption { display: flex; align-items: center; gap: 5px; min-width: 0; font: 13px 'Space Mono', monospace; }
	button { min-width: 0; height: 28px; padding: 0; font: bold 16px 'Space Mono', monospace; }
	output { display: grid; place-items: center; height: 28px; padding: 0 6px; font: bold 15px 'Space Mono', monospace; background: #fff; box-shadow: inset 1px 1px #0a0a0a, inset -1px -1px #dfdfdf; white-space: nowrap; }
</style>
