<script lang="ts">
	import type { StackArt } from '../technologies';
	let { art, active = false, running = false, width = '136px' }: {
		art: StackArt; active?: boolean; running?: boolean; width?: string;
	} = $props();
</script>

<span class="stack-machine" aria-hidden="true" class:active class:running
	style:width style:background-image={'url(/machines/stack/motion/' + art + '.png)'}></span>

<style>
	.stack-machine {
		display: inline-block;
		flex: none;
		aspect-ratio: 136 / 132;
		background-size: 600% 300%;
		background-repeat: no-repeat;
		image-rendering: pixelated;
		animation: cycle 2.34s steps(6, end) infinite paused;
	}
	.active { background-position-y: 50%; animation-duration: .81s; }
	.running { animation-play-state: running; }
	@keyframes cycle { to { background-position-x: 120%; } }
	@media (prefers-reduced-motion: reduce) { .stack-machine { animation: none; } }
</style>
