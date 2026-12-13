<script lang="ts">
	import HelpTip from '$lib/ui/HelpTip.svelte';
	import { cacheLifetimeHelp, cacheLifetimeLabel, cacheLifetimes } from './cache-policy';
	let {
		value, change, options = cacheLifetimes, disabled = false, teach,
	}: {
		value: number;
		change: (seconds: number) => void;
		options?: readonly number[];
		disabled?: boolean;
		teach?: string;
	} = $props();
	const helpId = $props.id();
	const values = $derived(options.includes(value) ? options : [...options, value].sort((a, b) => a - b));
</script>

<div class="cache-lifetime">
	<HelpTip label="Cache lifetime (TTL)" id={helpId} text={cacheLifetimeHelp} />
	<select data-teach={teach} aria-label="Cache lifetime (TTL)" aria-describedby={helpId} {value} {disabled}
		onchange={event => change(Number(event.currentTarget.value))}>
		{#each values as seconds}
			<option value={seconds}>{cacheLifetimeLabel(seconds)}</option>
		{/each}
	</select>
</div>

<style>
	.cache-lifetime { display: grid; gap: 3px; margin-block: 6px; justify-items: start; }
</style>
