import { ethernetArt } from '../../factory/ethernet-jack';
import { machineSprite } from '../../factory/machine-sprites';
import { opposite, exitFor, coupling, tileOwners, clockwise, returnTile, isRouter, waitingIntake, type Block, type Call, type Direction, type Grid } from '../../game/resources/module-grid';
import { liftSignals } from './roof-fibers';
import { fiber } from '../fiber';
import { aperture } from '../cargo';
import { settledQueueShutter } from '../vault';
import { WorkshopCamera, halfTile } from '$lib/render/workshop-camera';
import { Platform } from '../../game/placeables/entities';
import { claimStaging, commitLamps, coupled, departureStaging, followStaging, gridDrives, inBelt, intakeInlet, liftDepth, mergeTrays, outBelt, packRack, packTrays, refusedPackMotion, replyGate, trainMotion, type Drive, type GridMotion } from './grid-motion';
import { elapsedFrames } from '../../ui/animation-frames';
import { gridCargo as cargo, gridLoad, kitFrame, pipeFrame, pipeLight, renditionFrame } from './grid-cargo';
import type { yardPainter } from './roof-yard';
import type { ProgramTrace, QueryOptions, TableReplay } from './roof-program';
import frames from './module-grid.json';

export { kitFrame };

// Project the die's 1.4-unit collar and each 3.2-unit folio from
// grid-cargo.js with the same camera tilt as the deck.
const verticalScale = Math.sqrt(1 - (halfTile.y / halfTile.x) ** 2);
const folios = [0, 1, 2, 3, 4].map(n => ({ frame: 28 + n, height: (1.4 + 3.2 * n) * verticalScale }));
const sheet = '/machines/module-grid.webp';
export { sheet as moduleArt };
export const intakeShutterArt = '/machines/intake-shutters.png';
export const packHatchArt = '/machines/pack-hatch.png';
const gate = '/machines/reply-gate.webp';
const atlas: Record<string, number[]> = frames;
const machines = [
	{ id: 'redis', sprite: machineSprite('cache'), jacket: '#dd8d75' },
	{ id: 'postgres', sprite: machineSprite('primary'), jacket: '#78bcea' },
];

export async function gridArt(kit = false, table = false) {
	const images: Record<string, HTMLImageElement> = {};
	const urls = kit ? [sheet, cargo] : [sheet, cargo, ...ethernetArt, ...machines.map(m => m.sprite.readUrl)];
	urls.push(intakeShutterArt, packHatchArt);
	if (table) urls.push(gate);
	await Promise.all(urls.map(async url => {
		const image = new Image();
		image.src = url;
		await image.decode();
		images[url] = image;
	}));
	return { images, cargo: images[cargo], atlas: images[sheet], shutters: images[intakeShutterArt] };
}
type Art = Awaited<ReturnType<typeof gridArt>>;
type Pen = CanvasRenderingContext2D;

