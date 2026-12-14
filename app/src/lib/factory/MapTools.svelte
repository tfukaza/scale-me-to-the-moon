<script lang="ts">
	import MachineBadge from '$lib/factory/MachineBadge.svelte';
	import type MapView from './Map.svelte';
	let {
		map,
		editable,
		paletteOpen = $bindable(),
		buildButton = $bindable(),
		build,
		undo,
		canUndo,
		monitor,
		monitorOpen = false,
		showBuild = true, showDetails = true, showUndo = true,
	}: {
		map?: { controls: Pick<MapView['controls'], 'active' | 'details' | 'toggleDetails'> };
		editable: boolean;
		paletteOpen: boolean;
		buildButton?: HTMLButtonElement;
		build?: () => void;
		undo?: () => void;
		canUndo: boolean;
		monitor?: () => void;
		monitorOpen?: boolean;
		showBuild?: boolean; showDetails?: boolean; showUndo?: boolean;
	} = $props();
</script>

{#snippet glyph(slot: number)}
	<span aria-hidden="true" class="glyph" style:--slot={slot}></span>
{/snippet}

<div class="belt" role="group" aria-label="Factory tools">
	{#if showBuild}<button bind:this={buildButton}
		data-teach="build"
		aria-label="Build"
		aria-haspopup="dialog"
		aria-expanded={paletteOpen}
		data-hud-tip="Build a machine"
		aria-pressed={paletteOpen || map?.controls.active === 'build'}
		disabled={!editable || !build}
		onclick={build}
	>
		<MachineBadge kind="app" />
	</button>{/if}
	{#if showDetails}<button aria-label="Details" data-hud-tip="Toggle machine details"
		aria-pressed={map?.controls.details} onclick={() => map?.controls.toggleDetails()}
		>{@render glyph(3)}</button
	>{/if}
	{#if showUndo}<button aria-label="Undo" data-hud-tip="Undo last change" disabled={!canUndo} onclick={undo}>{@render glyph(4)}</button>{/if}
	{#if monitor}<button class="monitor-toggle" data-teach="monitor" aria-label="Monitor" data-hud-tip="Factory monitor"
			aria-expanded={monitorOpen} onclick={monitor}
			>{@render glyph(5)}</button
		>{/if}
</div>

<style>
	.belt {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.glyph {
		width: calc(16 * var(--art-unit,1px));
		height: calc(16 * var(--art-unit,1px));
		display: block;
		background: url('/toolbelt.png') no-repeat;
		background-size: 600% 100%;
		background-position: calc(var(--slot) * 20%) center;
		image-rendering: pixelated;
	}
</style>
