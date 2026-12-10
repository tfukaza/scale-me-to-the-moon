<script lang="ts">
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

<label class="cache-lifetime">
	<span>Cache lifetime (TTL)</span>
	<select data-teach={teach} aria-label="Cache lifetime (TTL)" aria-describedby={helpId} {value} {disabled}
		onchange={event => change(Number(event.currentTarget.value))}>
		{#each values as seconds}
			<option value={seconds}>{cacheLifetimeLabel(seconds)}</option>
		{/each}
	</select>
	<small id={helpId}>{cacheLifetimeHelp}</small>
</label>

<style>
	.cache-lifetime { display: grid; gap: 5px; margin-block: 8px; }
	small { line-height: 1.4; }
</style>