// All parts of one machine share the camera and foot of its casting.
// Wiring selects painted ports. Motion is sampled separately per actuator.
function casting(block: Block | null, inputs = 0) {
	if (!block) return 'socket:0:0';
	const kind = block.kind;
	if (kind === 'read') return kind + ':' + block.direction + ':0';
	if (kind === 'filter' || kind === 'splitter') {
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
	if (!block?.query || (block.kind !== 'read' && block.kind !== 'query')) return;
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

export function stockCells(block: Block | null, inputs = 0) {
	const machine = registerMachine(block, inputs);
	if (block?.kind !== 'read') return [{ machine, x: 0, y: 0 }];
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
	// when a compact roof occupies less space than the two service bays.
	const longest = Math.max(width, height);
	const w = yard?.w ?? Math.max(stride.x * (width + height) + 16, stride.x * (longest + 3) + 2 * (68 + 8));
	const h = yard?.h ?? Math.max(stride.y * (width + height) + 92, stride.y * (longest + 5) + 2 * (100 + 8 - 43));
	const camera = new WorkshopCamera({ w, h });
	const origin = yard ? camera.onPlane(yard.center, 0) : { u: 0, v: 0 };
	// The roof is a Node.js platform with one cell per tile; each seat is a cell.
	const deck = new Platform('roof', 'nodejs', { ...origin, z: yard ? 0 : -28 }, undefined,
		{ tiles: width * size, depth: height * size }, { cols: width, rows: height });
	const seats = Array.from({ length: width * height }, (_, id) => ({
		id, footprint: { width: size, depth: size },
		at: deck.cellPosition({ col: id % width, row: Math.floor(id / width) }),
	}));
	const centers = seats.map(s => camera.pixel(s.at));
	const order = camera.sprites(seats).map(s => s.part.id);
	const edge = (index: number, u: number, v: number, z = -37) => camera.pixel(index === 0
		? { u: u - width * size / 2, v, z } : { u: v, v: u - height * size / 2, z });
	const services = machines.map((machine, i) => ({
		...machine, foot: edge(i, -2, -0.5, -43),
		lead: [edge(i, 0.3, 2), edge(i, -1, 2), edge(i, -1, -0.5)],
	}));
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
	return { w, h, centers, order, services, width, stride, edges };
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
	const intake = block?.kind === 'in' ? inlet ?? block.direction : undefined;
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
	if (shutter !== null && mount) paintIntakeShutters(ctx, art.shutters, mount, x, y, shutter);
}

export function paintIntakeShutters(ctx: Pen, art: Art['shutters'] | undefined, mount: typeof shutterMounts[number],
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

/** Resolve the shared belt joints and all three seats of each Call once
 * at installation. Fixed handlers and editors use the same rim as replay. */
export function gridCastings(grid: Grid, width: number, query?: QueryOptions) {
	const inputs = grid.map(() => 0);
	const outlets: { index: number; side: Direction; connected: boolean }[] = [];
	const driven: { index: number; part: string }[] = [];
	function attach(index: number, out: Direction) {
		const next = coupling(grid, width, index, out);
		const from = grid[index]!;
		const call = from.kind === 'read';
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
		if (isRouter(block)) {
			const hit = exitFor(block, true), miss = exitFor(block, false);
			attach(i, hit);
			if (miss !== hit) attach(i, miss);
		} else attach(i, block.direction);
	});
	const owners = tileOwners(grid, width)!;
	const cells = grid.map((b, i) => {
		if (owners[i] === i) {
			const inlet = b?.kind === 'in' ? intakeInlet(i, b.direction, width, grid.length) : undefined;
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
	grid: Grid, traces: readonly ProgramTrace[], kit = false, broker = false,
	yard?: ReturnType<typeof yardPainter>, query?: QueryOptions, trips?: TableReplay['trips'], paired = false, skirting = true) {
	const ctx = canvas.getContext('2d')!;
	const { w, h, centers, services, order, width } = layout;
	const { images } = art;
	const lines = kit ? [] : services.map(s => {
		const calls: Call[] = [], replies: Call[] = [];
		for (const trace of traces) for (const { call, returnOnly } of trace.steps) {
			if (call?.source !== s.id) continue;
			if (!returnOnly) calls.push(call);
			replies.push(call);
		}
		return { ...s, cable: fiber(ctx, images, s.jacket, s.lead), calls, replies };
	});
	const jacks = new Map(lines.map(line => [line.id, line.lead[0]]));
	const signals = yard?.connect(centers, grid, traces) ?? (!kit && liftSignals(
		new WorkshopCamera(layout), centers, grid, traces, (send, returning) => {
			const jack = jacks.get(send.source);
			return jack && { jack, tint: pipeLight(returning?.cargo ?? returning?.value) ?? '#fff5dc' };
		},
	));
	const { cells, inputs, owners, outlets, belts } = gridCastings(grid, width, query);
	const lamps = paired && grid.map((b, i) => b?.kind === 'read' ? {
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
		paintIntakeShutters(ctx, art.shutters, mount, x, y, settledQueueShutter(intakeWaiting[index]));
	const gates = trips && grid.map((b, i) => b?.kind === 'reply' ? replyGate(i, trips) : undefined);
	const drives: Drive[] = [];
	const loads: GridMotion[] = [];
	const holding = new Map<number, GridMotion>();
	const trailing = new Map<number, GridMotion>();
	const adjacent: (GridMotion | undefined)[] = new Array(grid.length);
	const depth = (p: GridMotion) => centers[p.index].y + p.y;
	const backToFront = (a: GridMotion, b: GridMotion) => depth(a) - depth(b) || a.index - b.index;

	return (now: number, reduced = false, tracking?: number, failed = false, outline = -1, focus?: ProgramTrace,
		blockedBy?: number, edges?: number[], trail?: number[], belt = conveyorPhase(now, reduced)) => {
		// Resizing the backing raster resets the context flags.
		ctx.imageSmoothingEnabled = false;
		ctx.clearRect(0, 0, w, h);
		yard?.floor(ctx, now, reduced);
		for (const { calls, replies, cable, foot, sprite } of lines) {
			// A disk owns one service lane. The wire can carry other
			// requests and replies while that lane is occupied.
			const working = calls.find(c => now >= c.start && now < c.end);
			const col = working ? Math.floor(6 * (now - working.start) / (working.end - working.start)) : 0;
			ctx.drawImage(images[sprite.readUrl], col * 136, working ? 132 : 0, 136, 132, foot.x - 68, foot.y - 100, 136, 132);
			cable.install();
			for (const call of calls) {
				if (now >= call.depart && now < call.arrive) cable.pulse(ctx, now - call.depart);
			}
			for (const call of replies) {
				if (now >= call.end && now < call.returned)
					cable.pulse(ctx, now - call.end, true, pipeLight(call.cargo ?? call.value) ?? '#fff5dc');
			}
		}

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
							if (!pallet.receipt && pallet.value === trace.initial) pallet.rendition = renditionFrame(trace.submission);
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
			const waiting = waitingIntake(grid, trace, now);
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
				if (!pallet.receipt && pallet.value === trace.initial) pallet.rendition = renditionFrame(trace.submission);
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
		if (gates) for (const gate of gates) {
			const lowered = gate?.sample(now, reduced, drives);
			if (lowered) loads.push(lowered);
		}
		for (const [joint, pallet] of trailing)
			if (followStaging(holding.get(joint)!, pallet, centers, layout.stride, loads)) loads.push(pallet);
		if (!reduced && belt >= 0) for (const layer of belts) layer.pose = belt;
		for (const { index, part, pose } of drives) {
			const layer = cells[index].controls.get(part);
			if (layer && !(reduced && (part === 'inlet' || part.startsWith('belt') || part.startsWith('out'))))
				layer.pose = part === 'tool' && grid[index]?.kind === 'merge' ? Math.max(0, layer.pose) | pose : pose;
		}
		if (skirting) paintDeckEdge(ctx, art, layout, 'skirt');
		paintDeckEdge(ctx, art, layout, 'rear-rim');
		for (const index of order) {
			const { x, y } = centers[index];
			const { layers, controls, jaw } = cells[index];
			paintCasting(ctx, art, cells[index], x, y, null);
			const lamp = lamps && lamps[index];
			if (lamp) stamp(ctx, art, lamp.strip, lamp.signal(now), x, y);
			const signal = gates?.[index];
			if (signal && images[gate])
				ctx.drawImage(images[gate], signal.pose * 104, inputs[index] * 80, 104, 80, x - 52, y - 46, 104, 80);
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
		const occupied = loads.some(load => load.lift > -liftDepth);
		if (skirting) paintDeckLoadWindow(ctx, art, layout, occupied);
		for (const { index, side, connected } of outlets) {
			const { x, y } = centers[index];
			paintBeltJoint(ctx, art, x, y, side, connected);
		}
		if (signals) signals(ctx, now, reduced);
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
				ctx.globalAlpha = alpha * Math.max(0, 1 + pallet.lift / (liftDepth * 1.6));
				gridLoad(ctx, art.cargo, pallet.rendition ?? frame, x, y + Math.round(-pallet.lift), false);
				ctx.globalAlpha = alpha;
			} else if (pallet.spilling === 'stall') {
				// Jammed against a module that will not take it: the tray judders in place.
				gridLoad(ctx, art.cargo, pallet.rendition ?? frame, x + (Math.floor(now / 0.6) % 2 ? 1 : -1), y, false);
			} else drawLoad(ctx, art.cargo, pallet.rendition ?? frame, x, y, pallet.lift + (filing ? rise : 0), pallet === followed);
			if (filing)
				paintPackHatch(ctx, hatchArt, grid[pallet.index]!.direction, hatches[pallet.index], center.x, center.y, true);
			const jaw = cells[pallet.index].jaw, pose = jawPoses[pallet.index];
			if (jaw && pose >= 0) stamp(ctx, art, jaw, pose, center.x, center.y);
		}
		while (register < registers.length) paintRegister(registers[register++]);
		yard?.front(ctx, reduced);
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
