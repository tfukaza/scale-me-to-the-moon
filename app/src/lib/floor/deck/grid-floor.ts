import { opposite, exitFor, coupling, tileOwners, clockwise, returnTile, isFork, waitingEthernet, type Block, type Direction, type Grid, type Trace } from '../../game/resources/module-grid';
import { aperture } from '../buildings/cargo';
import { settledQueueShutter } from '../buildings/vault';
import { WorkshopCamera, halfTile } from '$lib/floor/camera/workshop-camera';
import { Platform } from '../../game/placeables/entities';
import { type QueryOptions, claimStaging, spillDrop, commitLamps, coupled, departureStaging, followStaging, gridDrives, inBelt, ethernetInlet, liftDepth, mergeTrays, outBelt, packRack, packTrays, refusedPackMotion, trainMotion, type Drive, type GridMotion } from './grid-motion';
import { elapsedFrames } from '../../ui/animation-frames';
import { gridCargo as cargo, gridLoad, kitFrame, pipeFrame } from './grid-cargo';
import frames from './module-grid.json';

export { kitFrame };

// Project the die's 1.4-unit collar and each 3.2-unit folio from
// grid-cargo.js with the same camera tilt as the deck.
const verticalScale = Math.sqrt(1 - (halfTile.y / halfTile.x) ** 2);
const folios = [0, 1, 2, 3, 4].map(n => ({ frame: 28 + n, height: (1.4 + 3.2 * n) * verticalScale }));
const sheet = '/machines/module-grid.webp';
export { sheet as moduleArt };
export const ethernetShutterArt = '/machines/intake-shutters.png';
export const packHatchArt = '/machines/pack-hatch.png';
const atlas: Record<string, number[]> = frames;
export async function gridArt() {
	const images: Record<string, HTMLImageElement> = {};
	const urls = [sheet, cargo, ethernetShutterArt, packHatchArt];
	await Promise.all(urls.map(async url => {
		const image = new Image();
		image.src = url;
		await image.decode();
		images[url] = image;
	}));
	return { images, cargo: images[cargo], atlas: images[sheet], shutters: images[ethernetShutterArt] };
}
type Art = Awaited<ReturnType<typeof gridArt>>;
type Pen = CanvasRenderingContext2D;

// All parts of one machine share the camera and foot of its casting.
// Wiring selects painted ports. Motion is sampled separately per actuator.
function casting(block: Block | null, inputs = 0) {
	if (!block) return 'socket:0:0';
	const kind = block.kind;
	if (kind === 'query') return kind + ':' + block.direction + ':0';
	if (block.kind === 'router' || block.kind === 'splitter') {
		// The two results pick lanes relative to the physical inlet.
		const found = (exitFor(block, true) + 4 - block.direction) % 4;
		const miss = (exitFor(block, false) + 4 - block.direction) % 4;
		return kind + ':' + block.direction + ':' + (4 * found + miss);
	}
	return kind === 'reply' || kind === 'empty' ? kind + ':' + inputs
		: [kind, block.direction, inputs].join(':');
}

function stamp(ctx: Pen, art: Pick<Art, 'atlas'>, [sx, sy]: number[], pose: number, x: number, y: number) {
	ctx.drawImage(art.atlas, sx + pose * 104, sy, 104, 80, x - 52, y - 46, 104, 80);
}

export function paintPackHatch(ctx: Pen, image: CanvasImageSource | undefined, facing: Direction,
	opening: number, x: number, y: number, sill = false) {
	if (!image || opening <= 0) return;
	const row = sill ? 4 : Math.min(3, Math.ceil(opening * 4) - 1);
	ctx.drawImage(image, facing * 56, row * 56, 56, 56, x - 28, y - 34, 56, 56);
}

function paintPackRefusal(ctx: Pen, image: CanvasImageSource | undefined, facing: Direction, x: number, y: number) {
	if (image) ctx.drawImage(image, facing * 56, 5 * 56, 56, 56, x - 28, y - 34, 56, 56);
}

