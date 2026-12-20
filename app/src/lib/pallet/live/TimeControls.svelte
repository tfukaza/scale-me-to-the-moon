<script lang="ts">
	import ToolButton from '$lib/ui/kit/ToolButton.svelte';
	import { liveSpeeds } from '$lib/game/pace';

	/** Every time control in one place: pause, the speed and the simulated clock. Nothing else lives here. */
	let { paused, speed, now, ontoggle, onspeed }: {
		paused: boolean;
		speed: number;
		/** Simulated ms since the level opened. */
		now: number;
		ontoggle: () => void;
		onspeed: (speed: number) => void;
	} = $props();

	const clock = $derived((now / 1000).toFixed(now < 10_000 ? 2 : 1) + ' s');
</script>

<nav class="time desktop-panel" aria-label="Time">
	<ToolButton label={paused ? 'Play' : 'Pause'} help={(paused ? 'Play' : 'Pause') + ' (Space)'} icon={paused ? 'Play' : 'Pause'}
		data-ui="time.pause" pressed={paused} onclick={ontoggle} />
	<div class="speeds" role="group" aria-label="Speed">
		{#each liveSpeeds as s, i (s)}
			<button type="button" class="speed" aria-pressed={speed === s && !paused} title={s + '× (' + (i + 1) + ')'}
				onclick={() => onspeed(s)}>{s}×</button>
		{/each}
	</div>
	<output class="clock" aria-label="Simulated time">{clock}</output>
</nav>

<style>
	.time {
		position: fixed;
		z-index: 4;
		right: var(--desktop-gap, 8px);
		bottom: var(--ui-bar-inset, 2px);
		display: flex;
		align-items: center;
		gap: var(--ui-seam, 2px);
		padding: 0;
		background: var(--lunar-panel);
	}
	.speeds { display: flex; gap: 0; }
	.speed {
		min-width: 0;
		width: calc(var(--ui-tool-size, 32px) * 0.9);
		height: var(--ui-tool-size, 32px);
		padding: 0;
		font: 12px 'Space Mono', monospace;
	}
	.speed[aria-pressed='true'] { box-shadow: inset 1px 1px #0a0a0a, inset -1px -1px #fff; background: var(--lunar-inset); font-weight: bold; }
	.clock {
		min-width: 7ch;
		padding: 0 8px;
		font: 12px 'Space Mono', monospace;
		text-align: right;
	}
</style>
