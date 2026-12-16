<script lang="ts">
	import PixelIcon from '../../factory/PixelIcon.svelte';
	import type { Point } from '../../game/polyline';
	import type { YardArt } from '../scene';
	import { lots, nearest, type CutHandle, type Floor, type Layout, type Tool } from './construction';
	import { printFloor } from './floor';
	import { rigFor } from './modem';
	import type { Playback } from './playback';

	let { floor, base, play, art, layout, field, tool, start, choose, put, cut, cuts, cutting = $bindable(-1), platforms, tutorial }: {
		floor: Floor;
		base: Floor;
		play: Playback;
		art: YardArt;
		layout: Layout;
		field: HTMLElement;
		tool: Tool;
		start: number;
		choose: (tool: Tool) => void;
		put: (pad: number, by: Point) => void;
		cut: (index: number) => void;
		cuts: readonly CutHandle[];
		cutting?: number;
		platforms: ReadonlySet<number>;
		tutorial: boolean;
	} = $props();

	const card = $derived(play.shift.card);
	const unit = $derived(floor.unit);
	const selected = $derived(typeof tool === 'number' ? tool : -1);
	function sample(i: number, point: Point) {
		const positions = floor.positions.slice();
		positions[i] = point;
		const image = document.createElement('canvas');
		const draw = printFloor(image, floor.b, positions, art, play, undefined, { sample: i });
		draw(0, true);
		const { x, y } = point;
		const w = platforms.has(i) ? 264 : card.pads[i].kind === 'client' ? 360 : 164, h = 236;
		const icon = document.createElement('canvas');
		icon.width = w;
		icon.height = h;
		icon.getContext('2d')!.drawImage(image, w / 2 - x, h - 66 - y);
		return icon;
	}
	const samples = $derived(layout.map((site, i) => site ? undefined : sample(i, floor.positions[i])));
	const sites = $derived(selected < 0 ? [] : lots(base, floor, selected, card.pads[selected].kind === 'client'));
	let spot = $derived(sites[0]);
	// A launch dock near the edge can need a shorter boom. Sample once
	// per possible span so moving the pointer never redraws the floor.
	const cranes = $derived.by(() => {
		if (selected !== 0 || card.cargo !== 'order' || card.pads[0].kind !== 'client' || !samples[0]) return;
		const variants = new Map([[rigFor(floor.positions[0]), samples[0]]]);
		for (const { point } of sites) {
			const rig = rigFor(point);
			if (!variants.has(rig)) variants.set(rig, sample(0, point));
		}
		return variants;
	});
	const preview = $derived(cranes && spot ? cranes.get(rigFor(spot.point)) : samples[selected]);
	function paint(canvas: HTMLCanvasElement, i: number, mini = false) {
		const sheet = mini ? samples[i] : preview;
		if (!sheet) return;
		const scale = mini ? Math.min(42 / sheet.width, 38 / sheet.height) : 1;
		canvas.width = Math.round(sheet.width * scale);
		canvas.height = Math.round(sheet.height * scale);
		const c = canvas.getContext('2d')!;
		c.imageSmoothingEnabled = false;
		c.drawImage(sheet, 0, 0, canvas.width, canvas.height);
	}
	$effect(() => {
		const options = sites;
		if (!options.length) return;
		function move(e: PointerEvent) {
			if (e.pointerType === 'touch') return;
			const r = field.getBoundingClientRect();
			const x = (e.clientX - r.left) / unit, y = (e.clientY - r.top) / unit + 16;
			const next = nearest(options, x, y);
			if (Math.abs(next.point.x - x) < 56 && Math.abs(next.point.y - y) < 42) spot = next;
		}
		field.addEventListener('pointermove', move);
		return () => field.removeEventListener('pointermove', move);
	});
	const tip = $derived(
		selected >= 0 ? 'Place ' + card.pads[selected].name :
		tool === 'remove' ? 'Choose a building or cable to remove' :
		tool === 'fiber' ? start < 0 ? 'Pick the first machine' : card.pads[start].name + ' → Pick the other end' : ''
	);
</script>

