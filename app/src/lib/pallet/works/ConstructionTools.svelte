<script lang="ts">
	import PixelIcon from '../../factory/PixelIcon.svelte';
	import type { Point } from '../../game/polyline';
	import type { YardArt } from '../scene';
	import { groundOffset, halfTile, placedAt, type WorkshopCamera } from './workshop-camera';
	import { buildingTiles } from './workshop-deck';
	import { waitingApron } from '../vault';
	import { lots, nearest, type CutHandle, type Floor, type Layout, type Tool } from './construction';
	import type { FiberSwitch } from './fiber-switches';
	import { printFloor } from './floor';
	import { rigFor } from './modem';
	import type { Playback } from './playback';

	let { ghosts, switches, fitSwitch, floor, base, play, art, layout, field, tool, start, fiberHint, choose, put, cut, cuts, cutting = $bindable(-1), platforms, tutorial }: {
		ghosts?: readonly FiberSwitch[];
		switches: readonly FiberSwitch[];
		fitSwitch: (s: FiberSwitch) => void;
		floor: Floor & { camera: WorkshopCamera };
		base: Floor;
		play: Playback;
		art: YardArt;
		layout: Layout;
		field: HTMLElement;
		tool: Tool;
		start: number;
		fiberHint?: string;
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
	const camera = $derived(floor.camera);
	const selected = $derived(typeof tool === 'number' ? tool : -1);
	// Split overlapping pointer targets at the midpoint between marks.
	// Clip the actual buttons so hover, clicks and keyboard focus all use
	// the same cable. No geometry work during pointer movement or playback.
	const reach = 20; // CSS pixels from the cut mark
	const centers = $derived.by(() => {
		if (!cuts.length) return [];
		const all = cuts.map(c => c.point);
		for (const s of switches) all.push({ x: s.x, y: s.y - groundOffset - 9 });
		// Nameplates are screen controls with their own wrapping and offsets.
		// Keep their centers and the machine bodies reachable on crowded decks.
		const bounds = field.getBoundingClientRect();
		for (const label of field.querySelectorAll<HTMLElement>('[data-pad]:enabled')) {
			const r = label.getBoundingClientRect();
			all.push({
				x: (r.left + r.width / 2 - bounds.left) / unit,
				y: (r.top + r.height / 2 - bounds.top) / unit,
			}, floor.positions[Number(label.dataset.pad)]);
		}
		return all;
	});
	function cutArea(at: Point) {
		let corners = [
			{ x: -reach, y: -reach }, { x: reach, y: -reach },
			{ x: reach, y: reach }, { x: -reach, y: reach },
		];
		for (const p of centers) {
			if (p === at) continue;
			const dx = (p.x - at.x) * unit, dy = (p.y - at.y) * unit;
			const half = (dx * dx + dy * dy) / 2;
			if (half >= reach * (Math.abs(dx) + Math.abs(dy))) continue;
			const kept: Point[] = [];
			let a = corners[corners.length - 1];
			let da = a.x * dx + a.y * dy - half;
			for (const b of corners) {
				const db = b.x * dx + b.y * dy - half;
				if ((da > 0) !== (db > 0)) {
					const t = da / (da - db);
					kept.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
				}
				if (db <= 0) kept.push(b);
				a = b;
				da = db;
			}
			corners = kept;
		}
		return 'polygon(' + corners.map(p => (p.x + reach) + 'px ' + (p.y + reach) + 'px').join(',') + ')';
	}
	const targetCable = $derived(cutting < 0 ? undefined : cuts.find(c => c.index === cutting));
	function sample(i: number, point: Point) {
		const positions = floor.positions.slice();
		positions[i] = point;
		const image = document.createElement('canvas');
		const draw = printFloor(image, floor.b, positions, art, play, undefined, { sample: i });
		draw(0, true);
		const { x, y } = point;
		const w = platforms.has(i) || buildingTiles(card.pads[i]) === 4 ? 224
			: buildingTiles(card.pads[i]) === 2 ? 120
			: card.pads[i].kind === 'client' ? 360
			: play.stations[i].drives.length ? Math.max(164, 2 * (2 - waitingApron[4])) : 164;
		const h = 236;
		const icon = document.createElement('canvas');
		icon.width = w;
		icon.height = h;
		icon.getContext('2d')!.drawImage(image, w / 2 - x, h - 66 - y);
		return icon;
	}
	// On a large deck pick a vacant foundation in place. Only that one
	// needs a ghost. Rendering every empty lot would bake dozens of decks.
	const samples = $derived(layout.map((site, i) =>
		site || (card.site && selected !== i) ? undefined : sample(i, floor.positions[i])));
	const sites = $derived(selected < 0 ? [] : lots(base, floor, selected, card.pads[selected].kind === 'client'));
	// A resize reprojects every site. Keep the requested half-tile offset
	// and fall back to a valid neighbour while the aisle is narrow.
	let target = $state.raw<{ pad: number; by: Point }>();
	let pointHere = $state(false);
	const spot = $derived.by(() => {
		const home = sites[0];
		if (!home || target?.pad !== selected) return home;
		const p = camera.anchor(placedAt(camera.feet(home.point), target.by));
		return nearest(sites, p.x, p.y);
	});
	function aim(site: (typeof sites)[number]) {
		if (site !== spot) target = { pad: selected, by: site.by };
	}
	$effect(() => {
		if (selected < 0) {
			target = undefined;
			pointHere = false;
		}
	});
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
		// The crane is restricted to the edge. Allow one extra tile of
		// horizontal reach there, but only place the visible snapped site.
		const reach = card.pads[selected].kind === 'client' ? 115 : 67;
		function nearby(e: MouseEvent) {
			const r = field.getBoundingClientRect();
			const point = camera.project(camera.pick(e, r, 0));
			const x = point.x, y = point.y + groundOffset;
			const next = nearest(options, x, y);
			if (Math.abs(next.point.x - x) < reach && Math.abs(next.point.y - y) < 42) return next;
		}
		function move(e: PointerEvent) {
			if (e.pointerType === 'touch') return;
			const next = nearby(e);
			if (next) {
				pointHere = false;
				aim(next);
			}
		}
		function place(e: MouseEvent) {
			if (!(e.target instanceof HTMLCanvasElement) || e.target.parentElement !== field || e.defaultPrevented) return;
			if (nearby(e) === spot) put(selected, spot.by);
			else pointHere = true;
		}
		field.addEventListener('pointermove', move);
		field.addEventListener('click', place);
		return () => {
			field.removeEventListener('pointermove', move);
			field.removeEventListener('click', place);
		};
	});
	const tip = $derived(
		selected >= 0 ? 'Place ' + card.pads[selected].name :
		tool === 'remove' ? targetCable ? 'Cut ' + targetCable.label : 'Choose a building or cable to remove' :
		tool === 'switch' ? start < 0 ? 'Choose a machine with several fibers' :
			'Place a 1×1 switch · ' + (ghosts?.[0]?.peers.length ?? 0) + ' fibers · No extra delay or rent' :
		fiberHint ?? (tool === 'fiber' ? start < 0 ? 'Pick the first machine' : card.pads[start].name + ' → Pick the other end' : '')
	);
