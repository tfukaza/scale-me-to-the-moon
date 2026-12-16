<script lang="ts">
	import '../../factory.css';
	import { onMount } from 'svelte';
	import { devicePixelRatio, innerHeight } from 'svelte/reactivity/window';
	import { alignedSpan, pixelDensity } from '$lib/factory/pixel-density';
	import { ethernetArt } from '$lib/factory/ethernet-jack';
	import { socketRise } from '$lib/factory/floor-cable';
	import { fiber } from '$lib/pallet/fiber';
	import { fiberPitchLimit } from '$lib/pallet/works/cable-key';
	import { fiberColors, planFibers } from '$lib/pallet/works/fiber-bundles';
	import { halfTile } from '$lib/pallet/works/workshop-camera';

	const names = ['Teal', 'Blue', 'Copper'];
	const counts = Array.from({ length: fiberPitchLimit }, (_, i) => i + 1);
	const shapes = ['Rising', 'Falling', 'Corner', 'Join and split'] as const;
	type Shape = (typeof shapes)[number] | 'Sample';
	const radix = fiberColors.length;
	const total = counts.reduce((n, k) => n + radix ** k, 0);
	let sheets = $state.raw<Record<string, HTMLImageElement>>();
	let register: HTMLElement;
	let failed = $state(false);
	let magnification = $state<number>();
	let available = $state(0);
	let sampleWidth = $state(0);
	let count = $state<number>(fiberPitchLimit);
	let digits = $state(counts.map((_, i) => i % radix));
	const limit = $derived(radix ** count);
	const number = $derived(1 + digits.slice(0, count).reduce((n, digit) => n * radix + digit, 0));
	const ratio = $derived(devicePixelRatio.current ?? 1);
	const unit = $derived(Math.max(1, Math.round(ratio)) / ratio);
	const columns = $derived(alignedSpan(248, unit));
	const rows = $derived(alignedSpan(156, unit));
	// Start at 2× when the four specimens fit together. An explicit zoom
	// choice persists through count changes and window resizes.
	const fits = $derived(available >= 4 * columns * unit + 6 &&
		(innerHeight.current ?? 0) >= 162 + 168 * unit + 4 * rows * unit);
	const zoom = $derived(magnification ?? (fits ? 2 : 1));
	// Leave eight art pixels at each end for the plugs and grid alignment.
	const reach = $derived(sampleWidth >= (4 * halfTile.x + 16) * unit * zoom ? 2 : 1);

	// One-based numbering. Changing the bundle size keeps the jacket choices
	// on every strand, including those temporarily outside the selection.
	function select(n: number) {
		let code = (n - 1 + limit) % limit;
		for (let i = count - 1; i >= 0; i--) {
			digits[i] = code % radix;
			code = Math.floor(code / radix);
		}
	}

	onMount(() => {
		const all: Record<string, HTMLImageElement> = {};
		Promise.all(ethernetArt.map(async url => {
			const image = new Image();
			image.src = url;
			await image.decode();
			all[url] = image;
		})).then(() => sheets = all).catch(() => failed = true);
	});

	// Centering a whole-pixel span can still leave its origin between
	// device pixels. Register each canvas like the workshop floor so a
	// browser rounding its two edges cannot shorten a jacket by a pixel.
	$effect(() => {
		if (!sheets) return;
		const samples = register.querySelectorAll('canvas');
		const crop = register.querySelector<HTMLElement>('.crop')!;
		const step = alignedSpan(1, ratio);
		const snap = (n: number) => Math.round(n / step) * step - n;
		function align() {
			sampleWidth = crop.clientWidth;
			for (const canvas of samples) {
				const box = canvas.parentElement!.getBoundingClientRect();
				canvas.style.left = snap(box.left + scrollX + (box.width - canvas.offsetWidth) / 2) + 'px';
				canvas.style.top = snap(box.top + scrollY + (box.height - canvas.offsetHeight) / 2) + 'px';
			}
		}
		const observer = new ResizeObserver(align);
		observer.observe(register);
		for (const sample of samples) observer.observe(sample);
		window.addEventListener('resize', align);
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', align);
		};
	});

	function paint(canvas: HTMLCanvasElement, shape: Shape, size: number, width: number, height: number) {
		const images = sheets;
		if (!images) return;
		const c = canvas.getContext('2d')!;
		c.imageSmoothingEnabled = false;
		c.clearRect(0, 0, width, height);
		const point = (x: number, y: number) => ({
			x: Math.floor(width / 2) + x * halfTile.x,
			y: Math.floor(height / 2) + socketRise + y * halfTile.y,
		});
		const jackets = digits.slice(0, size).map(i => fiberColors[i]);
		const runs = jackets.map((_, i) => {
			if (shape === 'Sample') return [point(-reach, reach), point(reach, -reach)];
			if (shape === 'Rising') return [point(-7, 7), point(7, -7)];
			if (shape === 'Falling') return [point(-7, -7), point(7, 7)];
			if (shape === 'Corner') return [point(-8, 4), point(0, -4), point(8, 4)];
			// One continuous run. Additional pairs enter opposite sides of
			// the same diagonal and peel off again at the far end.
			if (!i) return [point(-9, 9), point(9, -9)];
			const step = 6 - 2 * Math.floor((i - 1) / 2);
			const side = i % 2 ? -3 : 3;
			return [
				point(-step + side, step + side), point(-step, step),
				point(step, -step), point(step + side, -step + side),
			];
		});
		const plan = planFibers(runs, jackets);
		for (const [i, path] of plan.paths.entries()) fiber(c, images, jackets[i], path).install();
	}
</script>

<svelte:head><title>Fiber register · Scale Me to the Moon</title></svelte:head>

