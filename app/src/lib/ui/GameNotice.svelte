<script lang="ts">
	let { message }: { message?: string } = $props();
</script>

<div class="notice" data-dock-overlay role="status" hidden={!message}>{message || ''}</div>

<style>
	.notice {
		width: fit-content;
		max-width: 100%;
		box-sizing: border-box;
		padding: 6px 9px;
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-rim);
		font: var(--game-label);
		overflow-wrap: anywhere;
	}
</style>
