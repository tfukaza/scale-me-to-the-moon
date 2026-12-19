<script lang="ts">
	import '../../../factory.css';
	import { onMount } from 'svelte';
	import { AnimationFrames } from '$lib/ui/animation-frames';
	import { devicePixelRatio } from 'svelte/reactivity/window';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { exhaustSheet, foundationSheet, mountRise, type Pressure } from '$lib/factory/floor-exhaust';
	import { liftSheet, paintMachine, drawExhaust } from '$lib/factory/floor-sprite';
	import { deckShadowSheet, stampShadow } from '$lib/factory/deck-sprites';
	import { handoffSheet, updateHandoff, paintHandoff } from '$lib/factory/floor-handoff';
	import { TrafficPlayback } from '$lib/factory/traffic-playback';
	import { lifeUrl, paintLife } from '$lib/factory/life';
	import { FloorMotion } from '$lib/factory/floor-motion';
	import type { FloorNode } from '$lib/factory/floor-renderer';
	import { machineSprite } from '$lib/factory/machine-sprites';
	import { pixelDensity } from '$lib/factory/pixel-density';
	import { serviceArt } from '$lib/factory/service-art';
	import { stackArt, stackNames, stackTiers } from '$lib/factory/stack-art';
	import { machineArt, machines, type Kind } from '$lib/factory/topology';

	const states = ['Idle', 'Working', 'Overload', 'Construction', 'Destruction'];
	const pressures: { level: Pressure; label: string }[] = [
		{ level: 'strained', label: 'Strained' },
		{ level: 'overloaded', label: 'Overloaded' },
		{ level: 'critical', label: 'Critical' },
	];
	const serviceNames: Record<(typeof serviceArt)[number], string> = {
		'cache-bank': 'Cache bank',
		log: 'Event log',
		analytics: 'Analytics',
		search: 'Search',
		chat: 'Chat',
		'object-store': 'Object store',
		worker: 'Worker',
		vault: 'Backup vault',
		'kube-service': 'Kubernetes service',
		pod: 'Pod',
		'virtual-db': 'Virtual database',
		firewall: 'Firewall',
		dish: 'Relay dish',
		terminal: 'Terminal',
		'node-mount': 'Node socket',
		'node-server': 'Server node',
		'node-cloud': 'Cloud node',
		docker: 'Docker',
	};
	const factoryArt = [...new Set((Object.keys(machines) as Kind[]).map(machineArt))];
	let row = $state(1),
		paused = $state(true),
		labels = $state(true),
		zoom = $state(1);
	const sequence = $derived(row === 3 ? { start: 0, count: 12, duration: 800 } :
		row === 4 ? { start: 12, count: 9, duration: 550 } : undefined);
	let slow = $state(false);
	let current = $state(0);
	let seek = $state(0);

	function step(direction: number) {
		if (!sequence) return;
		paused = true;
		const target = (current + direction + sequence.count) % sequence.count;
		elapsed = ((target + 0.5) * sequence.duration) / sequence.count;
		seek++;
	}

	let assembly = $state.raw({ tier: 1, floor: new FloorMotion() });
	const tier = $derived(assembly.tier);
	let pressure = $state<Pressure>('overloaded'),
		effects = $state(true),
		staticPose = $state(true);
	const sections = $derived([
		{
			title: 'Technology',
			items: stackArt.map((key) => ({
				title: key === 'postgresql-replica' ? 'PostgreSQL replica' : stackNames[key],
				stacked: stackTiers(key) > 1,
				sprite: machineSprite('app', tier, key),
			})),
		},
		{
			title: 'Services',
			items: serviceArt.map((key) => ({
				title: serviceNames[key],
				stacked: false,
				sprite: machineSprite('app', 1, key),
			})),
		},
		{
			title: 'Factory',
			items: factoryArt.map((key) => ({
				title: key === 'client' ? 'Crane modem' : machines[key].name,
				stacked: key !== 'client',
				sprite: machineSprite(key, tier),
			})),
		},
	].map(section => ({
		...section,
		// A Node.js platform is assembled from modules on the floor. Its
		// retired single-body films don't represent the deployed service.
		items: section.items.filter(item => !item.sprite.platform),
	})));

	// Browsers can round CSS canvas origins before painting. Pad cells and
	// gutters to spans that land on both CSS and physical pixel boundaries.
	function aligned(span: number) {
		const dpr = devicePixelRatio.current ?? 1;
		for (let n = span; n < span + 32; n++) {
			if (Math.abs(n / dpr - Math.round(n / dpr)) < 0.001) return n;
		}
		return span;
	}
	const width = $derived(aligned(180));
	// Reserve the tallest vent's clearance plus the 87-pixel plume above it.
	const height = $derived(aligned(228 + (tier - 1) * 14));
	const nodes = $derived<FloorNode[]>(
		sections.flatMap((section) =>
			section.items.map(({ sprite }) => ({
				id: sprite.art,
				kind: 'app' as const,
				sprite,
				x: Math.floor(width / 2),
				y: height - 61,
				active: row === 1 || row === 2,
				pressure: row === 2 ? pressure : undefined,
			})),
		),
	);

	onMount(() => {
		const reduce = matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => (paused = staticPose = reduce.matches);
		update();
		reduce.addEventListener('change', update);
		return () => reduce.removeEventListener('change', update);
	});

	const cells = new Map<string, CanvasRenderingContext2D>();
	function mount(canvas: HTMLCanvasElement, id: string) {
		cells.set(id, canvas.getContext('2d')!);
		return {
			destroy() {
				cells.delete(id);
			},
		};
	}
	const sheets = new Map<string, HTMLImageElement>();
	async function load(source: string) {
		if (sheets.has(source)) return;
		const image = new Image();
		image.src = source;
		await image.decode();
		sheets.set(source, image);
	}

	// This route has no simulation. Sample the same poses, outlet paths and
	// particle pool as a live floor, with a separate native raster per cell.
	const playback = new TrafficPlayback();
	let elapsed = 0;
	function paint(items: FloorNode[], still: boolean, exhaust: boolean) {
		const { floor } = assembly;
		if (sequence) current = Math.floor(((elapsed % sequence.duration) * sequence.count) / sequence.duration);
		floor.update(items, elapsed, elapsed, still);
		const base = sheets.get(foundationSheet)!,
			smoke = sheets.get(exhaustSheet)!;
		for (const pose of floor.poses.values()) {
			const sprite = pose.node.sprite;
			const surface = cells.get(pose.node.id)!;
			const canvas = surface.canvas;
			const image = sheets.get(sprite.motionUrl)!;
			const { x, y } = pose.node;
			const top = y - mountRise;
			surface.imageSmoothingEnabled = false;
			surface.clearRect(0, 0, canvas.width, canvas.height);
			stampShadow(surface, sheets.get(deckShadowSheet)!, x, y);
			surface.drawImage(base, 0, 0, 160, 160, x - 80, y - 110, 160, 160);
			stampShadow(surface, sheets.get(deckShadowSheet)!, x, y, true);
			if (sprite.model === 'rabbitmq') surface.drawImage(base, 160, 0, 160, 160, x - 80, top - 110, 160, 160);
			if (sequence) {
				paintLife(surface, sheets.get(lifeUrl(sprite.model))!, sequence.start + current, x - 68, top - 100 - sprite.rise);
				continue;
			}
			paintMachine(surface, pose, x + pose.dx, top, image, sheets.get(liftSheet));
			const handoff = updateHandoff(pose, playback, elapsed, still, !!pose.node.active);
			if (handoff) paintHandoff(surface, sheets.get(handoffSheet)!, handoff);
			if (exhaust && pose.exhaust) drawExhaust(surface, smoke, pose.exhaust);
		}
	}

	let failed = $state(false);
	$effect(() => {
		const items = nodes,
			frozen = paused,
			still = staticPose && frozen,
			exhaust = effects,
			speed = sequence && slow ? 0.25 : 1;
		void seek;
		const urls = new Set([deckShadowSheet, handoffSheet, foundationSheet, exhaustSheet, liftSheet, ...items.map(({ sprite }) => sequence ? lifeUrl(sprite.model) : sprite.motionUrl)]);
		const frames = new AnimationFrames();
		let raf = 0,
			disposed = false;
		function draw(timestamp: number) {
			if (disposed) return;
			if (!frozen) raf = requestAnimationFrame(draw);
			if (frames.sample(timestamp) === undefined) return;
			elapsed += speed * Math.min(100, frames.elapsedMs);
			paint(items, still, exhaust);
		}
		Promise.all([...urls].map(load)).then(
			() => draw(performance.now()),
			() => (failed = true),
		);
		return () => {
			disposed = true;
			cancelAnimationFrame(raf);
		};
	});