</script>

{#if selected >= 0 && spot}
	<button class="foot" data-foundation={selected}
		{@attach (button) => { button.focus({ preventScroll: true }); }} aria-label={'Place ' + card.pads[selected].name}
		style:left={spot.point.x * unit + 'px'} style:top={(spot.point.y - groundOffset) * unit + 'px'}
		onkeydown={(e) => {
			if (!e.key.startsWith('Arrow')) return;
			e.preventDefault();
			const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
			const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
			aim(nearest(sites, spot.point.x + dx * 2 * halfTile.x, spot.point.y + dy * 2 * halfTile.y));
		}}
		onclick={() => put(selected, spot.by)}>
		<canvas {@attach (canvas) => paint(canvas, selected)}
			style:width={(samples[selected]?.width ?? 0) * unit + 'px'}
			style:height={(samples[selected]?.height ?? 0) * unit + 'px'}></canvas>

		{#if pointHere}
			<span class="guides"><PixelIcon name="ArrowRight" /><PixelIcon name="ArrowLeft" /></span>
		{/if}
	</button>
{/if}
{#each tool === 'remove' ? switches : ghosts ?? [] as s}
	{@const action = tool === 'remove' ? 'Remove' : 'Place'}
	{@const group = s.peers.map(i => card.pads[i].name).join(', ')}
	<button class="switch" data-switch-owner={s.owner} data-bay={s.bay}
		aria-label={action + ' switch · ' + card.pads[s.owner].name + ' · ' + group}
		title={action + ' switch · ' + group}
		style:left={s.x * unit + 'px'} style:top={(s.y - groundOffset - 9) * unit + 'px'}
		onclick={() => fitSwitch(s)}></button>
{/each}
{#each cuts as cable}
	<button class="cut" data-cut={cable.index} aria-label={'Cut ' + cable.label}
		style:left={cable.point.x * unit + 'px'} style:top={cable.point.y * unit + 'px'}
		style:width={reach * 2 + 'px'} style:height={reach * 2 + 'px'} style:clip-path={cutArea(cable.point)}
		onpointermove={() => (cutting = cable.index)} onpointerleave={() => (cutting = -1)}
		onfocus={() => (cutting = cable.index)} onblur={() => (cutting = -1)}
		onclick={() => cut(cable.index)}></button>
{/each}
{#if card.site && tool === undefined}
	{#each layout as site, i}
		{#if !site}
			{@const p = floor.positions[i]}
			<button class="lot" data-build={i} aria-label={'Build ' + card.pads[i].name}
				style:left={p.x * unit + 'px'} style:top={(p.y - groundOffset) * unit + 'px'}
				onclick={() => choose(i)}>+ {card.pads[i].name}</button>
		{/if}
	{/each}
{/if}
<nav aria-label="Construction">
	{#if tip && (!tutorial || targetCable)}<output class:danger={targetCable}>{tip}</output>{/if}
	{#each layout as site, i}
		{#if !site && !card.site}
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
	{#if card.site}
		<button data-switch-tool aria-label="Switch" title="Bundle adjacent fibers · no extra delay or rent"
			aria-pressed={tool === 'switch'} onclick={() => choose('switch')}>
			<PixelIcon name="Workflow" size={18} /><span>Switch</span>
		</button>
	{/if}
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
	.lot {
		white-space: nowrap;
		position: absolute;
		transform: translate(-50%, -50%);
		border: 1px dashed #7fa7af;
		background: #132b39da;
		color: #b7dee7;
	}
	button.switch:is(:enabled, :hover) {
		position: absolute;
		z-index: 3;
		transform: translate(-50%, -50%);
		width: calc(58 * var(--art-unit));
		height: calc(48 * var(--art-unit));
		background: transparent;
		border: 0;
		cursor: crosshair;
	}
	.foot, .cut { position: absolute; transform: translate(-50%, -50%); z-index: 2; }
	.cut { z-index: 3; }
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
	.foot .guides {
		position: absolute; inset-inline: -22px; display: flex; justify-content: space-between;
		color: var(--lunar-mint); pointer-events: none;
	}
	output {
		position: absolute; bottom: calc(100% + 6px); width: max-content;
		pointer-events: none; padding: 4px 8px; color: var(--lunar-mint);
	}
	output.danger { color: var(--lunar-coral); }
	@media (max-width: 1160px) { span { display: none; } }
</style>
