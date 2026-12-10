<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import MapView from '../factory/Map.svelte';
	let { map = $bindable(), floor, children }: {
		map?: MapView;
		floor: ComponentProps<typeof MapView>;
		children?: Snippet;
	} = $props();
</script>

<main class="workshop-floor">
	<section class="map-panel" aria-label="Factory floor">
		<MapView bind:this={map} {...floor} dockCamera fitBoard />
	</section>
	{@render children?.()}
</main>

<style>
	.workshop-floor, .map-panel { position: absolute; inset: 0; }
	.map-panel { padding-bottom: var(--dock-clearance, 76px); }
	.workshop-floor :global(.inspector) {
		position: absolute;
		inset: var(--hud-gap) var(--hud-gap) auto auto;
		width: min(340px, calc(100% - 2 * var(--hud-gap)));
		max-height: calc(100% - var(--dock-clearance, 76px) - 2 * var(--hud-gap));
		overflow: auto;
		padding: 12px;
	}
	.workshop-floor :global(.library) {
		position: absolute;
		inset: var(--hud-gap) auto auto var(--hud-gap);
		width: min(255px, calc(100% - 2 * var(--hud-gap)));
	}
</style>
