<script lang="ts">
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { audioSettings, toggleChannel } from './mixer';
	import { playCue } from './cues';
</script>

<div class="audio-controls" role="group" aria-label="Game audio" data-audio-controls>
	<button type="button" class="secondary" aria-label="Music" aria-pressed={$audioSettings.music}
		onclick={() => toggleChannel('music')}>
		<PixelIcon name="Music" size={15} /> Music {$audioSettings.music ? 'on' : 'off'}
	</button>
	<button type="button" class="secondary" aria-label="Sound effects" aria-pressed={$audioSettings.effects}
		onclick={() => { toggleChannel('effects'); playCue('select'); }}>
		<PixelIcon name="Speaker" size={15} /> Effects {$audioSettings.effects ? 'on' : 'off'}
	</button>
</div>

<style>
	.audio-controls { display: flex; flex-wrap: wrap; gap: 4px; }
	button {
		display: inline-flex; align-items: center; justify-content: center; gap: 5px;
		padding: 5px 8px; min-height: 32px; border: 1px solid var(--lunar-edge);
		background: var(--lunar-inset); color: var(--lunar-text); font: inherit; cursor: pointer;
	}
	button[aria-pressed="true"] :global(svg) { color: var(--lunar-sand); }
	button:focus-visible { outline: 2px solid var(--lunar-cyan); outline-offset: 1px; }
	@media (min-width: 960px) and (pointer: fine) {
		button { min-height: var(--ui-key-height); padding: var(--ui-key-padding); gap: var(--ui-gap); }
	}
</style>