function selector(block: Block | null, key: string, query?: QueryOptions) {
	if (!block?.query || block.kind !== 'query') return;
	const { field, and } = block.query;
	// Each physical slot belongs to a field, independent of fit order.
	// Unbound stock has both slots empty.
	let pose = 0;
	if (query && field !== '*') {
		let bit = 1;
		for (const option of query.fields) {
			if (option.key === '*') continue;
			if (option.key === field || option.key === and) pose |= bit;
			if (bit === 2) break;
			bit = 2;
		}
	}
	return { strip: atlas[key + ':keys'], pose };
}

function stockCells(block: Block | null, inputs = 0) {
	const machine = registerMachine(block, inputs);
	if (block?.kind !== 'query') return [{ machine, x: 0, y: 0 }];
	const dir = clockwise[block.direction];
	const x = (dir === 0 || dir === 3 ? 2 : -2) * halfTile.x;
	const y = (dir < 2 ? 2 : -2) * halfTile.y;
	const near = exitFor(block, true) === dir;
	const other = exitFor(block, true) === exitFor(block, false) ? 'park' : 'miss';
	return [
		{ machine, x: -x, y: -y },
		{ machine: registerMachine(block, 0, undefined, near ? 'hit' : other), x: 0, y: 0 },
		{ machine: registerMachine(block, 0, undefined, near ? other : 'hit'), x, y },
	].sort((a, b) => a.y - b.y);
}

export function drawStock(canvas: HTMLCanvasElement, art: Pick<Art, 'atlas'> & Partial<Pick<Art, 'shutters'>>, block: Block | null) {
	const ctx = canvas.getContext('2d')!;
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	for (const { machine, x, y } of stockCells(block)) paintCasting(ctx, art, machine, x + 48, y + 41);
}

/** A tile shares its projection with the body, the touch target,
 * the conveyor joints and the packet crossing those joints. */
export function gridLayout(width: number, height: number, yard?: { w: number; h: number; center: { x: number; y: number } }) {
	const size = 1;
	const stride = { x: size * 2 * halfTile.x, y: size * 2 * halfTile.y };
	// A standalone bench also has two connected machines outside its
	// edges. Keep their full 136×132 frames and eight pixels of clearance
	// when a compact deck occupies less space than the two service bays.
	const longest = Math.max(width, height);
	const w = yard?.w ?? Math.max(stride.x * (width + height) + 16, stride.x * (longest + 3) + 2 * (68 + 8));
	const h = yard?.h ?? Math.max(stride.y * (width + height) + 92, stride.y * (longest + 5) + 2 * (100 + 8 - 43));
	const camera = new WorkshopCamera({ w, h });
	const origin = yard ? camera.onPlane(yard.center, 0) : { u: 0, v: 0 };
	// The deck is a server platform with one cell per tile; each seat is a cell.
	const deck = new Platform('deck', 'nodejs', { ...origin, z: yard ? 0 : -28 }, undefined,
		{ tiles: width * size, depth: height * size }, { cols: width, rows: height });
	const seats = Array.from({ length: width * height }, (_, id) => ({
		id, footprint: { width: size, depth: size },
		at: deck.cellPosition({ col: id % width, row: Math.floor(id / width) }),
	}));
	const centers = seats.map(s => camera.pixel(s.at));
	const order = camera.sprites(seats).map(s => s.part.id);
	const edges: Record<'skirt' | 'rim' | 'rim-light' | 'rear-rim', { x: number; y: number; frame: number[] }[]> = {
		skirt: [], rim: [], 'rim-light': [], 'rear-rim': [],
	};
	for (const index of order) {
		const p = centers[index];
		const left = index % width === 0, right = index % width === width - 1;
		const back = index < width, front = index >= width * (height - 1);
		const near = Number(right) | (Number(front) << 1);
		const rear = Number(left) | (Number(back) << 1);
		const tip = (left && front) || (right && back);
		if (near) {
			const variant = tip && near !== 3 ? ':tip:' : ':';
			edges.skirt.push({ ...p, frame: atlas['skirt:' + near] });
			edges.rim.push({ ...p, frame: atlas['rim' + variant + near] });
			edges['rim-light'].push({ ...p, frame: atlas['rim-light' + variant + near] });
		}
		if (rear) {
			const variant = tip && rear !== 3 ? ':tip:' : ':';
			edges['rear-rim'].push({ ...p, frame: atlas['rear-rim' + variant + rear] });
		}
	}
	return { w, h, centers, order, width, stride, edges };
}