{#snippet sample(shape: Shape, size: number)}
	{@const width = shape === 'Sample' ? alignedSpan(100, unit) : columns}
	{@const height = shape === 'Sample' ? alignedSpan(84, unit) : rows}
	<canvas {width} {height} aria-hidden="true"
		style:width={'calc(' + width + ' * var(--pitch))'}
		style:height={'calc(' + height + ' * var(--pitch))'}
		{@attach el => paint(el, shape, size, width, height)}></canvas>
{/snippet}

<main bind:this={register} use:pixelDensity style:--pitch={'calc(var(--art-unit) * ' + zoom + ')'}>
	<header>
		<div>
			<a href="/preview/cargo">Cargo register</a> / Workshop
			<h1>Fiber register</h1>
		</div>
		<span>{total.toLocaleString('en-US')} color combinations</span>
		<div class="scale" role="group" aria-label="Art scale">
			{#each [1, 2, 3] as level}
				<button aria-pressed={level === zoom} onclick={() => magnification = level}>{level}×</button>
			{/each}
		</div>
	</header>
	{#if failed}
		<p role="alert">Cable sprites failed to load. Reload to retry.</p>
	{:else if sheets}
		<nav aria-label="Strand count">
			{#each counts as size}
				<button aria-pressed={count === size} onclick={() => count = size}>
					<span class="crop">{@render sample('Sample', size)}</span>
					{size} {size === 1 ? 'strand' : 'strands'}
				</button>
			{/each}
		</nav>
		<div class="bench">
			<aside>
				<h2>Combination</h2>
				<div class="stepper">
					<button aria-label="Previous combination" onclick={() => select(number - 1)}>←</button>
					<input aria-label="Combination number" type="number" min="1" max={limit} value={number}
						onfocus={e => e.currentTarget.select()}
						onkeydown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
						onchange={e => {
							const field = e.currentTarget;
							if (field.validity.valid && field.value) select(field.valueAsNumber);
							field.value = String(number);
						}} />
					<span>/ {limit}</span>
					<button aria-label="Next combination" onclick={() => select(number + 1)}>→</button>
				</div>
				<h2>Jackets</h2>
				<div class="jackets">
					<span></span>
					{#each names as name}<small>{name}</small>{/each}
					{#each digits.slice(0, count) as digit, i}
						<span>{i + 1}</span>
						{#each fiberColors as color, j}
							<button aria-label={'Strand ' + (i + 1) + ' · ' + names[j]} aria-pressed={digit === j}
								style:--jacket={color} onclick={() => digits[i] = j}></button>
						{/each}
					{/each}
				</div>
			</aside>
			<section aria-label="Cable geometry" bind:clientWidth={available} style:--columns={columns}>
				{#each shapes as shape}
					<figure>
						<figcaption class:right={shape === 'Falling'}>{shape}</figcaption>
						{@render sample(shape, count)}
					</figure>
				{/each}
			</section>
		</div>
	{:else}
		<p role="status">Loading cable sprites…</p>
	{/if}
</main>

<style>
	main {
		max-width: 1720px;
		margin: auto;
		padding: 13px 3vw 12px;
		font: var(--game-label);
	}
	header, .scale, .stepper { display: flex; align-items: center; }
	header { gap: 18px; color: var(--muted); margin-bottom: 14px; }
	header span { margin-left: auto; font-size: 12px; }
	a { color: var(--lunar-mint); }
	a:hover { text-decoration: underline; }
	h1 { color: var(--ink); margin-top: 8px; font: var(--game-title); }
	h2 { font: var(--game-label); margin: 0 0 12px; }
	button, input {
		color: var(--ink);
		background: var(--panel2);
		border: 1px solid transparent;
		padding: 8px 12px;
	}
	button:hover { border-color: var(--lunar-rim); }
	button[aria-pressed='true'] { color: var(--base); background: var(--lunar-mint); }
	.scale { gap: 2px; }
	nav { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 5px; }
	nav button { padding: 0 0 8px; }
	.crop {
		display: grid;
		place-content: center;
		height: calc(84 * var(--pitch));
		overflow: hidden;
		background: var(--lunar-inset);
		margin-bottom: 8px;
	}
	canvas { display: block; position: relative; image-rendering: pixelated; }
	.bench { display: grid; grid-template-columns: 234px 1fr; gap: 12px; margin-top: 14px; }
	aside { position: sticky; top: 12px; padding: 18px 14px; align-self: start; background: var(--panel); }
	.stepper { gap: 4px; color: var(--muted); margin-bottom: 28px; }
	.stepper button { width: 36px; padding-inline: 0; }
	.stepper span { flex: 1; }
	input { width: 65px; padding-inline: 6px; text-align: center; background: var(--base); }
	.jackets {
		display: grid;
		grid-template-columns: 20px repeat(3, 1fr);
		align-items: center;
		text-align: center;
		gap: 5px;
		color: var(--muted);
	}
	.jackets button { display: grid; place-items: center; height: 36px; }
	.jackets button::before { content: ''; width: 24px; height: 8px; background: var(--jacket); }
	.jackets button[aria-pressed='true'] { background: var(--base); border-color: var(--jacket); }
	.jackets button[aria-pressed='true']::before { height: 16px; }
	section {
		display: grid;
		min-width: 0;
		grid-template-columns: repeat(auto-fit, minmax(max(43%, calc(var(--columns) * var(--pitch))), 1fr));
		gap: 6px;
	}
	figure { display: grid; place-items: center; margin: 0; background: var(--lunar-inset); }
	figure canvas, figcaption { grid-area: 1 / 1; }
	figcaption { place-self: start; color: var(--muted); padding: 10px 12px; }
	figcaption.right { justify-self: end; }
</style>
