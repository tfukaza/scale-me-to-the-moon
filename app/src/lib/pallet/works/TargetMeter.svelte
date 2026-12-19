<script lang="ts">
	import type { Check } from './types';
	import { passes } from './playback';

	let { check, before }: { check: Check; before?: Check } = $props();
	const previous = $derived(before && !before.unmeasured && Number.isFinite(before.value) && before.value >= 0
		? before.value : undefined);
	const extent = $derived(Math.max(check.target, check.value, previous ?? 0));
	const slots = $derived(!check.unit && extent <= 12 && Number.isInteger(check.value) &&
		Number.isInteger(check.target) && (previous === undefined || Number.isInteger(previous)));
</script>

{#if !check.unmeasured && Number.isFinite(extent) && extent > 0 && check.target >= 0 && check.value >= 0}
	<span class="plot" aria-hidden="true">
		{#if previous !== undefined}
			<span class="track prior"><span style:width={100 * previous / extent + '%'}></span></span>
		{/if}
		<span class="track" class:met={passes(check)}>
			<span style:width={100 * check.value / extent + '%'}></span>
		</span>
		{#if slots}
			{#each Array(extent - 1) as _, i}
				<span class="gap" style:left={100 * (i + 1) / extent + '%'}></span>
			{/each}
		{/if}
		<span class="limit" style:left={100 * check.target / extent + '%'}></span>
	</span>
{/if}

<style>
	.plot { display: grid; gap: 2px; position: relative; margin: 6px 1px 4px; }
	.track { display: block; background: var(--lunar-track); height: 7px; }
	.track span { display: block; height: 100%; background: var(--lunar-coral); }
	.prior { height: 4px; }
	.prior span { background: var(--lunar-edge); }
	.met span { background: var(--lunar-mint); }
	.limit, .gap { position: absolute; inset-block: 0; width: 3px; margin-left: -1px; background: var(--lunar-panel); }
	.limit { inset-block: -3px; background: var(--lunar-light); }
</style>