/**
 * The connector housing of an Ethernet module or a Query on cell `index`, which reaches out of the deck's wall, and
 * which way. Undefined for any other module, or one not standing on the edge it faces out of.
 */
export function housingOf(grid: Grid, width: number, index: number) {
	const block = grid[index];
	if (block?.kind !== 'ethernet' && block?.kind !== 'query') return;
	const outward = block.kind === 'ethernet' ? opposite[block.direction] : block.direction;
	const col = index % width, rows = grid.length / width, row = Math.floor(index / width);
	const onEdge = outward === 0 ? col === width - 1 : outward === 1 ? row === rows - 1 : outward === 2 ? col === 0 : row === 0;
	const frame = onEdge ? atlas['housing:' + block.kind + ':' + outward] : undefined;
	return frame && { frame, outward };
}

/** Paints the housing of the connector on cell `index`, if it has one, with the cell's center at `x`, `y`. */
export function paintHousing(ctx: Pen, art: Pick<Art, 'atlas'>, grid: Grid, width: number, index: number, x: number, y: number) {
	const housing = housingOf(grid, width, index);
	if (housing) stamp(ctx, art, housing.frame, 0, x, y);
}

/** Paints the housings that reach out of the far walls (`near` false), behind the rear rim, or the near walls, over the
 * rim: of every connector, or of those on the cells `only` holds. */
export function paintHousings(ctx: Pen, art: Pick<Art, 'atlas'>, layout: ReturnType<typeof gridLayout>, grid: Grid, near: boolean, x = 0, y = 0,
	only?: ReadonlyMap<number, unknown>) {
	for (const index of layout.order) {
		if (only && !only.has(index)) continue;
		const housing = housingOf(grid, layout.width, index);
		if (!housing || (housing.outward < 2) !== near) continue;
		const p = layout.centers[index];
		stamp(ctx, art, housing.frame, 0, x + p.x, y + p.y);
	}
}

/**
 * A module about to be fitted or put down, drawn faintly where it would stand: `castings`, by cell, are the deck
 * painter's own for `grid`, the deck with the module fitted. The deck draws it in its depth order, so modules and
 * walls in front of it cover it.
 */
export interface DeckGhost {
	readonly grid: Grid;
	readonly castings: ReadonlyMap<number, ReturnType<typeof registerMachine>>;
	readonly alpha: number;
}

/** Paints the housings of a ghost's connector on the far walls (`near` false) or the near walls, faintly. */
export function paintGhostHousings(ctx: Pen, art: Pick<Art, 'atlas'>, layout: ReturnType<typeof gridLayout>, ghost: DeckGhost, near: boolean, x = 0, y = 0) {
	const alpha = ctx.globalAlpha;
	ctx.globalAlpha = alpha * ghost.alpha;
	paintHousings(ctx, art, layout, ghost.grid, near, x, y, ghost.castings);
	ctx.globalAlpha = alpha;
}

/** Only the ground floor has skirting. The gray trim shares its lip's pivot. */
export function paintDeckEdge(ctx: Pen, art: Pick<Art, 'atlas'>, layout: ReturnType<typeof gridLayout>,
	part: keyof typeof layout.edges, x = 0, y = 0) {
	for (const edge of layout.edges[part]) stamp(ctx, art, edge.frame, 0, x + edge.x, y + edge.y);
}

