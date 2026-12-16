<script lang="ts">
	import type { PowerTap } from './power-tap';

	let { tap, place }: {
		tap: PowerTap;
		place: (index: number, value: number) => void;
	} = $props();
</script>

<button
	data-power-zone={tap.zone}
	style:left={'calc(' + tap.x + ' * var(--art-unit))'}
	style:top={'calc(' + tap.y + ' * var(--art-unit))'}
	style:width={'calc(' + tap.width + ' * var(--art-unit))'}
	style:height={'calc(' + tap.height + ' * var(--art-unit))'}
	style:clip-path={tap.clip}
	aria-label={tap.title}
	title={tap.title}
	disabled={tap.index < 0}
	onclick={() => place(tap.index, tap.next)}
></button>

<style>
	button {
		position: absolute;
		z-index: 3;
		padding: 0;
		border: 0;
		background: transparent;
	}
	button:enabled { cursor: pointer; }
	button:enabled:hover { background: #a4e3ff44; }
	button:focus-visible { background: #c0ffcd80; outline: none; }
</style>
