<script lang="ts">
	import OrbitalTraffic from '$lib/factory/OrbitalTraffic.svelte';

	let {
		unit,
		field,
		reference,
		surface = $bindable(),
	}: {
		unit: number;
		field?: HTMLElement;
		reference?: HTMLElement;
		surface?: HTMLCanvasElement;
	} = $props();
	let sky: HTMLDivElement;

	// The fixed sky extends past the viewport by one art pixel. Move it by
	// whole device pixels to share the deck's origin, even after scrolling.
	$effect(() => {
		const target = field;
		const origin = reference ?? target;
		const pitch = unit;
		const deck = surface;
		if (!target || !deck || !origin) return;
		const main = target.closest('main')!;
		const register = () => {
			const rect = origin.getBoundingClientRect();
			const dpr = devicePixelRatio || 1;
			const step = Math.max(1, Math.round(pitch * dpr));
			// Canvas paint snaps the layout edge to a CSS pixel first. A
			// fractional left/top on the sky would snap a second time. Move
			// its already-rasterized layer by whole physical pixels instead.
			// Scrolling moves the rasterized layer. A half-pixel tie can
			// round in opposite directions if we round after subtraction.
			const phase = (n: number, scroll: number) => {
				const start = Math.round(Math.round(n + scroll) * dpr) - Math.round(scroll * dpr);
				return ((start % step + step) % step - step) / dpr;
			};
			sky.style.transform = 'translate3d(' + phase(rect.left, main.scrollLeft) + 'px,' +
				phase(rect.top, main.scrollTop) + 'px,0)';
			// Expanding the verdict can displace the stage. Crop only the
			// extra bottom rows so decorative pixels never add a scroll.
			const room = main.clientHeight - target.parentElement!.offsetTop;
			deck.style.maxHeight = Math.max(target.clientHeight, room) - deck.offsetTop + 'px';
		};
		const observer = new ResizeObserver(register);
		observer.observe(origin);
		if (target.parentElement) observer.observe(target.parentElement);
		// The stage corrects fractional offsets after layout. A translation
		// can change the phase even when neither measured size has changed.
		const alignment = new MutationObserver(register);
		const aligned = origin.closest('[data-art-origin]') ?? origin.parentElement;
		if (aligned) alignment.observe(aligned, { attributes: true, attributeFilter: ['style'] });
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
	<OrbitalTraffic />
</div>
<canvas bind:this={surface} aria-hidden="true"></canvas>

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
	canvas {
		position: absolute;
		left: 0;
		object-fit: cover;
		object-position: left top;
	}
</style>
