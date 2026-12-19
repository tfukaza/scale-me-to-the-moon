<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import type { Glyph } from '$lib/factory/pixel-glyphs';

	let { promise }: { promise: string } = $props();

	// The authored separators mark independent phrases. Keep every word and
	// unit intact, even when there is no familiar symbol for a phrase.
	function symbol(phrase: string): Glyph | undefined {
		if (/\$|\b(cr|credits?|rental)\b/i.test(phrase)) return 'Coins';
		if (/\d\s*(ms|s|min|hours?)\b/.test(phrase)) return 'Timer';
		if (/\b(origin|index|read|reads)\b/i.test(phrase)) return 'Database';
		if (/\b(saves?|edits?)\b/i.test(phrase)) return 'Pencil';
		if (/\b(trips?|scans?)\b/i.test(phrase)) return 'Route';
		if (/\b(receipts?|lists?|newest)\b/i.test(phrase)) return 'Receipt';
		if (/\/s\b/.test(phrase)) return 'Activity';
		return undefined;
	}
	const parts = $derived(promise.split(' · '));
</script>

<span class="strip">
	{#each parts as part}
		{@const icon = symbol(part)}
		<span class="item">
			{#if icon}<PixelIcon name={icon} size={18} color="var(--lunar-sand)" />{/if}
			{part}
		</span>
	{/each}
</span>

<style>
	.strip { display: flex; flex-wrap: wrap; gap: 3px 10px; }
	.item { display: inline-flex; gap: 4px; align-items: center; font: var(--game-label); }
</style>
