<script lang="ts">
	import { onMount } from 'svelte';
	import { alignedSpan } from './pixel-density';
	import {
		beacon,
		drawRegion,
		loadSprites,
		sceneHeight,
		sceneWidth,
		screen,
		tile,
		type Sprites,
	} from './infrastructure-art';
	import {
		area,
		controlArea,
		inside,
		type Area,
		type Cell,
		type Infrastructure,
		type Region,
	} from '../game/infrastructure/plan';
	import type { InfrastructureFrame } from '../game/infrastructure/runtime';
	let {
		plan,
		region,
		frame,
		tool,
		selected,
		paint,
		pick,
		join,
		zoom,
		details,
	}: {
		plan: Infrastructure;
		region: Region;
		frame: InfrastructureFrame;
		tool: string;
		selected: string;
		paint: (rect: Area) => void;
		pick: (id: string) => void;
		join: (id: string) => void;
		zoom: number;
		details: boolean;
	} = $props();
	let canvas: HTMLCanvasElement;
	let art = $state.raw<Sprites>();
	let start = $state<Cell>(),
		cursor = $state<Cell>(),
		source = $state('');
	let pixels = $state(1),
		pitch = $state(1),
		compact = $state(false),
		unit = $derived(compact ? pitch / 2 : pitch),
		still = $state(false),
		error = $state(false);
	let hosts = $derived(plan.hosts.filter((h) => h.region === region.id));
	let control = $derived(region.control && screen(region.control.x + 1.5, region.control.y + 1.5));
	let rect = $derived.by(() => {
		if (!start || !cursor || source || !tool) return;
		const t = tile(cursor);
		if (tool === 'control') return controlArea(t);
		return {
			x: Math.min(start.x, t.x),
			y: Math.min(start.y, t.y),
			width: Math.abs(t.x - start.x) + 1,
			height: Math.abs(t.y - start.y) + 1,
		};
	});
	const span = $derived(alignedSpan(compact ? sceneWidth / 2 : sceneWidth, pitch));
	const height = $derived(alignedSpan(compact ? sceneHeight / 2 : sceneHeight, pitch));
	const width = $derived(span * pitch);
	let back: HTMLCanvasElement, small: HTMLCanvasElement;
	const wire = $derived.by(() => {
		const h = hosts.find((n) => n.id === source);
		return h && cursor ? { from: beacon(h), to: cursor } : undefined;
	});
	onMount(() => {
		loadSprites()
			.then((images) => (art = images))
			.catch(() => (error = true));
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => (still = media.matches);
		update();
		media.addEventListener('change', update);
		return () => media.removeEventListener('change', update);
	});
	$effect(() => {
		const level = zoom;
		const observer = new MutationObserver(sync);
		const parent = canvas.closest('.game-session')!;
		const container = canvas.parentElement!.parentElement!;
		function sync() {
			const base = Number.parseFloat(getComputedStyle(parent).getPropertyValue('--art-unit')) || 1;
			compact = container.clientWidth < sceneWidth * base;
			pitch = base * level;
			pixels = Math.max(1, Math.round(pitch * devicePixelRatio));
		}
		const ro = new ResizeObserver(sync);
		ro.observe(container);
		observer.observe(parent, { attributes: true, attributeFilter: ['style'] });
		sync();
		return () => {
			observer.disconnect();
			ro.disconnect();
		};
	});
	$effect(() => {
		const parent = canvas.parentElement!;
		const observer = new ResizeObserver(() => {
			// Neighboring platforms share one physical origin, including when
			// centered in columns with independent fractional margins.
			const box = parent.getBoundingClientRect();
			const step = alignedSpan(1, pitch) * pitch;
			const snap = (value: number) => Math.round(value / step) * step - value;
			canvas.style.left = snap(box.left) + 'px';
			canvas.style.top = snap(box.top) + 'px';
		});
		observer.observe(parent);
		observer.observe(parent.parentElement!);
		observer.observe(parent.closest('.workspace')!);
		return () => observer.disconnect();
	});
	$effect(() => {
		const ctx = canvas.getContext('2d');
		void span;
		void height;
		void pixels;
		if (!ctx || !art) return;
		if (!back) {
			back = document.createElement('canvas');
			back.width = sceneWidth;
			back.height = sceneHeight;
		}
		drawRegion(back.getContext('2d')!, art, plan, region, frame, selected, rect, wire, still);
		ctx.imageSmoothingEnabled = false;
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		// Bake the compact composition at native resolution before integer physical zoom.
		if (compact) {
			if (!small) {
				small = document.createElement('canvas');
				small.width = sceneWidth / 2;
				small.height = sceneHeight / 2;
			}
			const low = small.getContext('2d')!;
			low.imageSmoothingEnabled = false;
			low.clearRect(0, 0, small.width, small.height);
			low.drawImage(back, 0, 0, small.width, small.height);
		}
		const raster = compact ? small : back;
		ctx.drawImage(raster, 0, 0, raster.width * pixels, raster.height * pixels);
	});
	function point(e: PointerEvent) {
		const bounds = canvas.getBoundingClientRect();
		return { x: Math.round((e.clientX - bounds.left) / unit), y: Math.round((e.clientY - bounds.top) / unit) };
	}
	function close(a: Cell, b: Cell, size: number) {
		return Math.abs(a.x - b.x) <= size && Math.abs(a.y - b.y) <= size;
	}
	function down(e: PointerEvent) {
		if (!e.isPrimary) return;
		const p = point(e);
		const h = hosts.find((n) => close(beacon(n), p, 16));
		if (e.button === 2 && !h) return;
		source = e.button === 2 && h ? h.id : '';
		if (!source && e.button !== 0) return;
		canvas.setPointerCapture(e.pointerId);
		start = tile(p);
		cursor = p;
	}
	function cancel() {
		source = '';
		start = undefined;
		cursor = undefined;
	}
	function up(e: PointerEvent) {
		if (!start) return;
		cursor = point(e);
		const p = cursor;
		if (source) {
			if (control && close(control, p, 53) && !hosts.find((n) => n.id === source)?.joined) join(source);
		} else if (rect) paint(rect);
		else if (control && close(control, p, 44)) pick('control');
		else {
			const h = hosts.find((h) => close(beacon(h), p, 14) || inside(h, tile(p)));
			if (h) pick(h.id);
			else if (close(screen(1, 4.5), p, 36)) pick('fiber');
		}
		cancel();
	}
