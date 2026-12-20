<script lang="ts">
	import Toolbar from '$lib/ui/kit/Toolbar.svelte';
	import ToolButton from '$lib/ui/kit/ToolButton.svelte';
	import PickerWindow from '$lib/ui/kit/PickerWindow.svelte';
	import PixelIcon from '../../factory/PixelIcon.svelte';
	import type { Point } from '../../game/polyline';
	import type { YardArt } from '../scene';
	import { groundOffset, halfTile, placedAt } from '$lib/render/workshop-camera';
	import { buildingTiles } from './workshop-deck';
	import { lots, nearest, type sitePlan, type CutHandle, type Floor, type Layout, type Tool } from './construction';
	import { fabricBranches, type FiberSwitch } from './fiber-switches';
	import { printFloor } from './floor';
	import type { Playback } from './playback';
	import type { RoofSize } from '../../game/resources/node-program';
	import { roofMin } from '../../game/resources/node-program';
	import { platformMax, sizable } from './build-graph';
	import { atOffset, type WorldPoint } from '../../game/placeables/defs';

	let { ghosts, switches, fitSwitch, wireOwner, floor, base, play, art, layout, field, tool, start, fiberHint, choose, put, cut, cuts, cutting = $bindable(-1), platforms, tutorial = false, placing, previewOf, sizedPreview }: {
		ghosts?: readonly FiberSwitch[];
		switches: readonly FiberSwitch[];
		fitSwitch: (s: FiberSwitch) => void;
		wireOwner: (owner: number) => void;
		floor: ReturnType<typeof sitePlan>;
		base: Floor;
		play: Playback;
		art: YardArt;
		layout: Layout;
		field: HTMLElement;
		tool: Tool;
		start: number;
		fiberHint?: string;
		choose: (tool: Tool) => void;
		/** `size` is a platform's surface when the player dragged one out. */
		put: (pad: number, by: Point, size?: RoofSize) => void;
		cut: (index: number) => void;
		cuts: readonly CutHandle[];
		cutting?: number;
		platforms: ReadonlySet<number>;
		/** A tutorial cue is on screen; it speaks for the armed tool. */
		tutorial?: boolean;
		/** Palette cards: the pad index of the building being placed in `play`. */
		placing?: number;
		/** Palette cards: the current build with one more building of a type. */
		previewOf?: (type: string) => Playback | undefined;
		/** The build with the armed platform standing at `by` at this size. */
		sizedPreview?: (by: Point, size: RoofSize) => { play: Playback; plan: ReturnType<typeof sitePlan>; pad: number } | undefined;
	} = $props();

	const card = $derived(play.shift.card);
	const unit = $derived(floor.unit);
	const camera = $derived(floor.camera);
	const selected = $derived(placing ?? (typeof tool === 'number' ? tool : -1));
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
	let picking = $state(false);
	// Everything this level lets the player put down, one card per type.
	const buildable = $derived([
		// A palette card offers every allowed type, any number of times.
		...(card.palette ?? []).map(entry => ({
			id: entry.type as string, tool: ('build:' + entry.type) as Tool, name: entry.name,
			description: entry.kind === 'store' ? 'Database' : entry.type === 'nginx' ? 'Load balancer' : 'Application host',
		})),
		...(card.palette ? [] : layout).flatMap((site, i) => site ? [] : [{
			id: String(i), tool: i as Tool, name: card.pads[i].name,
			description: card.pads[i].kind === 'client' ? 'Client' : undefined,
		}]),
		...(card.site ? [{ id: 'fabric', tool: 'fabric' as Tool, name: 'Fabric',
			description: 'Bundle up to ' + fabricBranches + ' links. Use Fiber on the panel to connect another device.' }] : []),
	]);
	// A thumbnail of a palette type: one more building of it, drawn alone.
	function sampleType(type: string) {
		const preview = previewOf?.(type);
		if (!preview) return;
		const i = preview.card.pads.length - 1;
		const point = floor.positions[0];
		const positions = [...floor.positions.slice(0, i), point];
		const image = document.createElement('canvas');
		printFloor(image, floor.b, positions, art, preview, undefined, { sample: i })(0, true);
		const tiles = buildingTiles(preview.card.pads[i]);
		const w = tiles === 4 ? 224 : tiles === 2 ? 120 : 164, h = 236;
		const icon = document.createElement('canvas');
		icon.width = w;
		icon.height = h;
		icon.getContext('2d')!.drawImage(image, w / 2 - point.x, h - 66 - point.y);
		return icon;
	}
	function paintType(canvas: HTMLCanvasElement, type: string) {
		const sheet = sampleType(type);
		if (!sheet) return;
		canvas.width = sheet.width;
		canvas.height = sheet.height;
		const c = canvas.getContext('2d')!;
		c.imageSmoothingEnabled = false;
		c.drawImage(sheet, 0, 0);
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
			: card.pads[i].kind === 'client' ? 360 : 164;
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
		site || (card.site && selected !== i && !picking) ? undefined : sample(i, floor.positions[i])));
	const sites = $derived(selected < 0 ? [] : lots(base, floor, selected, card.pads[selected].kind === 'client', layout));
	// A resize reprojects every site. Keep the requested half-tile offset
	// and fall back to a valid neighbour while the aisle is narrow.
	let target = $state.raw<{ pad: number; by: Point }>();
	let pointHere = $state(false);
	const spot = $derived.by(() => {
		// Another building of a palette type starts on the free lot nearest the shared home.
		const at = floor.positions[selected];
		// Leave a walkway and room for the nameplates when one is free.
		const roomy = card.palette && at ? lots(base, floor, selected, false, layout, 3) : [];
		const home = card.palette && at && sites.length ? nearest(roomy.length ? roomy : sites, at.x, at.y) : sites[0];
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
	// While placing, a faint lattice shows where the ground would be laid.
	// It shares the deck's tile axes and fades out away from the ghost.
	const gridReach = 9;
	function lattice(canvas: HTMLCanvasElement, tiles: number) {
		const w = gridReach * 4 * halfTile.x, h = gridReach * 4 * halfTile.y;
		canvas.width = w;
		canvas.height = h;
		const c = canvas.getContext('2d')!;
		// An odd footprint is centered on a tile, an even one on a corner.
		const cx = w / 2 + (tiles % 2 ? halfTile.x : 0), cy = h / 2;
		const r = gridReach * 2 * halfTile.x;
		c.fillStyle = '#c5d2bb';
		for (let k = -gridReach * 2; k <= gridReach * 2; k++) {
			for (const sign of [1, -1]) {
				// Lines along one axis, stepped along the other.
				const ox = cx + k * 2 * halfTile.x / 2, oy = cy - sign * k * 2 * halfTile.y / 2;
				for (let dx = -w; dx <= w; dx++) {
					const x = Math.round(ox + dx), y = Math.round(oy + sign * dx * halfTile.y / halfTile.x);
					if (x < 0 || y < 0 || x >= w || y >= h) continue;
					const d = Math.hypot(x - w / 2, (y - h / 2) * halfTile.x / halfTile.y) / r;
					if (d >= 1) continue;
					c.globalAlpha = 0.45 * (1 - d) ** 1.5;
					c.fillRect(x, y, 1, 1);
				}
			}
		}
	}
	function paint(canvas: HTMLCanvasElement, i: number) {
		const sheet = samples[i];
		if (!sheet) return;
		canvas.width = sheet.width;
		canvas.height = sheet.height;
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
		// A right click puts the armed building back.
		function disarm(e: MouseEvent) {
			e.preventDefault();
			choose(tool);
		}
		field.addEventListener('pointermove', move);
		field.addEventListener('click', place);
		field.addEventListener('contextmenu', disarm);
		return () => {
			field.removeEventListener('pointermove', move);
			field.removeEventListener('click', place);
			field.removeEventListener('contextmenu', disarm);
		};
	});
	// A platform type is dragged out to any size. The cursor carries a 1 × 1
	// piece of platform; pressing anchors that cell and dragging grows the
	// real platform, drawn as it will stand, to the cell under the pointer.
	const sizableType = $derived.by(() => {
		const type = typeof tool === 'string' && tool.startsWith('build:') ? tool.slice(6) : undefined;
		return type && sizable(type) ? type : undefined;
	});
	type Cell = { u: number; v: number };
	let corner = $state.raw<{ a: Cell; b: Cell; dragging: boolean }>();
	// Cells sit on the same whole-tile lattice as every lot of this pad.
	const lattice0 = $derived.by(() => {
		const home = selected >= 0 ? floor.bases[selected] : undefined;
		if (!home) return;
		const tiles = floor.tiles?.[selected] ?? buildingTiles(card.pads[selected]);
		return { u: home.u - tiles / 2, v: home.v - tiles / 2 };
	});
	function cellAt(e: { clientX: number; clientY: number }): Cell | undefined {
		if (!lattice0) return;
		const p = camera.pick(e, field.getBoundingClientRect(), 0);
		return { u: lattice0.u + Math.floor(p.u - lattice0.u), v: lattice0.v + Math.floor(p.v - lattice0.v) };
	}
	const outline = $derived.by(() => {
		if (!corner || !lattice0) return;
		const { a, b, dragging } = corner;
		// Both end cells are part of the platform.
		const width = Math.min(platformMax, Math.abs(b.u - a.u) + 1), height = Math.min(platformMax, Math.abs(b.v - a.v) + 1);
		const u = b.u >= a.u ? a.u : a.u - width + 1, v = b.v >= a.v ? a.v : a.v - height + 1;
		const corners: WorldPoint[] = [[0, 0], [width, 0], [width, height], [0, height]]
			.map(([du, dv]) => atOffset({ u, v, z: 0 }, du, dv, 0));
		const points = corners.map(p => camera.project(p));
		const center = camera.project({ u: u + width / 2, v: v + height / 2, z: 0 });
		let issue = '';
		if (points.some(p => p.x < 8 || p.y < 8 || p.x > floor.b.w - 8 || p.y > floor.b.h - 8)) issue = 'Off the floor';
		else {
			const candidate = { u: u + width / 2, v: v + height / 2, z: 0 };
			const standing = floor.world.buildings.filter((_, i) => i !== selected && layout[i]);
			if (standing.some(b => b.overlaps(candidate, { tiles: width, depth: height }, 1))) issue = 'Too close to another building';
		}
		if (!issue && dragging && (width < roofMin || height < roofMin)) issue = 'At least ' + roofMin + ' × ' + roofMin;
		const du = u - lattice0.u, dv = v - lattice0.v;
		return { width, height, points, center, issue, dragging, by: { x: 2 * (du - dv), y: 2 * (du + dv) } };
	});
	// The platform as it would stand, drawn alone on a canvas the size of the floor.
	const ghost = $derived.by(() => {
		if (!outline || !sizedPreview) return;
		return sizedPreview(outline.by, { width: outline.width, height: outline.height });
	});
	function paintGhost(canvas: HTMLCanvasElement) {
		$effect(() => {
			const g = ghost;
			if (!g) return;
			printFloor(canvas, floor.b, g.plan, art, g.play, undefined, { sample: g.pad })(0, true);
		});
	}
	$effect(() => {
		if (!sizableType || selected < 0) {
			corner = undefined;
			return;
		}
		const onFloor = (target: EventTarget | null) => target instanceof HTMLCanvasElement && target.parentElement === field;
		function hover(e: PointerEvent) {
			if (corner?.dragging || e.pointerType === 'touch') return;
			const cell = onFloor(e.target) ? cellAt(e) : undefined;
			if (!cell) return void (corner = undefined);
			if (corner && corner.a.u === cell.u && corner.a.v === cell.v) return;
			corner = { a: cell, b: cell, dragging: false };
		}
		function down(e: PointerEvent) {
			if (e.button !== 0 || e.pointerType === 'touch' || !onFloor(e.target)) return;
			const start = cellAt(e);
			if (!start) return;
			const a: Cell = start;
			// The drag sizes a platform; it must not pan the floor.
			e.stopPropagation();
			corner = { a, b: a, dragging: true };
			function move(m: PointerEvent) {
				const b = cellAt(m);
				if (b && (b.u !== corner?.b.u || b.v !== corner?.b.v)) corner = { a, b, dragging: true };
			}
			function up() {
				window.removeEventListener('pointermove', move);
				window.removeEventListener('pointerup', up);
				window.removeEventListener('pointercancel', cancel);
				const plan = outline;
				corner = { a: corner?.b ?? a, b: corner?.b ?? a, dragging: false };
				// The release ends with a click; it must not also place a standard platform.
				const swallow = (c: MouseEvent) => { c.preventDefault(); c.stopPropagation(); };
				field.addEventListener('click', swallow, { capture: true, once: true });
				setTimeout(() => field.removeEventListener('click', swallow, { capture: true }), 0);
				if (plan && !plan.issue) put(selected, plan.by, { width: plan.width, height: plan.height });
			}
			function cancel() {
				window.removeEventListener('pointermove', move);
				window.removeEventListener('pointerup', up);
				window.removeEventListener('pointercancel', cancel);
				corner = undefined;
			}
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', up);
			window.addEventListener('pointercancel', cancel);
		}
		field.addEventListener('pointermove', hover);
		field.addEventListener('pointerdown', down, { capture: true });
		return () => {
			field.removeEventListener('pointermove', hover);
			field.removeEventListener('pointerdown', down, { capture: true });
		};
	});
	const tip = $derived(
		selected >= 0 && sizableType ? (outline?.dragging ? outline.width + ' × ' + outline.height + (outline.issue ? ' · ' + outline.issue : ' · Let go to build')
			: 'Drag out a ' + card.pads[selected].name + ', at least ' + roofMin + ' × ' + roofMin) :
		selected >= 0 ? 'Place ' + card.pads[selected].name :
		tool === 'remove' ? targetCable ? 'Cut ' + targetCable.label : 'Choose a building or cable to remove' :
		tool === 'fabric' ? start < 0 ? 'Choose a machine with two or more fibers' :
			'Place a 2×2 fabric panel · ' + (ghosts?.[0]?.peers.length ?? 0) + ' branches' :
		tool === 'switch' ? start < 0 ? 'Choose a machine with several fibers' :
			'Place a 1×1 switch · ' + (ghosts?.[0]?.peers.length ?? 0) + ' fibers · No extra delay or rent' :
		fiberHint ?? (tool === 'fiber' ? start < 0 ? 'Press on a building and pull a fiber to another' : card.pads[start].name + ' → Pull or click the other end' : '')
	);
</script>

{#if sizableType && outline}
	{#if ghost}<canvas class="ghost" class:bad={!!outline.issue} aria-hidden="true" {@attach paintGhost}
		style:width={floor.b.w * unit + 'px'} style:height={floor.b.h * unit + 'px'}></canvas>{/if}
	{#if outline.issue}
		<svg class="sizing" aria-hidden="true" viewBox={'0 0 ' + floor.b.w * unit + ' ' + floor.b.h * unit}
			style:width={floor.b.w * unit + 'px'} style:height={floor.b.h * unit + 'px'}>
			<polygon class="bad" points={outline.points.map(p => p.x * unit + ',' + p.y * unit).join(' ')} />
		</svg>
	{/if}
	<span class="ghost-anchor" data-foundation={selected} style:left={outline.center.x * unit + 'px'} style:top={outline.center.y * unit + 'px'}></span>
	{#if outline.dragging}
		<output class="size-label" class:danger={!!outline.issue} style:left={outline.center.x * unit + 'px'} style:top={outline.center.y * unit + 'px'}>
			{outline.width} × {outline.height}</output>
	{/if}
{/if}
{#if selected >= 0 && spot && !sizableType}
	{@const tiles = floor.tiles?.[selected] ?? buildingTiles(card.pads[selected])}
	{#key tiles}<canvas class="lattice" aria-hidden="true" {@attach (canvas) => lattice(canvas, tiles)}
		style:left={spot.point.x * unit + 'px'} style:top={(spot.point.y - groundOffset) * unit + 'px'}
		style:width={gridReach * 4 * halfTile.x * unit + 'px'} style:height={gridReach * 4 * halfTile.y * unit + 'px'}></canvas>{/key}
	<button class="foot" data-foundation={selected}
		{@attach (button) => { button.focus({ preventScroll: true }); }} aria-label={'Place ' + card.pads[selected].name}
		style:left={spot.point.x * unit + 'px'} style:top={(spot.point.y - groundOffset) * unit + 'px'}
		onkeydown={(e) => {
			if (!e.key.startsWith('Arrow')) return;
			e.preventDefault();
			const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
			const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
			aim(nearest(sites, spot.point.x + dx * 4 * halfTile.x, spot.point.y + dy * 4 * halfTile.y));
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
{#each tool === 'remove' || tool === 'fiber' ? switches : ghosts ?? [] as s}
	{@const action = tool === 'remove' ? 'Remove' : tool === 'fiber' ? 'Wire' : 'Place'}
	{@const label = action + (s.fabric ? ' fabric' : ' switch') + ' · ' + card.pads[s.owner].name}
	{@const group = s.peers.map(i => card.pads[i].name).join(', ')}
	<button class="switch" class:fabric={s.fabric} data-switch-owner={s.owner} data-bay={s.bay}
		aria-label={label + ' · ' + group}
		title={label + ' · ' + group}
		style:left={s.x * unit + 'px'} style:top={(s.y - groundOffset - 9) * unit + 'px'}
		onclick={() => tool === 'fiber' ? wireOwner(s.owner) : fitSwitch(s)}></button>
{/each}
{#each cuts as cable}
	<button class="cut" data-cut={cable.index} aria-label={'Cut ' + cable.label}
		style:left={cable.point.x * unit + 'px'} style:top={cable.point.y * unit + 'px'}
		style:width={reach * 2 + 'px'} style:height={reach * 2 + 'px'} style:clip-path={cutArea(cable.point)}
		onpointermove={() => (cutting = cable.index)} onpointerleave={() => (cutting = -1)}
		onfocus={() => (cutting = cable.index)} onblur={() => (cutting = -1)}
		onclick={() => cut(cable.index)}></button>
{/each}
<Toolbar label="Construction">
	{#snippet overlay()}
		{#if tip && (!tutorial || targetCable)}<output class:danger={targetCable}>{tip}</output>{/if}
	{/snippet}
	<ToolButton label="Buildings" help="Buildings · Choose something to build." icon="Building" data-ui="tool.buildings" data-buildings
		pressed={picking || selected >= 0 || tool === 'fabric' || (typeof tool === 'string' && tool.startsWith('build:'))} onclick={() => (picking = !picking)} />
	<ToolButton label="Switch" help="Switch · Share one trunk across up to five branches." icon="Workflow" data-ui="tool.switch" data-switch-tool
		pressed={tool === 'switch'} onclick={() => choose('switch')} />
	<ToolButton label="Fiber" help="Fiber · Press on a building and pull the cable onto another." icon="Cable" data-ui="tool.fiber" data-fiber
		pressed={tool === 'fiber'} onclick={() => choose('fiber')} />
	<ToolButton label="Remove building or cable" help="Remove a building or cut a cable." icon="Trash2" danger data-ui="tool.remove" data-remove
		pressed={tool === 'remove'} onclick={() => choose('remove')} />
</Toolbar>
<PickerWindow open={picking} title="Buildings" icon="Building" items={buildable} dismiss={() => (picking = false)}
	empty="Everything this level offers is already on the floor."
	onpick={(item) => { picking = false; choose(item.tool); }}>
	{#snippet thumb(item)}
		{#if typeof item.tool === 'number'}<canvas aria-hidden="true" {@attach (canvas) => paint(canvas, item.tool as number)}></canvas>
		{:else if item.tool !== 'fabric'}<canvas aria-hidden="true" {@attach (canvas) => paintType(canvas, item.id)}></canvas>
		{:else}<PixelIcon name="Fabric" size={48} />{/if}
	{/snippet}
</PickerWindow>
<style>
	button { display: flex; align-items: center; justify-content: center; gap: 4px; }
	button, output {
		font: var(--game-label);
		padding: 0 8px;
		color: var(--lunar-light);
		background: var(--lunar-raised);
		border: 1px solid var(--lunar-edge);
	}
	button { cursor: pointer; min-width: 38px; height: 40px; }
	button:is(:hover,:focus-visible) {
		background: var(--lunar-selected);
		border-color: currentColor;
		color: var(--lunar-sand);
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
	button.switch.fabric:is(:enabled, :hover) {
		width: max(40px, calc(94 * var(--art-unit)));
		height: max(40px, calc(66 * var(--art-unit)));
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
	.lattice { position: absolute; transform: translate(-50%, -50%); z-index: 1; }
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
		pointer-events: none; padding: 4px 8px; color: var(--lunar-sand);
	}
	output.danger { color: var(--lunar-coral); }
	.sizing { position: absolute; left: 0; top: 0; z-index: 2; pointer-events: none; }
	.sizing polygon.bad { fill: rgb(255 120 100 / .2); stroke: var(--lunar-coral, #f87); stroke-width: 2; stroke-dasharray: 6 4; }
	.ghost { position: absolute; left: 0; top: 0; z-index: 2; opacity: .8; }
	.ghost.bad { opacity: .45; filter: sepia(1) saturate(4) hue-rotate(-30deg); }
	.ghost-anchor { position: absolute; width: 1px; height: 1px; pointer-events: none; }
	output.size-label { bottom: auto; transform: translate(-50%, -50%); z-index: 3; }
	output { border: 0; padding: 1px 4px; background: var(--lunar-panel); }
</style>