export function paintDeckRim(ctx: Pen, art: Pick<Art, 'atlas'>, layout: ReturnType<typeof gridLayout>,
	x: number, y: number, light = true) {
	paintDeckEdge(ctx, art, layout, 'rim', x, y);
	if (light) paintDeckEdge(ctx, art, layout, 'rim-light', x, y);
}

/** The two faces of the load window share the tip of the same deck. */
export function paintDeckLoadWindow(ctx: Pen, art: Pick<Art, 'atlas'>, layout: ReturnType<typeof gridLayout>,
	occupied: boolean, x = 0, y = 0) {
	const tip = layout.centers[layout.centers.length - 1];
	stamp(ctx, art, atlas['load-window'], Number(occupied), x + tip.x, y + tip.y);
}

type Layer = { strip: number[]; idle?: number[]; pose: number };
const drives = ['inlet', 'out0', 'out1', 'out3', 'send', 'return', 'sort0', 'sort1', 'sort3',
	'belt0', 'belt1', 'belt2', 'belt3', 'tool'];
// Project the instrument foot (13.2 or -13.2 across, 2 toward the rim)
// onto the deck's depth axis for each baked heading.
const shutterMounts = [5, -6, -5, 6, -6, 5, 6, -5].map((depth, column) => ({ depth, column }));

export function registerMachine(block: Block | null, inputs: number, query?: QueryOptions, port?: 'hit' | 'miss' | 'park', inlet?: Direction) {
	const key = port ? port + ':' + opposite[block!.direction] + ':0' : casting(block, inputs);
	const layers: Layer[] = [];
	const controls = new Map<string, Layer>();
	for (const part of drives) {
		const strip = atlas[key + ':' + part];
		if (!strip) continue;
		// A straight casting's two belt mouths drive one shared tread.
		// Resolve both labels to that layer so the second cannot overpaint it.
		const shared = part.startsWith('belt') && layers.find(active =>
			active.strip[0] === strip[0] && active.strip[1] === strip[1] && !active.idle);
		if (shared) {
			controls.set(part, shared);
			continue;
		}
		const layer = { strip, pose: -1, idle: atlas[key + ':' + part + ':idle'] };
		layers.push(layer);
		controls.set(part, layer);
	}
	const intake = block?.kind === 'ethernet' ? inlet ?? block.direction : undefined;
	const berth = intake === undefined ? undefined : atlas['intake-berth:' + intake];
	// A side outlet takes the shoulder on its side. The instrument uses
	// the other one, in the same frame as the exterior approach.
	const mount = intake === undefined ? undefined
		: shutterMounts[intake + (block?.direction === clockwise[intake] ? 4 : 0)];
	return { port, base: atlas[key], jaw: atlas[key + ':jaw'], layers, controls, intake, berth, mount, keys: port ? undefined : selector(block, key, query) };
}

const beltDirections = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
export function conveyorPhase(screenMs: number, reduced: boolean) {
	return reduced || screenMs <= 0 ? -1 : Math.floor(elapsedFrames(screenMs) / 3) % 4;
}

export function paintBeltJoint(ctx: Pen, art: Pick<Art, 'atlas'>, x: number, y: number,
	direction: Direction, connected: boolean) {
	const [dx, dy] = beltDirections[direction];
	stamp(ctx, art, atlas['joint:' + direction + ':' + Number(connected)], 0,
		x + dx * (halfTile.x - (connected ? 0 : 2)),
		y + dy * (halfTile.y - (connected ? 0 : 1)) - 11);
}

export function paintCasting(ctx: Pen, art: Pick<Art, 'atlas'> & Partial<Pick<Art, 'shutters'>>,
	cell: ReturnType<typeof registerMachine>, x: number, y: number, shutter: number | null = 0) {
	const { base, layers, berth, mount, keys } = cell;
	stamp(ctx, art, base, 0, x, y);
	for (const layer of layers) {
		if (layer.pose >= 0) stamp(ctx, art, layer.strip, layer.pose, x, y);
		else if (layer.idle) stamp(ctx, art, layer.idle, 0, x, y);
	}
	if (keys) stamp(ctx, art, keys.strip, keys.pose, x, y);
	if (berth) stamp(ctx, art, berth, 0, x, y);
	if (shutter !== null && mount) paintEthernetShutters(ctx, art.shutters, mount, x, y, shutter);
}