{#if selected >= 0 && spot}
	<button class="foot" data-foundation={selected} aria-label={'Place ' + card.pads[selected].name}
		style:left={spot.point.x * unit + 'px'} style:top={(spot.point.y - 16) * unit + 'px'}
		onkeydown={(e) => {
			if (!e.key.startsWith('Arrow')) return;
			e.preventDefault();
			const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
			const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
			spot = nearest(sites, spot.point.x + dx * 24, spot.point.y + dy * 14);
		}}
		onclick={() => put(selected, spot.by)}>
		<canvas {@attach (canvas) => paint(canvas, selected)}
			style:width={(samples[selected]?.width ?? 0) * unit + 'px'}
			style:height={(samples[selected]?.height ?? 0) * unit + 'px'}></canvas>

	</button>
{/if}
{#each cuts as cable}
	<button class="cut" data-cut={cable.index} aria-label={'Cut ' + cable.label}
		style:left={cable.point.x * unit + 'px'} style:top={cable.point.y * unit + 'px'}
		onpointermove={() => (cutting = cable.index)} onpointerleave={() => (cutting = -1)}
		onfocus={() => (cutting = cable.index)} onblur={() => (cutting = -1)}
		onclick={() => cut(cable.index)}></button>
{/each}
<nav aria-label="Construction">
	{#if tip && !tutorial}<output>{tip}</output>{/if}
	{#each layout as site, i}
		{#if !site}
			{@const name = card.pads[i].name}
			<button data-build={i} aria-label={'Build ' + name} title={'Build ' + name}
				aria-pressed={tool === i} onclick={() => choose(i)}>
				<canvas {@attach (canvas) => paint(canvas, i, true)}></canvas>
				<span>{name}</span>
			</button>
		{/if}
	{/each}
	<button data-fiber aria-label="Fiber" title="Fiber · select two machines" aria-pressed={tool === 'fiber'}
		onclick={() => choose('fiber')}><PixelIcon name="Cable" size={18} /><span>Fiber</span></button>
	<button data-remove aria-label="Remove building or cable" title="Remove building or cable"
		aria-pressed={tool === 'remove'} onclick={() => choose('remove')}><PixelIcon name="Trash2" size={18} /></button>
</nav>
<style>
	nav, button { display: flex; align-items: center; justify-content: center; gap: 4px; }
	nav {
		position: fixed;
		z-index: 4;
		inset-inline: 0;
		margin-inline: auto;
		width: max-content;
		bottom: 6px;
		height: 52px;
		box-sizing: border-box;
		padding: 4px;
		background: var(--lunar-panel) url('/hud-finish.png') left top / 8px 64px repeat-x;
		border: 1px solid var(--lunar-rim);
		border-bottom: 3px solid var(--lunar-inset);
		border-top: 2px solid var(--lunar-stone);
	}
	button, output {
		font: var(--game-label);
		padding: 0 8px;
		color: var(--lunar-light);
		background: #1c3040;
		border: 1px solid #475e6b;
	}
	button { cursor: pointer; min-width: 38px; height: 40px; }
	button:is(:hover,:focus-visible,[aria-pressed='true']) {
		background: #244642;
		border-color: currentColor;
		color: var(--lunar-mint);
	}
	[data-remove]:is(:hover,[aria-pressed='true']) { color: var(--lunar-coral); }
	.foot, .cut { position: absolute; transform: translate(-50%, -50%); z-index: 2; }
	.foot {
		width: calc(134 * var(--art-unit));
		height: calc(84 * var(--art-unit));
	}
	button:is(.cut, .foot):is(:hover, :focus-visible, :enabled) {
		background: transparent;
		border: 0;
		color: #ceffef;
		cursor: crosshair;
		outline: none;
	}
	canvas { image-rendering: pixelated; pointer-events: none; }
	.foot canvas {
		position: absolute; bottom: calc(50% - 82 * var(--art-unit));
		opacity: .8; z-index: -1;
	}
	output {
		position: absolute; bottom: calc(100% + 6px); width: max-content;
		pointer-events: none; padding: 4px 8px; color: var(--lunar-mint);
	}
	@media (max-width: 1160px) { span { display: none; } }
</style>