</script>

<div class="plate" class:compact style:width={width + 'px'} style:height={height * pitch + 'px'}>
	<canvas
		bind:this={canvas}
		width={span * pixels}
		height={height * pixels}
		class:drawing={!!tool}
		onpointerdown={down}
		onpointermove={(e) => {
			if (start) cursor = point(e);
		}}
		onpointercancel={cancel}
		onpointerup={up}
		oncontextmenu={(e) => e.preventDefault()}
		aria-label={region.id + ' infrastructure. Use the Hosts and Regions panels for keyboard editing.'}
	></canvas>
	{#if !tool && !source && details}
		{#if control}
			<button
				class="tag control"
				style:left={control.x * unit + 'px'}
				style:top={Math.max(0, (control.y - 100) * unit) + 'px'}
				onclick={() => pick('control')}>{compact ? 'K8s' : 'Control plane'}</button
			>
		{/if}
		{#each hosts as h (h.id)}
			{@const n = frame.nodes.find((n) => n.id === h.id)}
			{@const p = screen(h.x + h.width / 2, h.y + h.height / 2)}
			<button
				class="tag"
				class:chosen={h.id === selected}
				style:left={p.x * unit + 'px'}
				style:top={(p.y + (h.width + h.height) * 7 + 3) * unit + 'px'}
				onclick={() => pick(h.id)}
			>
				{h.id} · {n?.used}/{area(h)}
				{h.joined ? '' : '○'}
				{n?.phase !== 'ready' ? n?.phase : ''}
				{n?.seconds ? n.seconds + 's' : ''}
			</button>
		{/each}
	{/if}
	{#if rect}<div class="indicator">{rect.width} × {rect.height} · {area(rect)} units</div>{/if}
	{#if error}<div class="indicator">Could not load floor sprites. Reload to retry.</div>{/if}
</div>

<style>
	.plate {
		position: relative;
		flex: none;
		margin: auto;
	}
	canvas {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		image-rendering: pixelated;
		cursor: pointer;
	}
	canvas.drawing {
		touch-action: none;
		cursor: crosshair;
	}
	.tag,
	.indicator {
		position: absolute;
		background: #13202bfa;
		border: 1px solid #688097;
		color: var(--lunar-light);
		font: var(--game-label);
		padding: 4px 7px;
		white-space: nowrap;
		transform: translateX(-50%);
	}
	.tag {
		cursor: pointer;
	}
	.tag:hover,
	.chosen {
		border-color: var(--lunar-amber);
		color: var(--lunar-amber);
	}
	.compact .tag {
		font-size: 10px;
		padding: 2px 4px;
	}
	.control {
		color: var(--lunar-mint);
	}
	.indicator {
		top: 6px;
		left: 50%;
		pointer-events: none;
	}
</style>
