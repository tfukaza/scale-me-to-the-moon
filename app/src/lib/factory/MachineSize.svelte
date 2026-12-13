<script lang="ts">
	let { level, lease, options, change, capacity }: {
		level: number;
		lease: number;
		options?: readonly number[];
		change: (level: number) => void;
		capacity?: number;
	} = $props();
</script>

<div class="machine-size">
	{#if options}
		<div class="sizes" role="group" aria-label="Machine size">
			<span>Size</span>
			{#each options as size}
				<button type="button" aria-label={'Size ' + size} aria-pressed={size === level}
					onclick={() => { if (size !== level) change(size); }}>{size}</button>
			{/each}
		</div>
	{:else}
		<span>Size {level}</span>
	{/if}
	<div class="readings">
		{#if capacity !== undefined}<span>Rated capacity <strong>{capacity} req/s</strong></span>{/if}
		<span>Lease <strong>${lease}/hr</strong></span>
	</div>
</div>

<style>
	.machine-size, .sizes, .readings {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 5px;
	}
	.machine-size { justify-content: space-between; }
	.readings { gap: 10px; color: var(--lunar-muted); }
	.sizes button {
		min-width: 26px;
		min-height: 28px;
		padding: 2px 5px;
		border: 1px solid var(--lunar-edge);
		border-radius: 0;
		background: var(--lunar-inset);
		color: var(--lunar-light);
		font: inherit;
	}
	.sizes button:hover { border-color: var(--lunar-cyan); }
	.sizes button[aria-pressed='true'] {
		border-color: var(--lunar-sand);
		color: var(--lunar-sand);
		background: var(--lunar-raised);
	}
	strong { color: var(--lunar-light); }
</style>
