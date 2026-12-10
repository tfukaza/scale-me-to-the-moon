<script lang="ts">
	let { rows }: { rows: readonly { label: string; value: string | number | null | undefined }[] } = $props();
</script>

<dl>
	{#each rows as row (row.label)}
		<div><dt>{row.label}</dt><dd>{row.value ?? '—'}</dd></div>
	{/each}
</dl>

<style>
	dl { margin: 10px 0; }
	div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; border-bottom: 1px solid var(--lunar-edge); padding: 7px 0; }
	dd { margin: 0; text-align: end; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; max-width: 36ch; }
	@media (max-width: 480px) { dd { max-width: 20ch; } }
</style>
