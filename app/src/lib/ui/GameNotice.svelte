<script lang="ts">
	import PixelIcon from '../factory/PixelIcon.svelte';

	let { message }: { message?: string } = $props();
</script>

<div class="notice" data-game-notice role="status">
	{#if message}<div><PixelIcon name="Check" size={14} />{message}</div>{/if}
</div>

<style>
	.notice {
		position: absolute;
		inset-inline: 0;
		bottom: calc(100% + 8px);
		padding-inline: inherit;
		pointer-events: none;
	}
	.notice > div {
		display: flex;
		align-items: center;
		gap: 8px;
		width: fit-content;
		max-width: min(100%, 340px);
		padding: 8px 12px;
		background: var(--lunar-track);
		border: 1px solid var(--lunar-rim);
		font: var(--game-label);
		overflow-wrap: anywhere;
	}
	.notice :global(svg) { flex-shrink: 0; }
</style>
