<script lang="ts">
	// The loose lead between a building and the plug in the player's hand.
	// Once the plug snaps onto a building the floor draws the routed cable.
	let { from, to }: { from: { x: number; y: number }; to: { x: number; y: number } } = $props();
	const sag = $derived(Math.min(56, Math.hypot(to.x - from.x, to.y - from.y) * 0.22));
	const path = $derived('M' + from.x + ' ' + from.y + ' Q' + (from.x + to.x) / 2 + ' ' + ((from.y + to.y) / 2 + sag) + ' ' + to.x + ' ' + to.y);
</script>

<svg class="lead" aria-hidden="true">
	<path d={path} class="jacket" />
	<path d={path} class="core" />
	<rect x={to.x - 5} y={to.y - 4} width="10" height="8" />
</svg>

<style>
	.lead {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
		z-index: 30;
	}
	path {
		fill: none;
		stroke-linecap: round;
	}
	.jacket {
		stroke: #1b2332;
		stroke-width: 6;
	}
	.core {
		stroke: #8fffc5;
		stroke-width: 3;
	}
	rect {
		fill: #e9eef2;
		stroke: #1b2332;
		stroke-width: 2;
	}
</style>