export function paintEthernetShutters(ctx: Pen, art: Art['shutters'] | undefined, mount: typeof shutterMounts[number],
	x: number, y: number, pose: number) {
	if (art) ctx.drawImage(art, mount.column * 56, pose * 64, 56, 64, x - 28, y - 42, 56, 64);
}

// A short steel coupling on the near rail. Offset across the deck so
// the cone on the front car doesn't obscure the whole link.
function drawbar(ctx: Pen, x: number, y: number, u: number, v: number) {
	const span = Math.abs(u - x);
	const dir = Math.sign(u - x);
	x -= 4 * dir;
	y += 2;
	v += 2;
	for (let i = 4; i <= span - 4; i++) {
		const px = x + dir * i, py = y + Math.round((v - y) * i / span);
		ctx.fillStyle = '#0c1823';
		ctx.fillRect(px, py - 2, 1, 5);
		ctx.fillStyle = '#4c888b';
		ctx.fillRect(px, py, 1, 2);
		ctx.fillStyle = '#a5ffe1';
		ctx.fillRect(px, py - 1, 1, 2);
	}
}

/** Resolve the shared belt joints and all three seats of each Query once
 * at installation. Fixed handlers and editors use the same rim as replay. */
export function gridCastings(grid: Grid, width: number, query?: QueryOptions) {
	const inputs = grid.map(() => 0);
	const outlets: { index: number; side: Direction; connected: boolean }[] = [];
	const driven: { index: number; part: string }[] = [];
	function attach(index: number, out: Direction) {
		const next = coupling(grid, width, index, out);
		const from = grid[index]!;
		const call = from.kind === 'query';
		const connected = typeof next === 'number';
		const origin = call ? returnTile(index, from.direction, out, width) : index;
		const side = call ? opposite[from.direction] : out;
		if (connected) {
			inputs[next] |= 1 << opposite[side];
			driven.push({ index: origin, part: outBelt(from, side) },
				{ index: next, part: inBelt(grid[next]!, side) });
		}
		outlets.push({ index: origin, side, connected });
	}
	grid.forEach((block, i) => {
		if (!block || block.kind === 'reply' || block.kind === 'empty') return;
		if (isFork(block)) {
			const hit = exitFor(block, true), miss = exitFor(block, false);
			attach(i, hit);
			if (miss !== hit) attach(i, miss);
		} else attach(i, block.direction);
	});
	const owners = tileOwners(grid, width)!;
	const cells = grid.map((b, i) => {
		if (owners[i] === i) {
			const inlet = b?.kind === 'ethernet' ? ethernetInlet(i, b.direction, width, grid.length) : undefined;
			return registerMachine(b, inputs[i], query, undefined, inlet);
		}
		const call = grid[owners[i]]!;
		const side = exitFor(call, true);
		const port = returnTile(owners[i], call.direction, side, width) === i ? 'hit'
			: exitFor(call, false) === side ? 'park' : 'miss';
		return registerMachine(call, 0, undefined, port);
	});
	const belts = new Set<Layer>();
	for (const { index, part } of driven) {
		const layer = cells[index].controls.get(part);
		if (layer) belts.add(layer);
	}
	return { cells, inputs, owners, outlets, belts };
}

