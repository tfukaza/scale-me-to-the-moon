<script lang="ts">
	import OrbitalTraffic from '$lib/factory/OrbitalTraffic.svelte';

	let {
		unit,
		field,
		surface = $bindable(),
	}: {
		unit: number;
		field?: HTMLElement;
		surface?: HTMLCanvasElement;
	} = $props();
	let sky: HTMLDivElement;
	let smallMoon = $state(false);

	// The fixed sky extends past the viewport by one art pixel. Move it by
	// whole device pixels to share the deck's origin, even after scrolling.
	$effect(() => {
		const target = field;
		const pitch = unit;
		const deck = surface;
		if (!target || !deck) return;
		const main = target.closest('main')!;
		const register = () => {
			const rect = target.getBoundingClientRect();
			const dpr = devicePixelRatio || 1;
			const step = Math.max(1, Math.round(pitch * dpr));
			const phase = (n: number) => ((Math.round(n * dpr) % step + step) % step - step) / dpr;
			sky.style.left = phase(rect.left) + 'px';
			sky.style.top = phase(rect.top) + 'px';
			smallMoon = innerWidth < 700 * pitch || innerHeight < 530 * pitch;
			// Expanding the verdict can displace the stage. Crop only the
			// extra bottom rows so decorative pixels never add a scroll.
			const room = main.clientHeight - target.parentElement!.offsetTop;
			deck.style.maxHeight = Math.max(target.clientHeight, room) - deck.offsetTop + 'px';
		};
		const observer = new ResizeObserver(register);
		observer.observe(target);
		if (target.parentElement) observer.observe(target.parentElement);
		// The stage corrects fractional offsets after layout. A translation
		// can change the phase even when neither measured size has changed.
		const alignment = new MutationObserver(register);
		if (target.parentElement)
			alignment.observe(target.parentElement, { attributes: true, attributeFilter: ['style'] });
		observer.observe(main);
		const goal = main.querySelector('.brief');
		if (goal?.parentElement) observer.observe(goal.parentElement);
		window.addEventListener('resize', register);
		document.addEventListener('scroll', register, { capture: true, passive: true });
		register();
		return () => {
			observer.disconnect();
			alignment.disconnect();
			window.removeEventListener('resize', register);
			document.removeEventListener('scroll', register, true);
		};
	});
</script>

<div class="sky" aria-hidden="true" bind:this={sky} style:--world-unit={unit + 'px'}>
	<OrbitalTraffic {smallMoon} />
</div>
<canvas bind:this={surface} aria-hidden="true" data-unit={unit}></canvas>

<style>
	.sky,
	canvas {
		pointer-events: none;
		image-rendering: pixelated;
		z-index: -1;
	}
	.sky {
		position: fixed;
		inset: 0;
		background: #0c151f url('/orbital-sky.webp') 0 0 / calc(960 * var(--world-unit))
			calc(640 * var(--world-unit)) repeat;
	}
	/* Only the moon and glints move behind a campaign position. */
	.sky :global(.probe) {
		display: none;
	}
	@media (max-width: 740px) {
		.sky :global(.moon) {
			--y: max(112px, 14cqh);
		}
	}
	@media (min-width: 741px) {
		.sky :global(.moon.small) {
			--y: 2cqh;
			--x: calc(95cqw - var(--diameter));
		}
	}
	canvas {
		position: absolute;
		left: 0;
		object-fit: cover;
		object-position: left top;
	}
</style>
