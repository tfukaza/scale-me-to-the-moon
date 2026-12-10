<script lang="ts">
	let { title = false }: { title?: boolean } = $props();
</script>

<div class="orbit" class:title aria-hidden="true">
	<i class="glint near"></i>
	<i class="glint high"></i>
	<i class="glint far"></i>
	<div class="shuttle"></div>
</div>

<style>
	.orbit {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
		container-type: inline-size;
		--period: 96s;
	}
	.title { --period: 48s; }
	.glint {
		position: absolute;
		width: 3px;
		height: 3px;
		background: #cddacd;
		clip-path: polygon(33% 0,67% 0,67% 33%,100% 33%,100% 67%,67% 67%,67% 100%,33% 100%,33% 67%,0 67%,0 33%,33% 33%);
		animation: glimmer 6s ease-in-out infinite alternate;
	}
	.near { top: 13%; left: 31%; }
	.high { top: 7%; left: 65%; animation-delay: -3s; animation-duration: 4.5s; }
	.far { top: 67%; left: 94%; animation-delay: -1s; animation-duration: 7s; }
	.shuttle {
		position: absolute;
		top: 0;
		left: 0;
		width: calc(52 * var(--art-unit, 1px));
		aspect-ratio: 52 / 19;
		background: url('/orbital-shuttle.png') center / contain no-repeat;
		image-rendering: pixelated;
		transform: translateX(-110%);
		animation: flyby var(--period) linear 4s infinite;
	}
	@keyframes glimmer {
		from { opacity: .2; }
		to { opacity: .9; }
	}
	/* A close outbound pass and a smaller return flight, with quiet sky between. */
	@keyframes flyby {
		0% { top: 21%; transform: translateX(-110%); }
		19%, 54% { top: 6%; transform: translateX(101cqw); }
		54.01% { top: 15%; transform: translateX(101cqw) scale(-.62, .62); }
		77%, 99.99% { top: 9%; transform: translateX(-110%) scale(-.62, .62); }
		100% { top: 21%; transform: translateX(-110%); }
	}
	@media (prefers-reduced-motion: reduce) {
		.shuttle { display: none; animation: none; }
		.glint { animation: none; opacity: .55; }
	}
</style>