export function gridPainter(canvas: HTMLCanvasElement, art: Art, layout: ReturnType<typeof gridLayout>,
	grid: Grid, traces: readonly Trace[], kit = false, broker = false,
	query?: QueryOptions, paired = false, skirting = true) {
	const ctx = canvas.getContext('2d')!;
	const { w, h, centers, order, width } = layout;
	const { images } = art;
	const { cells, inputs, owners, outlets, belts } = gridCastings(grid, width, query);
	const lamps = paired && grid.map((b, i) => b?.kind === 'query' ? {
		strip: atlas[casting(b) + ':proof'], signal: commitLamps(i, b.source === 'paired', traces),
	} : undefined);
	const racks = grid.map((b, i) => b?.kind === 'pack' ? packRack(i, traces, grid).sample : undefined);
	const sheets = new Uint8Array(grid.length);
	const jawPoses = new Int8Array(grid.length);
	const hatches = new Float64Array(grid.length);
	const refusing = new Uint8Array(grid.length);
	const hatchArt = images[packHatchArt];
	const intakeWaiting = new Uint8Array(grid.length);
	const buffered = new Set<number>();
	const registers = cells.flatMap(({ mount }, index) => {
		if (!mount) return [];
		const { x, y } = centers[index];
		return [{ x, y, mount, index, depth: y + mount.depth }];
	}).sort((a, b) => a.depth - b.depth);
	const paintRegister = ({ x, y, mount, index }: typeof registers[number]) =>
		paintEthernetShutters(ctx, art.shutters, mount, x, y, settledQueueShutter(intakeWaiting[index]));
	const drives: Drive[] = [];
	const loads: GridMotion[] = [];
	const holding = new Map<number, GridMotion>();
	const trailing = new Map<number, GridMotion>();
	const adjacent: (GridMotion | undefined)[] = new Array(grid.length);
	const depth = (p: GridMotion) => centers[p.index].y + p.y;
	const backToFront = (a: GridMotion, b: GridMotion) => depth(a) - depth(b) || a.index - b.index;

	return (now: number, reduced = false, tracking?: number, failed = false, outline = -1, focus?: Trace,
		blockedBy?: number, edges?: number[], trail?: number[], belt = conveyorPhase(now, reduced), ghost?: DeckGhost) => {
		// Resizing the backing raster resets the context flags.
		ctx.imageSmoothingEnabled = false;
		ctx.clearRect(0, 0, w, h);
		// Rebuild each frame from the measured spans, including on seeks.
		// Several packets may drive different parts of the same machine.
		loads.length = drives.length = 0;
		holding.clear();
		trailing.clear();
		hatches.fill(0);
		refusing.fill(0);
		intakeWaiting.fill(0);
		buffered.clear();
		let followed: GridMotion | undefined;
		for (const trace of traces) {
			if (trace.packRefusal) {
				const clearance = refusedPackMotion(trace, now, layout.stride, grid, width);
				if (clearance) {
					refusing[clearance.index] = 1;
					if (!reduced) {
						hatches[clearance.index] = clearance.opening;
						const pallet = clearance.pallet;
						if (pallet) {
							loads.push(pallet);
							if (trace === focus) followed = pallet;
						}
					}
				}
				continue;
			}
			// A solo replay can freeze on a broken contact. During a rush
			// its error stays on the ticket after the slot changes hands.
			if (now < trace.at || (traces.length > 1 && now > trace.end && !trace.parkedAtPack && !trace.parkedAtMerge)) continue;
			const waiting = waitingEthernet(grid, trace, now);
			if (waiting !== undefined && intakeWaiting[waiting] < 3 && !buffered.has(trace.id)) {
				intakeWaiting[waiting]++;
				buffered.add(trace.id);
			}
			packTrays(trace, now, layout.stride, loads);
			const { pallet } = gridDrives(trace, now, layout.stride, grid, drives, layout.width);
			mergeTrays(trace, now, layout.stride, grid, pallet, loads);
			const car = trainMotion(trace, now, layout.stride, grid, width, loads, drives);
			if (trace === focus && car) followed = car;
			if (pallet) {
				if (pallet.filing !== undefined) {
					if (reduced) pallet.lift = 0;
					else hatches[pallet.index] = Math.min(1, 4 * pallet.filing);
				}
				if (pallet.staging || departureStaging(pallet, trace, grid, width))
					claimStaging(holding, pallet, width, grid.length, trailing);
				else loads.push(pallet);
				if (trace === focus) followed = pallet;
			}
		}
		for (const pallet of holding.values()) loads.push(pallet);
		for (const [joint, pallet] of trailing)
			if (followStaging(holding.get(joint)!, pallet, centers, layout.stride, loads)) loads.push(pallet);
		if (!reduced && belt >= 0) for (const layer of belts) layer.pose = belt;
		for (const { index, part, pose } of drives) {
			const layer = cells[index].controls.get(part);
			if (layer && !(reduced && (part === 'inlet' || part.startsWith('belt') || part.startsWith('out'))))
				layer.pose = part === 'tool' && grid[index]?.kind === 'merge' ? Math.max(0, layer.pose) | pose : pose;
		}
		if (skirting) paintDeckEdge(ctx, art, layout, 'skirt');
		paintHousings(ctx, art, layout, grid, false);
		if (ghost) paintGhostHousings(ctx, art, layout, ghost, false);
		paintDeckEdge(ctx, art, layout, 'rear-rim');
		for (const index of order) {
			const { x, y } = centers[index];
			const { layers, controls, jaw } = cells[index];
			paintCasting(ctx, art, cells[index], x, y, null);
			const shade = ghost?.castings.get(index);
			if (shade) {
				const alpha = ctx.globalAlpha;
				ctx.globalAlpha = alpha * ghost!.alpha;
				paintCasting(ctx, art, shade, x, y, null);
				ctx.globalAlpha = alpha;
			}
			const lamp = lamps && lamps[index];
			if (lamp) stamp(ctx, art, lamp.strip, lamp.signal(now), x, y);
			const rack = racks[index];
			if (rack) {
				const state = rack(now);
				const filed = Math.min(folios.length - 1, state.sheets);
				const drop = reduced ? 0 : state.drop;
				const opening = hatches[index] = Math.max(hatches[index], drop);
				const facing = grid[index]!.direction;
				paintPackHatch(ctx, hatchArt, facing, opening, x, y);
				sheets[index] = drop ? filed - 1 : filed;
				if (sheets[index]) gridLoad(ctx, art.cargo, folios[sheets[index]].frame, x, y - 11);
				if (drop) {
					drawLoad(ctx, art.cargo, folios[filed].frame, x, y - 11, -24 * drop, false);
					paintPackHatch(ctx, hatchArt, facing, opening, x, y, true);
				}
				if (refusing[index]) paintPackRefusal(ctx, hatchArt, facing, x, y);
			}
			if (jaw) jawPoses[index] = controls.get('tool')?.pose ?? -1;
			for (const layer of layers) layer.pose = -1;
		}
		paintDeckRim(ctx, art, layout, 0, 0, skirting);
		paintHousings(ctx, art, layout, grid, true);
		const occupied = loads.some(load => load.lift > -liftDepth);
		if (skirting) paintDeckLoadWindow(ctx, art, layout, occupied);
		for (const { index, side, connected } of outlets) {
			const { x, y } = centers[index];
			paintBeltJoint(ctx, art, x, y, side, connected);
		}
		// The illuminated edge is part of the deck raster. A CSS polygon
		// would smooth diagonals across the machine's physical pixel grid.
		if (edges) for (const i of edges) rim(ctx, centers[i], layout.stride, false, '#75d7cf');
		if (trail) for (const i of trail) rim(ctx, centers[i], layout.stride, false, '#8bf1b6');
		if (centers[outline]) {
			if (owners[outline] !== outline || grid[outline]?.kind === 'merge')
				rim(ctx, centers[outline], layout.stride, true, '#f2c276');
			else for (let i = 0; i < owners.length; i++) {
				if (owners[i] === outline) rim(ctx, centers[i], layout.stride, false, '#f2c276');
			}
		}
		if (tracking !== undefined && centers[tracking]) {
			const marker = followed && owners[followed.index] === tracking ? followed.index : tracking;
			rim(ctx, centers[marker], layout.stride, true, failed ? '#ff9b91' : '#ffe08b');
		}
		// The next socket owns the wait. Light its sill separately from
		// the machine holding the selected cargo until the handoff.
		if (blockedBy !== undefined && centers[blockedBy])
			rim(ctx, centers[blockedBy], layout.stride, true, '#ff8561');
		loads.sort(backToFront);
		adjacent.fill(undefined);
		let register = 0;
		for (const pallet of loads) {
			while (register < registers.length && registers[register].depth < depth(pallet))
				paintRegister(registers[register++]);
			const center = centers[pallet.index];
			const x = center.x + Math.round(pallet.x);
			const filed = sheets[pallet.index];
			const rise = filed ? folios[filed].height * Math.max(0, (pallet.progress ?? 1) * 3 - 2) : 0;
			const filing = pallet.filing !== undefined && !reduced;
			const y = center.y + Math.round(pallet.y - (filing ? 0 : rise)) - 11;
			if (pallet.stream && pallet.from !== undefined) {
				const previous = adjacent[pallet.from];
				if (previous && coupled(previous, pallet)) {
					const a = centers[previous.index];
					drawbar(ctx, a.x + Math.round(previous.x), a.y + Math.round(previous.y) - 14, x, y - 3);
				}
				adjacent[pallet.from] = pallet;
			}
			const frame = kit ? kitFrame(pallet.value, pallet.receipt, broker, pallet.stamp) : pipeFrame(pallet.value) ?? 0;
			if (pallet.spilling === 'fall') {
				// Off the belt's end there is no well to sink into: the tray tips over the edge and drops in the open.
				const alpha = ctx.globalAlpha;
				ctx.globalAlpha = alpha * Math.max(0, 1 + pallet.lift / spillDrop);
				gridLoad(ctx, art.cargo, frame, x, y + Math.round(-pallet.lift), false);
				ctx.globalAlpha = alpha;
			} else if (pallet.spilling === 'stall') {
				// Jammed against a module that will not take it: the tray judders in place.
				gridLoad(ctx, art.cargo, frame, x + (Math.floor(now / 0.6) % 2 ? 1 : -1), y, false);
			} else drawLoad(ctx, art.cargo, frame, x, y, pallet.lift + (filing ? rise : 0), pallet === followed);
			if (filing)
				paintPackHatch(ctx, hatchArt, grid[pallet.index]!.direction, hatches[pallet.index], center.x, center.y, true);
			const jaw = cells[pallet.index].jaw, pose = jawPoses[pallet.index];
			if (jaw && pose >= 0) stamp(ctx, art, jaw, pose, center.x, center.y);
		}
		while (register < registers.length) paintRegister(registers[register++]);
		return occupied;
	};
}