</script>

<svelte:head><title>Machine catalog · Lunar Industrial</title></svelte:head>

<main
	use:pixelDensity
	style:--zoom={zoom}
	style:--width={width}
	style:--gap={aligned(8)}
	style:--caption={aligned(30)}
	style:--heading={aligned(60)}
	class:unlabelled={!labels}
>
	<header>
		<div>
			<small>Lunar Industrial</small>
			<h1>Machine catalog</h1>
		</div>
		<nav aria-label="Art studies">
			<a href="/gallery#works-platform">Node.js 4×4 <PixelIcon name="ArrowUpRight" /></a>
			<a href="/preview/cargo">Cargo register <PixelIcon name="ArrowUpRight" /></a>
			<a href="/preview/fibers">Fiber bundles <PixelIcon name="ArrowUpRight" /></a>
			<a href="/preview/factory-art">Live floor <PixelIcon name="ArrowUpRight" /></a>
			<a href="/preview/factory-art/clockwork?model=crane">Crane modem <PixelIcon name="ArrowUpRight" /></a>
		</nav>
	</header>
	<div class="toolbar">
		<div role="group" aria-label="Animation">
			{#each states as option, index}
				<button
					aria-pressed={row === index}
					onclick={() => {
						if (row >= 3 || index >= 3) {
							elapsed = 0;
							seek++;
						}
						row = index;
						staticPose = paused;
					}}>{option}</button
				>
			{/each}
			<button
				class="play"
				onclick={() => {
					paused = !paused;
					staticPose = false;
				}}
				aria-label={paused ? 'Play' : 'Pause'}
				title={paused ? 'Play' : 'Pause'}
			>
				<PixelIcon name={paused ? 'Play' : 'Pause'} />
			</button>
		</div>
		{#if sequence}
			<div role="group" aria-label="Frame controls" class="frames">
				<button aria-label="Previous frame" title="Previous frame" onclick={() => step(-1)}>
					<PixelIcon name="ChevronLeft" />
				</button>
				<output aria-label="Current frame">{current + 1} / {sequence.count}</output>
				<button aria-label="Next frame" title="Next frame" onclick={() => step(1)}>
					<PixelIcon name="ChevronRight" />
				</button>
				<button aria-pressed={slow} aria-label="Slow motion" onclick={() => (slow = !slow)}>0.25×</button>
			</div>
		{/if}
		{#if row === 2}
			<div role="group" aria-label="Pressure" class="pressure">
				{#each pressures as option}
					<button
						aria-pressed={pressure === option.level}
						onclick={() => {
							pressure = option.level;
							staticPose = paused;
						}}>{option.label}</button
					>
				{/each}
				<button aria-pressed={effects} onclick={() => (effects = !effects)}>Effects</button>
			</div>
		{/if}
		<div role="group" aria-label="Stack height">
			<span>Tier</span>
			{#each [1, 2, 3, 4] as n}
				<button
					aria-label={'Tier ' + n}
					aria-pressed={tier === n}
					onclick={() => {
						if (tier !== n) {
							// Discard puffs at the previous machine's outlet height.
							assembly = { tier: n, floor: new FloorMotion() };
							staticPose = paused;
						}
					}}>{n}</button
				>
			{/each}
		</div>
		<div role="group" aria-label="View">
			<button aria-pressed={labels} onclick={() => (labels = !labels)}>Labels</button>
			<button aria-pressed={zoom === 2} onclick={() => (zoom = zoom === 2 ? 1 : 2)} aria-label="Double size"
				>2×</button
			>
		</div>
	</div>
	{#if failed}<p role="alert">A sprite sheet failed to load. Reload the catalog to try again.</p>{/if}
	{#each sections as section}
		<section>
			<h2>{section.title} <span>{section.items.length}</span></h2>
			<div class="grid" style:--height={height}>
				{#each section.items as item}
					<figure>
						<div class="cell">
							<canvas {width} {height} use:mount={item.sprite.art} aria-label={item.title}></canvas>
						</div>
						<figcaption>
							{item.title}
							{#if item.stacked}<span title={'Tier ' + tier}><PixelIcon name="Layers3" size={12} />{tier}</span
								>{/if}
						</figcaption>
					</figure>
				{/each}
			</div>
		</section>
	{/each}
</main>

<style>
	main {
		--pitch: calc(var(--art-unit, 1px) * var(--zoom));
		--cell: calc(var(--width) * var(--pitch));
		--gutter: calc(var(--gap) * var(--pitch));
		width: min(1200px, 100% - 16px);
		margin: 0 auto;
		padding: 24px 0 48px;
	}
	header,
	nav,
	a,
	.toolbar,
	[role='group'],
	button,
	h2,
	figcaption,
	figcaption span {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	header,
	.toolbar {
		justify-content: space-between;
		flex-wrap: wrap;
	}
	header {
		gap: 16px;
		margin-bottom: 16px;
		padding: 0 4px;
	}
	small {
		color: var(--lunar-amber);
		text-transform: uppercase;
	}
	h1 {
		font-size: clamp(22px, 3vw, 32px);
		font-weight: 400;
		margin-top: 5px;
	}
	nav {
		flex-wrap: wrap;
		gap: 22px;
	}
	a {
		color: var(--lunar-mint);
		font-size: 13px;
		gap: 3px;
	}
	a:hover {
		text-decoration: underline;
	}
	.toolbar {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--base);
		border-block: 1px solid var(--edge);
		padding: 12px 4px;
	}
	[role='group'] {
		gap: 3px;
	}
	button {
		font-size: 13px;
		min-width: 34px;
		min-height: 34px;
		padding: 6px 11px;
		justify-content: center;
		background: var(--panel2);
	}
	button:hover {
		background: var(--lunar-edge);
	}
	button[aria-pressed='true'] {
		background: var(--lunar-sand);
		color: var(--base);
	}
	output {
		color: var(--lunar-text);
		min-width: 68px;
		text-align: center;
		font-size: 12px;
	}
	.toolbar { row-gap: 5px; }
	[role='group']:first-child { flex-wrap: wrap; }
	button.play {
		margin-left: 6px;
	}
	.pressure button:last-child {
		margin-left: 6px;
	}
	span {
		color: var(--muted);
		font-size: 12px;
		font-weight: 400;
	}
	[role='group'] span {
		margin-right: 6px;
	}
	h2 {
		height: calc(var(--heading) * var(--art-unit));
		padding: 10px 4px 0;
		color: var(--lunar-sand);
		font: var(--game-title);
	}
	h2::after {
		content: '';
		height: 1px;
		flex: auto;
		background: var(--lunar-track);
		margin-left: 6px;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, var(--cell));
		justify-content: safe center;
		gap: var(--gutter);
		overflow-x: auto;
	}
	figure {
		margin: 0;
		background: var(--lunar-inset);
	}
	figcaption {
		padding: 0 4px 10px;
		height: calc(var(--caption) * var(--art-unit));
		justify-content: center;
		color: var(--lunar-text);
		font-size: 12px;
		gap: 4px;
	}
	figcaption span {
		color: var(--lunar-amber);
		gap: 2px;
	}
	.unlabelled figcaption {
		visibility: hidden;
	}
	.cell {
		position: relative;
		width: var(--cell);
		height: calc(var(--height) * var(--pitch));
		overflow: hidden;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		image-rendering: pixelated;
	}
	@media (max-width: 990px) {
		.pressure {
			order: 1;
			flex-basis: 100%;
		}
		.pressure button {
			flex: auto;
		}
	}
	@media (max-width: 715px) {
		.frames {
			order: 1;
			flex-basis: 100%;
			justify-content: center;
		}
		header {
			gap: 8px;
		}
		.toolbar {
			padding: 8px 0;
		}
		button {
			min-width: 30px;
			padding: 6px;
			font-size: 12px;
		}
		[role='group']:first-child {
			flex-basis: 100%;
		}
		[role='group']:first-child button {
			flex: auto;
		}
		[role='group']:first-child button.play {
			flex: none;
			width: 42px;
		}
	}
	@media (max-width: 460px) {
		[role='group']:first-child {
			display: grid;
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		[role='group']:first-child button.play {
			width: auto;
			margin-left: 0;
		}
	}
	@media (max-width: 370px) {
		.pressure button {
			font-size: 11px;
			padding-inline: 3px;
		}
		.pressure button:last-child {
			margin-left: 0;
		}
	}
</style>
