<script lang="ts">
	import MachineBadge from '$lib/factory/MachineBadge.svelte';
	import type MapView from './Map.svelte';
	let {
		map,
		editable,
		paletteOpen = $bindable(),
		build,
		undo,
		canUndo, connectDisabled = false,
		monitor,
		monitorOpen = false,
		showSelect = true, showBuild = true, showConnect = true, showDetails = true, showUndo = true,
	}: {
		map?: MapView;
		editable: boolean;
		paletteOpen: boolean;
		build?: () => void;
		undo?: () => void;
		connectDisabled?: boolean;
		canUndo: boolean;
		monitor?: () => void;
		monitorOpen?: boolean;
		showSelect?: boolean; showBuild?: boolean; showConnect?: boolean; showDetails?: boolean; showUndo?: boolean;
	} = $props();
	function choose(tool: 'select' | 'wire') {
		paletteOpen = false;
		map?.choose(tool);
	}
</script>

{#snippet glyph(slot: number)}
	<span aria-hidden="true" class="glyph" style:--slot={slot}></span>
{/snippet}

<div class="belt" role="group" aria-label="Factory tools">
	{#if showSelect}<button
		data-teach="select"
		aria-label="Select"
		data-hud-tip="Select a machine or drag to pan"
		aria-pressed={map?.controls.active === 'select' && !paletteOpen}
		onclick={() => choose('select')}
	>
		{@render glyph(0)}
	</button>{/if}
	{#if showBuild}<button
		data-teach="build"
		aria-label="Build"
		data-hud-tip="Build a machine"
		aria-pressed={paletteOpen || map?.controls.active === 'build'}
		disabled={!editable || !build}
		onclick={build}
	>
		<MachineBadge kind="app" />
	</button>{/if}
	{#if showConnect}<button data-teach="wire" aria-label="Connect" data-hud-tip="Connect machines"
		aria-pressed={map?.controls.active === 'wire' && !paletteOpen} disabled={!editable || connectDisabled} onclick={() => choose('wire')}>
		{@render glyph(1)}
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