export function rim(ctx: Pen, center: { x: number; y: number }, stride: { x: number; y: number }, front: boolean, color: string) {
	// Two small sill tabs mark the followed machine. Keep its middle
	// clear so the cursor cannot be mistaken for a belt chevron.
	if (front) {
		ctx.fillStyle = color;
		for (let side = -1; side <= 1; side += 2) ctx.fillRect(center.x + side * 9 - 2, center.y + stride.y - 5, 4, 2);
		return;
	}
	const extent = stride.x;
	ctx.fillStyle = color;
	for (let dx = -extent; dx < extent; dx++) {
		const edge = Math.round((stride.x - Math.abs(dx + 0.5)) * stride.y / stride.x);
		ctx.fillRect(center.x + dx, center.y + edge - 2, 1, 2);
		ctx.fillRect(center.x + dx, center.y - edge, 1, 2);
	}
}

function drawLoad(ctx: Pen, cargo: HTMLImageElement, frame: number, x: number, y: number, lift: number, followed: boolean) {
	if (lift <= -liftDepth) return;
	// The stroke follows the actual silhouette all the way behind the lip.
	const drop = Math.round(-lift);
	if (drop > 0) aperture(ctx, x, y, 12);
	gridLoad(ctx, cargo, frame, x, y + drop, followed);
	if (drop > 0) ctx.restore();
}
