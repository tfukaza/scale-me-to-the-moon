<script lang="ts">
	import RoofGrip from '$lib/factory/RoofGrip.svelte';
	import { roofGripPoint } from '$lib/factory/roof-grip';
	import { raisedCable, socketRise } from './floor-cable';
	import { alignedSpan } from './pixel-density';
	import { TrafficPlayback, type SlotRow } from './traffic-playback';
	import type { FloorState } from './floor-state';
	import { roofMount, roofRise, type OpenRoof } from './open-roof';
	import { serviceDeckRise } from './deck-grid';
	import { roofMin, type RoofSize } from '../game/resources/node-program';
	import { neighbor } from '../game/resources/module-grid';
	import { warning } from './floor-exhaust';
	import type { TrafficView } from '../game/traffic';
	/** Simulated ms a machine keeps its busy animation after a packet leaves it, when the host has no playhead. */
	const busyWindowMs = 300;
	/** With a playhead, the busy animation lingers this many frames of simulated time: about a quarter second. */
	const busyFrames = 15;
	import { playCableSnap } from '$lib/audio/cues';
	import { CableStretch } from '$lib/audio/cable-stretch';
	import { cableColors } from './cable-colors';
	import { buildingCableRuns, fabricFloor } from './fabric-floor';
	import { cableUnderpasses } from './cable-underpass';
	import { cablesUnder, dropSummary, linksAfterDrop, type CableDrop } from './cable-drop';
	import { cableDropTarget, cableProposal, type CablePolicy } from './cable-target';
	import OrbitalTraffic from '$lib/factory/OrbitalTraffic.svelte';
	import type { ServiceArt } from './service-art';
	import type { CacheReading } from './cache-window';
	import { publishingArt, stackLabel, stackNames } from './stack-art';
	import { machineSprite } from '$lib/factory/machine-sprites';
	import { onMount, tick, untrack } from 'svelte';
	import TrafficKey from './TrafficKey.svelte';
	import CameraControls from './CameraControls.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { computeSimplePath, interpolatePolyline, polylineLength, type Point } from '$lib/game/polyline';
	import { cameraFrame, fitPixels, inspectionSpace, zoomCenter, type ViewFrame } from './pixel-camera';
	import { reverseTurn, turnBoard, turnDirection, turnFabric, turnLink, turnOpenRoof, turnPaths, turnPoint, turnProjection, turnRims, turnSide } from './board-orbit';
	import type { Direction } from '../game/resources/module-grid';
	import { adapterInset, adapterInsetAt, modemBounds, modemClearance } from './desk-modem';
	import { podStackHeight } from './pod-art';
	import {
		boardPoint, socketRadius, pickRim, rimPoint, rimSides, rimEdge,
		cablePaths,
		clampPlacement,
		deckPlacement,
		floorAspectRatio,
		floorSize,
		project,
		unproject,
		suggestedCache,
		type CableWalls,
	} from './isometric';
	import {
		cableMismatch,
		fiberConnection,
		fiberMount,
		footprintRadius, machineGrid, platformAt, occupiedAt, nearestOpenTile, machineRadius, platformRadius, tileSize, tileCenter,
		deckBounds,

		machines,
		type Board,
		type CableRims, type Connection, type RimPort,
		type Kind,
		type Machine,
	} from './topology';

	// Rebuild on zoom changes. Keep the visible stroke thin while enlarging its grab area.
	function rimHandles(radius: number, thickness: number, halfHeight = radius) {
		return rimSides.map(side => {
			const [a, b] = rimEdge(radius, side, halfHeight);
			const width = Math.abs(a.x - b.x), rise = Math.abs(a.y - b.y);
			const upper: string[] = [], lower: string[] = [], strokeUpper: string[] = [], strokeLower: string[] = [];
			const inset = (thickness - 10) / 2;
			// The steps are mirrored here, because a flipped element would trap its two layers in one stacking order.
			const rising = (b.x - a.x) * (b.y - a.y) < 0;
			const at = (x: number) => (rising ? width - x : x) + 'px ';
			for (let x = 0; x < width; x += 2) {
				const y = 2 * Math.round((x + 1) * rise / width / 2);
				const end = Math.min(x + 2, width);
				upper.push(at(x) + y + 'px', at(end) + y + 'px');
				lower.push(at(x) + (y + thickness) + 'px', at(end) + (y + thickness) + 'px');
				strokeUpper.push(at(x) + (y + inset) + 'px', at(end) + (y + inset) + 'px');
				strokeLower.push(at(x) + (y + inset + 10) + 'px', at(end) + (y + inset + 10) + 'px');
			}
			return {
				side, left: Math.min(a.x, b.x), top: Math.min(a.y, b.y) - socketRise - thickness / 2,
				width, height: rise + thickness,
				band: 'polygon(' + upper.concat(lower.reverse()).join(',') + ')',
				stroke: 'polygon(' + strokeUpper.concat(strokeLower.reverse()).join(',') + ')',
			};
		});
	}
	const requestTiles = [0, 1, 2, 3, 4, 5];
	interface MapSimulation extends Pick<FloorState, 'readLine' | 'recentRefusal'> {
		flow: ReadonlyMap<string, number>;
		replyFlow: ReadonlyMap<string, number>;
		/** Every packet's crossings and stays. The floor plays it back at `clock`. */
		traffic?: TrafficView;
		clock?: { readonly playhead: number; readonly previous: number };
		queue(node: Machine): number;
		queueFeedback?(node: Machine): { waiting: number; rejected: number } | undefined;
		condition(id: string): string;
		cache?(id: string): CacheReading | undefined;
		slots?(id: string): readonly SlotRow[] | undefined;
		lineDown?(id:string):boolean;
		connectionIssue?(a:string,b:string):string;
		/** Explains a valid cable that carries no traffic in this design. Unlike an issue it never blocks wiring. */
		cableNote?(a:string,b:string):string;
	}
	let {
		board: installedBoard,
		sim,
		revision,
		downLink = null,
		paused,
		animatePausedWarnings = false,
		speed,
		placing,
		editable,
		wiring = true,
		inspection = true,
		guidedConnection, guideEndpoints, guideRemoval, lockedLink, rerouteOnly, showTrafficKey = true, showQueueFeedback = false, dockCamera = false,
		inspect,
		put,
		connect,
		cablePolicy,
		disconnect,
		move,
		cancel,
		highlight = '',
		selected = '',
		followSelection = true, fitBoard = false,
		suggestion: installedSuggestion,
		beginMove,
		endMove,
		cableDrop, dropOnCable,
		schematic = false,
		placePlatform,
		publishingStack = false, markedPath=[], placingArt, placingLabel, resumeTraffic, clock,
		onCameraMove,
		openRoof,
		inspectionPanel,
		roofToolbar,
		roofTransport,
		allowOrbit = false,
		viewTurn = $bindable<Direction>(0),
	}: {
		board: Board;
		sim: MapSimulation;
		openRoof?: OpenRoof;
		inspectionPanel?: HTMLElement;
		roofToolbar?: HTMLElement;
		roofTransport?: HTMLElement;
		allowOrbit?: boolean;
		viewTurn?: Direction;
		/** The simulated time to show, when the host paces the floor itself. Defaults to `sim.clock`. */
		clock?: { readonly playhead: number; readonly previous: number };
		revision: number;
		downLink?: string | null;
		paused: boolean;
		animatePausedWarnings?: boolean;
		speed: number;
		placing: Kind | null;
		editable: boolean;
		wiring?: boolean;
		inspection?: boolean;
		guidedConnection?: { from: string; to: string };
		guideRemoval?: boolean;
		rerouteOnly?: boolean;
		lockedLink?: (a: string, b: string) => boolean;
		guideEndpoints?: { from: string; to: string };
		showTrafficKey?: boolean;
		dockCamera?: boolean;
		inspect: (n: Machine) => void;
		/** `cable` is the one the new machine landed on and can join. */
		put: (x: number, y: number, cable?: Connection) => void;
		connect: (a: string, b: string, replace?: Connection, rims?: CableRims) => void;
		cablePolicy?: CablePolicy;
		disconnect?: (a: string, b: string) => void;
		move: (id: string, x: number, y: number) => void;
		cancel: () => void;
		highlight?: string;
		selected?: string;
		followSelection?: boolean; fitBoard?: boolean;
		suggestion?: Point;
		beginMove?: () => void;
		endMove?: () => void;
		/** How the machine being placed, or the placed machine `id`, would join this cable if dropped on it. */
		cableDrop?: (cable: Connection, id?: string) => CableDrop | undefined;
		/** A placed machine was let go on a cable it can join. */
		dropOnCable?: (id: string, cable: Connection) => void;
		schematic?: boolean;
		placePlatform?:(point:Point)=>void;
		resumeTraffic?:()=>void;
		publishingStack?: boolean; markedPath?:string[]; placingArt?:ServiceArt; placingLabel?:string; showQueueFeedback?: boolean;
		/** Called when the player pans or zooms the camera (not for automatic framing). */
		onCameraMove?: () => void;
	} = $props();
	const ghostArt = $derived(placingArt ?? (publishingStack && placing ? publishingArt[placing] : undefined));
	const ghostLabel = $derived(placing && stackLabel(placingLabel ?? machines[placing].name, ghostArt));
	let view: HTMLDivElement, camera: HTMLDivElement, world: HTMLDivElement, layer: HTMLDivElement;
	const installedGrid = $derived.by(() => { revision; return machineGrid(installedBoard); });
	const board = $derived(viewTurn ? turnBoard({ ...installedBoard, nodes: installedGrid }, viewTurn) : installedBoard);
	const suggestion = $derived(installedSuggestion && turnPoint(installedSuggestion, viewTurn));
	const fiberJack = $derived<RimPort>({ side: turnSide('right', viewTurn), offset: 0 });
	const shownRoof = $derived(turnOpenRoof(openRoof, viewTurn));
	let pixels = $state(1), dpr = $state(1),
		cameraWidth = $state(floorSize.width),
		cameraHeight = $state(floorSize.height),
		viewHeight = $state(floorSize.height),
		center = $state({ x: 530, y: 350 });
	let roofFrame: { host: string; space: ViewFrame } | undefined;
	function manualCameraMove() {
		roofFrame = undefined;
		onCameraMove?.();
	}
	let hovered = $state(''), focused = $state(''), rimHover = $state('');
	type Grip = { id: string; port: RimPort };
	let hoverGrip = $state.raw<Grip | null>(null), sourceGrip = $state.raw<Grip | null>(null), targetGrip = $state.raw<Grip | null>(null);
	let origin = $state('');
	let details = $state(false),
		preview = $state<Point | null>(null);
	let placementNotice = $state('');
	let reduceMotion = $state(false), animateAnyway = $state(false);
	const platforms=$derived(board.platforms?.map(p=>({...p,base:p.width})));
	function floorBounds(board: Board) {
		const pads = board.platforms;
		if (!pads?.length) return deckBounds(board);
		const x = Math.min(...pads.map(p => p.x)), y = Math.min(...pads.map(p => p.y));
		return { x, y, width: Math.max(...pads.map(p => p.x + p.width)) - x,
			height: Math.max(...pads.map(p => p.y + p.height)) - y, base: pads[0].width };
	}
	const bounds = $derived.by(() => { revision; return floorBounds(board); });
	const installedById = $derived(new Map(installedGrid.map(n => [n.id, n])));
	const grid = $derived(viewTurn ? board.nodes : installedGrid);
	const byId = $derived(new Map(grid.map(n => [n.id, n])));
	function inspectInstalled(node: Machine) {
		// A legacy machine may have a separate visual pose. Inspect the live model.
		const installed = installedBoard.nodes.find(n => n.id === node.id);
		if (installed) inspect(installed);
	}
	const onInstalledFloor = (p: Point) => turnPoint(p, reverseTurn(viewTurn));
	function installedLink(link: Connection) {
		return viewTurn ? installedBoard.links.find(wire => wire[0] === link[0] && wire[1] === link[1] && wire[2] === link[2])
			?? turnLink(link, reverseTurn(viewTurn)) : link;
	}
	// Sandbox owns a plain mutable board and signals changes with its revision.
	const nodes = $derived.by(() => {
		revision;
		const busy = new Set<string>();
		// A machine is busy while a packet is on it or moving to or from it at the playhead. The linger is measured
		// in real time, so a slow floor does not keep a machine working long after its packet has left.
		const shown = clock ?? sim.clock;
		if (sim.traffic) TrafficPlayback.busy(sim.traffic, shown?.playhead ?? sim.traffic.now,
			shown ? busyFrames * (shown.playhead - shown.previous) : busyWindowMs, busy);
		else for (const [from, to] of board.links) {
			const id = from + '>' + to;
			if ((sim.flow.get(id) ?? 0) > 0 || (sim.replyFlow.get(id) ?? 0) > 0) {
				busy.add(from);
				busy.add(to);
			}
		}
		if (sim.readLine) for (const n of board.nodes) {
			const line = sim.readLine(n.id);
			if (!line?.intake) continue;
			const age = (shown?.playhead ?? sim.traffic?.now ?? 0) - line.lastAdmission;
			if (age >= 0 && age < 600) busy.add(line.intake.from);
		}
		return board.nodes
			.map((n) => {
				const art = n.art ?? (publishingStack ? publishingArt[n.kind] : undefined);
				const line = sim.readLine?.(n.id);
				const status =
					board.publicIngress?.id === n.id ? board.publicIngress.status :
					n.kind === 'client' && !n.fixed && !fiberConnection(board, n.id).connected
						? 'Cable disconnected'
						: sim.condition(n.id) || (sim.queue(n) > 4 ? 'Queued' : '');
				return {
					id: n.id,
					kind: n.kind,
					label: stackLabel(n.label, art),
					active: busy.has(n.id),
					sprite: machineSprite(n.kind, n.level, art),
					modules: n.modules,
					moduleDescription: n.modules?.map(module => stackNames[module.art] + ' · ' + module.status).join(', '),
					fixed:n.fixed, instancePhase:n.instancePhase,copies:n.copies, cluster:n.program ? undefined : n.cluster,
					program: n.program, span: n.span,
					...project(byId.get(n.id)!),
					status,
					queue: showQueueFeedback ? sim.queueFeedback?.(n) : undefined,
					cache: n.kind === 'cache' ? sim.cache?.(n.id) : undefined,
					line,
					pressure: line && sim.recentRefusal?.(n.id) ? 'critical' as const
						: line && line.depth >= line.capacity ? 'overloaded' as const
						: warning(status),
				};
			})
			.sort((a, b) => a.y - b.y);
	});
	const roofGrid = $derived(shownRoof?.grid);
	const roofWidth = $derived(shownRoof?.width);
	const mount = $derived(roofGrid && roofWidth ? roofMount(roofGrid, roofWidth) : undefined);
	const roof = $derived(shownRoof && mount && byId.has(shownRoof.host) ? { program: shownRoof, mount } : undefined);
	const roofHost = $derived(roof?.program.host);
	const mountedRise = $derived(roofHost ? roofRise(byId.get(roofHost)?.program?.storeys) : 0);
	const closedNodes = $derived(roofHost ? nodes.filter(n => n.id !== roofHost) : nodes);
	// Traffic ticks leave cable geometry unchanged. Reuse the routed polylines until a socket moves.
	let geometryKey='', previousPaths:ReturnType<typeof cablePaths>, previousFabric: ReturnType<typeof fabricFloor> | undefined;
	let previousWalls = new Map<string, CableWalls>();
	let installedKey = '', installedPaths: ReturnType<typeof cablePaths>, installedFabric: ReturnType<typeof fabricFloor> | undefined;
	let installedWalls = new Map<string, CableWalls>();
	let underpasses: ReturnType<typeof cableUnderpasses<string>>;
	const cableGeometry = $derived.by(() => {
		revision;
		const area = floorBounds(installedBoard);
		const layout = JSON.stringify([area, installedGrid.map(n => [n.id, n.x, n.y, n.kind, n.art, n.span]),
			installedBoard.links, installedBoard.fabricWAN, installedBoard.platforms]);
		if (layout !== installedKey) {
			installedFabric = installedBoard.fabricWAN ? fabricFloor(installedBoard, installedById, area) : undefined;
			installedWalls = new Map();
			installedPaths = installedFabric?.paths ?? cablePaths(installedBoard.links, installedById, area, undefined, installedWalls);
			installedKey = layout;
		}
		const key = viewTurn + layout;
		if (key!==geometryKey) {
			previousFabric = installedFabric && turnFabric(installedFabric, viewTurn);
			previousWalls = viewTurn ? new Map([...installedWalls].map(([id, [from, to]]) =>
				[id, [turnSide(from, viewTurn), turnSide(to, viewTurn)]])) : installedWalls;
			previousPaths = previousFabric?.paths ?? (viewTurn ? turnPaths(installedPaths, viewTurn) : installedPaths);
			const foundations = [...byId.values()].map(node => ({
				...project(node), id: node.id, halfWidth: socketRadius(node), halfDepth: socketRadius(node, 'bottom'),
			}));
			for (const panel of previousFabric?.panels ?? [])
				foundations.push({ ...panel, halfWidth: tileSize, halfDepth: tileSize });
			const physical: { id: string; pts: Point[]; fabric?: boolean }[] =
				previousFabric?.physical ?? [...previousPaths].map(([id, pts]) => ({ id, pts }));
			underpasses = cableUnderpasses(foundations, physical.map(run => {
				const [from, to] = run.id.split('>');
				return { ...run, from, to };
			}));
			geometryKey=key;
		}
		return { paths: previousPaths, walls: previousWalls, fabric: previousFabric, underpasses };
	});
	const paths = $derived(cableGeometry.paths);
	const focusedCables = $derived(selected ? buildingCableRuns(selected, paths.keys(), cableGeometry.fabric?.physical) : undefined);
	const jackets = $derived(cableColors(paths));
	const routes = $derived.by(() => {
		revision;
		return board.links.flatMap((link) => {
			const [from, to] = link;
			const a = byId.get(from), b = byId.get(to);
			const id = from + '>' + to;
			const pts = paths.get(id);
			if (!a || !b || !pts) return [];
			return [{
				id, link, jacket: jackets.get(id), fixed:!!a.fixed || !!b.fixed || !!lockedLink?.(from, to), repliesBlocked: link[3] === 'block', fromLabel: a.label, toLabel: b.label, down: id === downLink || !!sim.lineDown?.(link[2]??''),
				mismatch: sim.connectionIssue?.(a.id,b.id) ?? (schematic ? '' : cableMismatch(a, b)), note: sim.cableNote?.(a.id,b.id) ?? '', pts, length: polylineLength(pts),
				tails: cableGeometry.fabric?.tails.get(id),
				panelPasses: cableGeometry.fabric?.flights.get(id)?.panelPasses,
				walls: cableGeometry.walls.get(id),
			}];
		});
	});
	const patchedCables = $derived.by(() => {
		const fabric = cableGeometry.fabric;
		if (!fabric) return undefined;
		const byLink = new Map(routes.map(route => [route.id, route]));
		return fabric.physical.map(run => {
			const [from, to] = run.id.split('>');
			const reverse = to + '>' + from;
			const own = run.members.filter(id => id === run.id || id === reverse);
			const statuses = (own.length ? own : run.members).map(id => byLink.get(id));
			return { id: run.id, pts: run.pts, walls: run.walls, jacket: run.jacket, length: polylineLength(run.pts),
				down: statuses.every(route => route?.down), mismatch: '', fixed: true, fabric: run.fabric };
		});
	});
	const corners = $derived([
		[bounds.x, bounds.y],
		[bounds.x + bounds.width, bounds.y],
		[bounds.x + bounds.width, bounds.y + bounds.height],
		[bounds.x, bounds.y + bounds.height],
	].map(([x, y]) => project({ x, y })));
	const fiberPosition = project(fiberMount);
	const fibers = $derived.by(() => nodes.filter(node => node.sprite.art === 'client').map(({ x, y }) => ({ x, y })));
	const frame = $derived({
		left: corners[3].x - 60, top: corners[0].y - 90,
		width: corners[1].x - corners[3].x + 120, height: corners[2].y - corners[0].y + 140,
	});
	const scale = $derived(pixels / dpr);
	let coarsePointer = $state(false);
	const rimThickness = $derived(Math.max(10, (coarsePointer ? 44 : 24) / scale));
	const endpointSize = $derived(Math.max(12, (coarsePointer ? 44 : 16) / scale));
	const machineRims = $derived(rimHandles(machineRadius, rimThickness));
	const platformRims = $derived(rimHandles(platformRadius, rimThickness));
	const fiberRims = $derived(rimHandles(footprintRadius('client'), rimThickness));
	const viewport = $derived(cameraFrame(cameraWidth, cameraHeight, center, scale));
	// Only the excess at the right and bottom is clipped. Panning, hit testing
	// and labels still use the visible viewport and its original top left.
	const sceneView = $derived({
		...viewport,
		width: alignedSpan(viewport.width, scale),
		height: alignedSpan(Math.ceil(viewHeight / scale), scale),
	});
	const minPixels = $derived(Math.max(1, Math.round(dpr)));
	const maxPixels = $derived(Math.max(minPixels * 4, fitPixels(cameraWidth, cameraHeight, frame, dpr)));
	const placingRadius = $derived(placing ? footprintRadius(placing, ghostArt) : machineRadius);
	function placement(p: Point, radius = placingRadius) {
		if(platforms){
			const platform = platformAt(platforms, p);
			if(!platform)return null;
			return clampPlacement(p, platform, radius);
		}
		return deckPlacement(p, bounds, radius);
	}

	const suggestedTile = $derived.by(() => {
		const tile = clampPlacement(suggestion ?? suggestedCache, bounds, placingRadius);
		return placing && !platforms && occupied(tile) ? nearestOpenTile(board, tile, placingRadius) ?? tile : tile;
	});
	const ghost = $derived(project(preview ?? suggestedTile));

	function occupied(target: Point, except?: string) {
		const moving = except && byId.get(except);
		return occupiedAt(grid, target, except, moving ? moving.span ?? footprintRadius(moving.kind, moving.art) : placingRadius);
	}


	function labelOffset(x: number) {
		if (cameraWidth > 680) return undefined;
		const screenX = (x - viewport.left) * scale;
		const margin = Math.min(78, cameraWidth / 2);
		const clamped = Math.max(margin, Math.min(cameraWidth - margin, screenX));
		return (clamped - screenX) / scale + 'px';
	}

	function pointer(e: MouseEvent | PointerEvent, rise = 0) {
		const r = world.getBoundingClientRect();
		return boardPoint({ x: e.clientX, y: e.clientY + rise * scale }, { x: r.left, y: r.top }, scale);
	}
	let drag: {
		pointerId: number;
		node?: Machine;
		px: number;
		py: number;
		x: number;
		y: number;
		start: Point;
		moved: boolean;
		repositioned: boolean;
	} | null = null;
	type CableEnd = 'source' | 'destination';
	type CableEdit = { link: Connection; end: CableEnd; id: string; anchor: Point };
	let cablePointer: {
		id: number; x: number; y: number; touch: boolean; moved: boolean; repeated: boolean; body: boolean;
		destination?: { id: string; grip: Grip | null };
	} | null = null;
	let edgeFrame = 0, lastEdgeTime = 0;
	let cableEvent: PointerEvent | undefined;
	function panCable(now: number) {
		edgeFrame = 0;
		if (!cablePointer || !cableEvent) return;
		const box = camera.getBoundingClientRect();
		const edge = (p: number, start: number, end: number) =>
			Math.max(-1, Math.min(1, (Math.max(0, p-end+28) - Math.max(0, start+28-p))/28));
		const dx = edge(cableEvent.clientX, box.left, box.right);
		const dy = edge(cableEvent.clientY, box.top, box.bottom);
		if (!dx && !dy) return;
		const distance = Math.min(32, now-lastEdgeTime) * 0.35 / scale;
		lastEdgeTime = now;
		center = {x: center.x + dx*distance, y: center.y + dy*distance};
		updateCableTip(cableEvent);
		edgeFrame = requestAnimationFrame(panCable);
	}
	const stretch = new CableStretch();
	function updateCableTip(e: PointerEvent, releasing = false) {
		const previous = over;
		const stack = document.elementsFromPoint(e.clientX, e.clientY);
		const hit = stack[0];
		cableTip = pointer(e, socketRise);
		// Ignore UI chrome, but tolerate the gaps between the sprite and its stepped rim.
		const onBoard = hit && (world.contains(hit) || hit === view.querySelector('.surface'));
		// The source leans over its neighbors, so look through its own sprite and handles.
		let direct = '';
		if (onBoard) for (const element of stack) {
			if (!element.matches('.machine, .cable-handle')) continue;
			const id = machineAt(element);
			if (!id || id === origin) continue;
			direct = id;
			break;
		}
		const n = onBoard ? cableDropTarget(grid, cableTip, scale, origin, {
			directId: direct || undefined, guidedTo: guidedConnection?.to, pointerType: e.pointerType,
		}) : undefined;
		pointedNode = n?.id ?? '';
		// Dropping on a visible stretch of rim picks that face. Dropping on the machine lets the cable choose.
		targetGrip = over && n && onRim(n, cableTip) && pinsFace(n, e, stack) ? gripAt(n, cableTip) : null;

		// Changing faces on one machine keeps the plug latched. Dropping it is not a snap-off.
		if (over !== previous) {
			stretch.stop();
			playCableSnap(!!over);
		}
		if (!over && !releasing) stretch.move(polylineLength(draftCable));
	}
	let cableEdit = $state.raw<CableEdit | null>(null);
	let pointedCable = $state('');
	let focusedCable = $state('');
	let cableTip = $state<Point | null>(null);
	let pointedNode = $state('');
	function proposalFor(id: string) {
		return cableProposal(byId.get(origin), byId.get(id), paths, cableEdit, cablePolicy, guidedConnection?.to);
	}
	const proposal = $derived(proposalFor(pointedNode));
	const over = $derived(proposal?.allowed ? pointedNode : '');
	let suppress = false, movingNode = $state('');
	// Where a pull on the modem began. The browser ends that drag with a click on the modem, wherever the pointer went.
	let pulled: { x: number; y: number } | null = null;

	function machineAt(hit: Element | null) {
		const node = hit?.closest<HTMLElement>('[data-id], [data-cable-node]');
		if (!node || !world.contains(node)) return '';
		return node.dataset.id ?? node.dataset.cableNode ?? '';
	}
	function gripAt(n: Machine, p: Point, side?: RimPort['side']): Grip {
		return { id: n.id, port: pickRim(n, socketRadius(n), p, side, socketRadius(n, 'bottom')) };
	}
	// The topmost machine drawn under the pointer, whatever handle lies over it.
	function spriteAt(e: PointerEvent, stack = document.elementsFromPoint(e.clientX, e.clientY)) {
		for (const element of stack)
			if (element.classList.contains('machine') && world.contains(element)) return byId.get(machineAt(element));
	}
	// Within the grab band on either side of the footprint edge, in board units.
	function onRim(n: Machine, p: Point) {
		const gap = Math.max(Math.abs(p.x - n.x) - socketRadius(n), Math.abs(p.y - n.y) - socketRadius(n, 'bottom'));
		return Math.abs(gap) <= rimThickness / 1.75 + 1;
	}
	// A face is pinned by pointing at rim the player can see. The compact fiber head has a single jack,
	// and a grab through a sprite says which machine, not which face.
	function pinsFace(n: Machine, e: PointerEvent, stack?: Element[]) {
		return footprintRadius(n.kind, n.art) >= machineRadius && !spriteAt(e, stack);
	}
	function pointGrip(n: Machine, e: PointerEvent) {
		if (cablePointer || drag) return;
		rimHover = n.id;
		const grip = pinsFace(n, e) ? gripAt(n, pointer(e, socketRise)) : null;
		if (hoverGrip?.id !== grip?.id || hoverGrip?.port.side !== grip?.port.side || hoverGrip?.port.offset !== grip?.port.offset) hoverGrip = grip;
	}
	// Whether a floor point lies under a machine's sprite, by the same hexagon its button is clipped to.
	function behindSprite(n: Machine, p: Point) {
		if (footprintRadius(n.kind, n.art) < machineRadius) return false;
		const at = project(n);
		const rise = n.cluster?.kind === 'host' ? Math.max(0, podStackHeight(n.cluster.pods) - 28)
			: machineSprite(n.kind, n.level, n.art ?? (publishingStack ? publishingArt[n.kind] : undefined)).rise;
		const origin = 87 + rise, height = 112 + rise;
		const x = (p.x - at.x + 49) / 98, y = p.y - at.y + origin;
		if (x <= 0 || x >= 1) return false;
		const top = x < 0.06 ? origin + (0.34 * height - origin) * x / 0.06
			: x < 0.5 ? 0.34 * height * (0.5 - x) / 0.44
			: x < 0.94 ? 0.3 * height * (x - 0.5) / 0.44
			: 0.3 * height + (origin - 0.3 * height) * (x - 0.94) / 0.06;
		const bottom = height - (height - origin) * Math.abs(x - 0.5) / 0.5;
		return y > top && y < bottom;
	}
	// A cable is picked up by its plug, or where it comes out from behind its own machine.
	function cableGrab(route: (typeof routes)[number], source: boolean) {
		const optical = raisedCable(route.pts);
		const at = (px: number) => interpolatePolyline(optical.pts, optical.length ? (source ? px : optical.length - px) / optical.length : 0);
		const n = byId.get(route.link[source ? 0 : 1]);
		if (coarsePointer || !n) return at(Math.min(optical.length / 3, Math.max(12, 14 / scale)));
		const reach = Math.min(72, optical.length * 0.4);
		let px = Math.min(3, reach), point = at(px);
		// The barrel projects outward from the wall. Center the grab area
		// on its collar, leaving the flanking rim free for new leads.
		if (!behindSprite(n, point)) return at(Math.min(5, reach));
		while (px < reach) {
			px = Math.min(reach, px + 4);
			point = at(px);
			if (!behindSprite(n, point)) return at(Math.min(reach, px + 6));
		}
		return point;
	}
	// Reveal the closest footprint before the pointer reaches its rim.
	function nearbyMachine(e: PointerEvent) {
		const p = pointer(e, socketRise);
		let closest = '', distance = 0;
		for (const n of grid) {
			if (n.fixed || n.id === roofHost) continue;
			const gap = Math.max(Math.abs(p.x - n.x) - socketRadius(n), Math.abs(p.y - n.y) - socketRadius(n, 'bottom'));
			if (gap <= 24 && (!closest || gap < distance)) {
				closest = n.id;
				distance = gap;
			}
		}
		return closest;
	}
	function selectedRims() {
		const rims: CableRims = {};
		if (sourceGrip) rims[sourceGrip.id] = sourceGrip.port;
		if (targetGrip) rims[targetGrip.id] = targetGrip.port;
		return sourceGrip || targetGrip ? rims : undefined;
	}
	const activeRim = $derived.by(() => {
		const grip = targetGrip ?? sourceGrip ?? hoverGrip;
		const n = grip && byId.get(grip.id);
		if (!grip || !n || !editable || placing || n.id === roofHost) return;
		const radius = footprintRadius(n.kind,n.art);
		const snapped = snappedCable?.paths.get(snappedCable.id);
		const end = snappedCable?.id.split('>').indexOf(n.id);
		const socket = snapped && end !== undefined && end >= 0
			? snapped[end === 0 ? 0 : snapped.length - 1] : project(rimPoint(n, socketRadius(n, grip.port.side), grip.port, socketRadius(n, grip.port.side === 'left' || grip.port.side === 'right' ? 'bottom' : 'right')));
		return { center: project(n), radius, span: n.span, side: grip.port.side, socket };
	});
	const draggingCable = $derived(cableTip !== null);
	const movingCableId = $derived(draggingCable ? cableEdit?.id : undefined);
	const pairHint = $derived(guideEndpoints ?? guidedConnection);
	const hintId = $derived(pairHint && pairHint.from + '>' + pairHint.to);
	let cachedHint = '', hintPoints: Point[] | undefined;
	const guidePath = $derived.by(() => {
		if (!pairHint || !hintId || !editable || !wiring || placing || draggingCable) return;
		if (guideRemoval) return paths.get(hintId);
		if (paths.has(hintId) || !byId.has(pairHint.from) || !byId.has(pairHint.to)) return;
		const key = geometryKey + hintId;
		if (cachedHint !== key) {
			cachedHint = key;
			hintPoints = cablePaths([...board.links, [pairHint.from, pairHint.to]], byId, bounds).get(hintId);
		}
		return hintPoints;
	});
	let hit = $state.raw<{id: string; x: number; y: number}>();
	const highlightedCable = $derived(!origin && editable && wiring && !placing && !movingNode && disconnect
		? routes.find(route => !route.fixed && route.id === (pointedCable || hit?.id || focusedCable || (guideRemoval && hintId))) : undefined);
	function pointCable(e: MouseEvent) {
		if (e.target instanceof Element && e.target.closest('.cut-wire')) return;
		if (!editable || !wiring || !disconnect || placing || origin || drag || !(e.target instanceof Element && e.target.matches('.surface'))) {
			hit = undefined;
			return;
		}
		const r = world.getBoundingClientRect();
		const x = (e.clientX - r.left) / scale, y = (e.clientY - r.top) / scale;
		let best = ((coarsePointer ? 15 : 9) / scale) ** 2;
		let nearest: typeof hit;
		let shared = false;
		for (const route of routes) {
			if (route.fixed) continue;
			const points = raisedCable(route.pts).pts;
			for (let i = 1; i < points.length; i++) {
				const a = points[i - 1], b = points[i], dx = b.x - a.x, dy = b.y - a.y;
				const t = Math.max(0, Math.min(1, ((x-a.x)*dx + (y-a.y)*dy) / (dx*dx + dy*dy || 1)));
				const px = a.x + t*dx, py = a.y + t*dy;
				const distance = (x-px)**2 + (y-py)**2;
				if (distance < best - 1e-6) {
					best = distance;
					nearest = {id: route.id, x: px, y: py};
					shared = false;
				} else if (nearest && route.id !== nearest.id && Math.abs(distance - best) <= 1e-6) shared = true;
			}
		}
		hit = shared ? undefined : nearest;
	}
	export function focusWire(from: string, remove: boolean) {
		view.querySelector<HTMLButtonElement>(remove ? '.cut-wire' : '[data-cable-source="' + CSS.escape(from) + '"]')?.focus({preventScroll:true});
	}
	const snappedCable = $derived.by(() => {
		if (!draggingCable || !proposal?.allowed) return null;
		const { from, to, id } = proposal;
		const links = board.links.slice();
		const index = cableEdit ? links.indexOf(cableEdit.link) : links.length;
		links[index < 0 ? links.length : index] = [from.id, to.id, undefined, undefined, selectedRims()];
		return { id, paths: cablePaths(links, byId, bounds) };
	});
	// A machine carried over the floor, with the cables as they run when it is not in their way.
	let carried = $state.raw<{ id: string; paths: ReturnType<typeof cablePaths> } | null>(null);
	function lift(id: string) {
		const rest = new Map(byId);
		rest.delete(id);
		return { id, paths: cablePaths(board.links.filter(([a, b]) => a !== id && b !== id), rest, bounds) };
	}
	// Stands in for the machine being placed, which has no id until it lands.
	const ghostId = 'placing';
	/** The cable a machine standing on this tile would join. `id` names a placed machine; without it, the one being placed. */
	function landingAt(tile: Point, id?: string) {
		const under = id ? carried?.paths : paths;
		if (!cableDrop || !under) return;
		for (const key of cablesUnder(under, tile)) {
			const route = routeById.get(key);
			const drop = route && !route.fixed ? cableDrop(installedLink(route.link), id) : undefined;
			if (route && drop) return { cable: route.link, drop, id: id ?? ghostId, x: tile.x, y: tile.y };
		}
	}
	const routeById = $derived(new Map(routes.map(route => [route.id, route])));
	const landing = $derived.by(() => {
		revision;
		if (!editable) return;
		if (placing) {
			if (!preview && !suggestion) return;
			const tile = preview ?? suggestedTile;
			return occupied(tile) ? undefined : landingAt(tile);
		}
		const node = carried ? byId.get(carried.id) : undefined;
		return node ? landingAt(node, node.id) : undefined;
	});
	const landingHint = $derived.by(() => {
		if (!landing) return '';
		const summary = dropSummary(board, landing.drop, landing.cable);
		return summary[0].toUpperCase() + summary.slice(1);
	});
	// The cables as they will run once the machine in hand is let go. Traffic ticks reuse the routed runs.
	let landedKey = '', landedPaths: ReturnType<typeof cablePaths>;
	const landed = $derived.by(() => {
		if (!landing) return;
		const { cable, drop, id, x, y } = landing;
		const stations = placing
			? new Map(byId).set(id, { id, kind: placing, label: ghostLabel || '', art: ghostArt, level: 1, x, y })
			: byId;
		const links = linksAfterDrop(board.links, id, cable, drop);
		const key = JSON.stringify([geometryKey, id, x, y, cable[0], cable[1], drop]);
		if (key !== landedKey) { landedPaths = cablePaths(links, stations, bounds); landedKey = key; }
		const colors = cableColors(landedPaths);
		return links.flatMap(link => {
			const wire = link[0] + '>' + link[1], pts = landedPaths.get(wire);
			if (!pts) return [];
			const known = routeById.get(wire);
			return [known ? { ...known, pts, walls: undefined, length: polylineLength(pts) } : {
				id: wire, link, jacket: colors.get(wire), fixed: false, repliesBlocked: false,
				fromLabel: stations.get(link[0])?.label ?? '', toLabel: stations.get(link[1])?.label ?? '',
				down: false, mismatch: '', note: '', pts, length: polylineLength(pts),
			}];
		});
	});
	const visibleRoutes = $derived.by(() => {
		if (landed) return landed;
		if (!movingCableId && (!snappedCable || snappedCable.paths === paths)) return routes;
		return routes.flatMap(route => {
			if (route.id === movingCableId) return [];
			const pts = snappedCable?.paths.get(route.id);
			return [pts && pts !== route.pts ? { ...route, pts, walls: undefined, length: polylineLength(pts) } : route];
		});
	});
	const draftCable = $derived.by(() => {
		const from = byId.get(origin);
		if (!from || !cableTip || over === origin) return [];
		const hoverRoute = snappedCable?.paths.get(snappedCable.id);
		if (hoverRoute) return hoverRoute;
		const radius = footprintRadius(from.kind,from.art);
		const port = sourceGrip?.port ?? (radius < machineRadius ? fiberJack : pickRim(from, radius, cableTip));
		const fixed = cableEdit ? unproject(cableEdit.anchor) : rimPoint(from, socketRadius(from), port);
		const tipSide = pickRim(cableTip, radius, fixed).side;
		return computeSimplePath(fixed, port.side, cableTip, tipSide).map(project);
	});
	function clearCable() {
		stretch.stop();
		cancelAnimationFrame(edgeFrame);
		edgeFrame = 0;
		cableEvent = undefined;
		cablePointer = null;
		cableEdit = null;
		origin = pointedNode = '';
		sourceGrip = targetGrip = hoverGrip = null;
		rimHover = '';
		cableTip = null;
	}
	$effect(() => {
		if (origin && (!editable || !wiring || placing || !byId.has(origin))) clearCable();
	});
	function prepareCable(from: string, edit: CableEdit | null = null) {
		if (!editable || !wiring || placing || (guidedConnection && from !== guidedConnection.from)) return false;
		clearCable();
		origin = from;
		cableEdit = edit;
		return true;
	}
	// `body` marks a press on the machine itself instead of its rim.
	function startCable(e: PointerEvent, from: string, edit?: CableEdit, body = false) {
		if (!e.isPrimary || e.button !== 0 || !editable || !wiring || placing || drag || cablePointer) return;
		const touch = e.pointerType === 'touch';
		const destinationTap = !edit && !!origin && origin !== from;
		const repeated = touch && !edit && origin === from;
		const n = byId.get(from);
		if (!n || (!destinationTap && !prepareCable(from, edit))) return;
		e.preventDefault();
		const grip = gripAt(n, edit ? unproject(edit.anchor) : pointer(e, socketRise));
		const pinned = !body && pinsFace(n, e);
		if (!destinationTap && pinned) sourceGrip = grip;
		if (edit) {
			const fixed = unproject(edit.anchor);
			const side = grip.port.side;
			sourceGrip = { id: from, port: edit.link[4]?.[from] ?? {
				side, offset: side === 'left' || side === 'right' ? fixed.y - n.y : fixed.x - n.x
			} };
		}
		cablePointer = {
			id: e.pointerId, x: e.clientX, y: e.clientY, touch, moved: false, repeated, body,
			destination: destinationTap ? { id: from, grip: pinned ? grip : null } : undefined,
		};
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	function finishCable(to: string, dropOnFloor = false) {
		const edit = cableEdit;
		const plan = to === pointedNode ? proposal : proposalFor(to);
		const rims = selectedRims();
		clearCable();
		if (!editable || !wiring) return;
		if (plan) {
			if (!plan.allowed) return cablePolicy?.reject?.(plan.issue);
			const source = plan.from.id, dest = plan.to.id;
			if (!edit || edit.link[0] !== source || edit.link[1] !== dest || rims?.[to])
				connect(source, dest, edit ? installedLink(edit.link) : undefined, turnRims(rims, reverseTurn(viewTurn)));
		} else if (dropOnFloor && edit) {
			const [source, dest, id] = edit.link;
			if (board.links.some(([a, b, installation]) => a === source && b === dest && installation === id))
				disconnect?.(source, dest);
		}
	}
	function down(e: PointerEvent, n?: Machine) {
		if (!e.isPrimary || e.button !== 0 || drag || cablePointer) return;
		suppress = false;
		pulled = null;
		hit = undefined;
		if (!n) clearCable();
		if (n?.fixed) return;
		if (n?.kind === 'client') {
			// The modem stays where the fiber lands, so dragging it can only mean pulling a cable.
			// With another source armed, the click that follows completes that cable instead.
			if (!origin || origin === n.id) {
				startCable(e, n.id, undefined, true);
				if (cablePointer) pulled = { x: e.clientX, y: e.clientY };
			}
			return;
		}
		if (n && !editable) return;
		drag = {
			pointerId: e.pointerId, node: n, px: e.clientX, py: e.clientY,
			x: n?.x ?? center.x, y: n?.y ?? center.y, start: pointer(e), moved: false, repositioned: false,
		};
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}

	function moving(e: PointerEvent) {
		// The button came up somewhere this page could not see it.
		if (!e.buttons && (e.pointerId === cablePointer?.id || e.pointerId === drag?.pointerId)) {
			release(e, false);
			return;
		}
		if (e.pointerId === cablePointer?.id) {
			cablePointer.moved ||= movedFrom(e, cablePointer.x, cablePointer.y);
			if (!cablePointer.moved || cablePointer.destination) return;
			updateCableTip(e);
			cableEvent = e;
			if (!edgeFrame) {
				lastEdgeTime = performance.now();
				edgeFrame = requestAnimationFrame(panCable);
			}
			return;
		}
		if (!drag || drag.pointerId !== e.pointerId) return;
		const dx = e.clientX - drag.px,
			dy = e.clientY - drag.py;
		if (!drag.moved && movedFrom(e, drag.px, drag.py)) {
			drag.moved = true;
			clearCable();
			movingNode = drag.node?.id ?? '';
		}
		if (!drag.moved) return;
		if (drag.node) {
			const p = pointer(e);
			const point={x:drag.x+p.x-drag.start.x,y:drag.y+p.y-drag.start.y};
			const radius = footprintRadius(drag.node.kind, drag.node.art);
			const deck = platforms ? platformAt(platforms, point) : bounds;
			if (!deck) return;
			const span = drag.node.span;
			const target = span ? {
				x: tileCenter(point.x, deck.x, span.width / 2),
				y: tileCenter(point.y, deck.y, span.height / 2),
			} : platforms ? placement(point, radius) : clampPlacement(point, bounds, radius);
			if (!target) return;
			if (span && (target.x - span.width / 2 < deck.x || target.x + span.width / 2 > deck.x + deck.width ||
				target.y - span.height / 2 < deck.y || target.y + span.height / 2 > deck.y + deck.height)) return;
			const current = byId.get(drag.node.id);
			if ((current?.x === target.x && current.y === target.y) || occupied(target, drag.node.id)) return;
			if (!drag.repositioned) {
				beginMove?.();
				drag.repositioned = true;
				carried = cableDrop ? lift(drag.node.id) : null;
			}
			const installed = onInstalledFloor(target);
			move(drag.node.id, installed.x, installed.y);
		} else {
			center = { x: drag.x - dx / scale, y: drag.y - dy / scale };
			manualCameraMove();
		}
	}
	function movedFrom(e: PointerEvent, x: number, y: number) {
		return Math.abs(e.clientX - x) + Math.abs(e.clientY - y) > 4;
	}
	// Sorting the floor by depth moves its elements, and a moved element drops its capture while the button is still held.
	function retake(e: PointerEvent) {
		const element = e.target;
		if (!(element instanceof Element) || !element.isConnected) return false;
		try {
			element.setPointerCapture(e.pointerId);
			return true;
		} catch {
			return false;
		}
	}
	function up(e: PointerEvent) {
		// A release clears the gesture before its capture goes, so a capture lost mid-gesture is not a release.
		const live = e.pointerId === cablePointer?.id || e.pointerId === drag?.pointerId;
		if (e.type === 'lostpointercapture' && live && retake(e)) return;
		release(e, e.type === 'pointerup');
	}
	function release(e: PointerEvent, completed: boolean) {
		const cable = cablePointer;
		if (cable?.id === e.pointerId) {
			const moved = cable.moved || movedFrom(e, cable.x, cable.y);
			if (!completed) clearCable();
			else if (cable.destination) {
				if (moved) clearCable();
				else {
					targetGrip = cable.destination.grip;
					finishCable(cable.destination.id);
				}
			} else if (moved) {
				// Keep the audible lock and its exact socket through mouse-up jitter.
				// A fast flick can still release somewhere we never saw a move for.
				if (!over || !cableEvent || movedFrom(e, cableEvent.clientX, cableEvent.clientY)) updateCableTip(e, true);
				finishCable(pointedNode, !pointedNode && document.elementFromPoint(e.clientX, e.clientY) === view.querySelector('.surface'));
			} else if (cable.body) {
				// A press on the machine that never moved is a click. Leave it to the click handler.
				clearCable();
				suppress = cable.repeated;
			} else {
				const rerouting = !!cableEdit;
				// A rim can lie over a sprite. A click there still belongs to the machine drawn under it.
				const under = rerouting || cable.repeated ? undefined : spriteAt(e);
				if (cable.touch && !cable.repeated && !rerouting && !under) {
					// Keep the selected source, without keeping the pointer captured.
					cablePointer = null;
					cableTip = null;
				} else {
					clearCable();
					if (under && inspection) inspectInstalled(under);
				}
			}
		}
		if (drag?.pointerId === e.pointerId) {
			suppress = drag.moved || movedFrom(e, drag.px, drag.py) || !completed;
			if (suppress) clearCable();
			if (drag.repositioned) {
				// Letting go on a cable joins it. A gesture the browser took away does not.
				if (completed && landing && drag.node) dropOnCable?.(drag.node.id, installedLink(landing.cable));
				endMove?.();
			}
			drag = null;
			movingNode = '';
			carried = null;
		}
	}
	export function resetTool() {
		cancel();
		placementNotice = '';
		preview = null;
		clearCable();
	}
	export function dismissCable() {
		if (!origin) return false;
		clearCable();
		return true;
	}
	export function focusCableSource(id: string) {
		// The open grid replaces this host's rim handles. Keep the same
		// connection tool available from its inspector.
		if (id === roofHost) {
			if (origin === id) clearCable();
			else if (prepareCable(id)) focusRoof(id);
			return;
		}
		world.querySelector<HTMLButtonElement>('[data-teach="cable:' + CSS.escape(id) + '"]')
			?.focus({ preventScroll: true });
	}
	export const controls = {
		get source() { return origin; },
		get cable() { return cableEdit?.id ?? ''; },
		get placementError() { return placing ? placementNotice : ''; },
		get toolHint() {
			if (placing) return 'Place ' + ghostLabel + ' · ' + (landingHint || 'Choose a free tile');
			if (origin && proposal) return proposal.from.label + ' → ' + proposal.to.label + (proposal.issue ? ' · ' + proposal.issue : '');
			if (origin) return cableEdit
				? 'Drop on a machine to reroute or on the floor to disconnect'
				: 'Select a highlighted machine to connect';
			return '';
		},
		get active() {
			return placing ? 'build' : 'select';
		},
		get details() {
			return details;
		},
		get canZoomOut() {
			if (fitBoard || board.bays?.length || platforms) return pixels > overviewPixels();
			return pixels > minPixels;
		},
		get canZoomIn() { return pixels < maxPixels; },
		get rotateView() { return allowOrbit && installedBoard.platforms?.length ? rotateView : undefined; },
		get canRotate() { return !drag && !cablePointer && !resizeDrag; },
		zoomBy,
		fitNetwork,
		toggleDetails() {
			details = !details;
		},
	};
	export function dismissTool() {
		if (!placing) return dismissCable();
		resetTool();
		return true;
	}
	export function focusNode(id: string, zoom = false) {
		if (id === roofHost) return focusRoof(id);
		const node = byId.get(id);
		if (node && zoom) { pixels=cameraPixels(Math.max(dpr,1)); center=project(node); }
		else if (node) reveal(project(node));
		world.querySelector<HTMLButtonElement>('[data-id="' + CSS.escape(id) + '"]')?.focus({ preventScroll: true });
	}
	function equipmentSpace(width: number, height: number) {
		const cameraBox = camera.getBoundingClientRect();
		const bar = roofToolbar?.getBoundingClientRect();
		const transport = roofTransport?.getBoundingClientRect();
		const panel = inspectionPanel?.getBoundingClientRect();
		const top = bar ? Math.min(cameraHeight - 1, Math.max(0, bar.bottom - cameraBox.top)) : 0;
		const bottom = transport ? Math.max(top + 1, Math.min(cameraHeight, transport.top - cameraBox.top)) : cameraHeight;
		return inspectionSpace({ left: 0, top, width: cameraWidth, height: bottom - top },
			panel && { x: panel.left - cameraBox.left, y: panel.top - cameraBox.top }, width, height);
	}
	export function frameRoof(id: string, chromeChanged = false) {
		const node = byId.get(id);
		if (!node) return;
		const at = project(node);
		const span = node.span;
		const width = span ? (span.width + span.height) * 24 / tileSize : 192;
		const rise = serviceDeckRise + roofRise(node.program?.storeys);
		const height = width * floorAspectRatio + rise + 42;
		const available = equipmentSpace(width + 38, height);
		if (chromeChanged && roofFrame?.host === id) {
			const previous = roofFrame.space;
			// A short score row can give the floor back space for a frame.
			// Keep the last fit until the controls actually encroach on it.
			if (available.left <= previous.left && available.top <= previous.top &&
				available.left + available.width >= previous.left + previous.width &&
				available.top + available.height >= previous.top + previous.height) return;
		}
		roofFrame = { host: id, space: available };
		const fit = Math.min(2, available.width / (width + 38), available.height / height);
		pixels = Math.min(maxPixels, Math.max(1, Math.floor(fit * dpr)));
		center = {
			x: at.x + ((cameraWidth - available.width) / 2 - available.left) / scale,
			y: at.y - (rise + 20) / 2 + ((cameraHeight - available.height) / 2 - available.top) / scale,
		};
	}
	$effect(() => {
		const host = roofHost;
		const chrome = [roofToolbar, inspectionPanel, roofTransport];
		if (!host) return;
		// The replay results can make the transport taller and raise a
		// bottom inspector. Refit only while the camera follows this roof.
		const observer = new ResizeObserver(() => {
			void tick().then(() => {
				if (roofFrame?.host === host && roofHost === host) frameRoof(host, true);
			});
		});
		for (const element of chrome) if (element) observer.observe(element);
		return () => observer.disconnect();
	});
	export function focusRoof(id: string) {
		frameRoof(id);
		void tick().then(() => {
			if (roofHost !== id) return;
			const selected = world.querySelector<HTMLButtonElement>('.roof-cell[aria-pressed="true"]');
			(selected ?? world.querySelector<HTMLButtonElement>('.roof-cell'))?.focus({ preventScroll: true });
		});
	}
	function rotateView() {
		if (drag || cablePointer || resizeDrag) return;
		const follow = roofFrame?.host;
		const pivot = turnProjection(center, 1);
		clearCable();
		hit = undefined;
		preview = null;
		manualCameraMove();
		viewTurn = turnDirection(viewTurn, 1);
		center = pivot;
		if (follow) void tick().then(() => { if (roofHost === follow) frameRoof(follow); });
		else if (inspectionPanel && byId.get(selected)?.kind === 'client') frameModem(selected);
	}
	type ResizeAxis = keyof RoofSize;
	let resizeDrag: { pointer: number; host: string; axis: ResizeAxis; start: number; original: RoofSize } | undefined;
	let roofPreview = $state<{ host: string; size: RoofSize; issue: string }>();
	function beginRoofResize(e: PointerEvent, axis: ResizeAxis) {
		const program = openRoof;
		if (!program?.resize || !e.isPrimary || e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		program.resize.begin();
		dismissCable();
		const at = onInstalledFloor(pointer(e));
		resizeDrag = { pointer: e.pointerId, host: program.host, axis,
			start: axis === 'width' ? at.x : at.y, original: program.resize.size };
		if (e.currentTarget instanceof HTMLElement) {
			e.currentTarget.focus({ preventScroll: true });
			e.currentTarget.setPointerCapture(e.pointerId);
		}
	}
	function resizeTarget(e: PointerEvent) {
		const drag = resizeDrag, program = openRoof;
		if (!drag || drag.pointer !== e.pointerId || !program?.resize || program.host !== drag.host) return;
		const at = onInstalledFloor(pointer(e));
		const delta = Math.round(((drag.axis === 'width' ? at.x : at.y) - drag.start) / tileSize);
		const tiles = Math.max(roofMin, drag.original[drag.axis] + delta);
		return tiles === drag.original[drag.axis] ? undefined : { ...drag.original, [drag.axis]: tiles };
	}
	function previewRoofResize(e: PointerEvent) {
		const size = resizeTarget(e);
		if (!size) { roofPreview = undefined; return; }
		if (roofPreview?.size.width === size.width && roofPreview.size.height === size.height) return;
		roofPreview = { host: openRoof!.host, size, issue: openRoof!.resize!.preview(size) };
	}
	function endRoofResize(e: PointerEvent) {
		if (resizeDrag?.pointer !== e.pointerId) return;
		const size = e.type === 'pointerup' ? resizeTarget(e) : undefined;
		resizeDrag = undefined;
		roofPreview = undefined;
		if (size) openRoof?.resize?.commit(size);
	}
	function keysForRoofResize(e: KeyboardEvent, axis: ResizeAxis) {
		if (!openRoof?.resize || e.altKey || e.ctrlKey || e.metaKey) return;
		if (e.key === 'Escape' && resizeDrag) {
			resizeDrag = undefined;
			roofPreview = undefined;
			e.stopPropagation();
			return;
		}
		const delta = ['ArrowRight', 'ArrowDown', '+', '='].includes(e.key) ? 1
			: ['ArrowLeft', 'ArrowUp', '-'].includes(e.key) ? -1 : 0;
		if (!delta) return;
		e.preventDefault();
		e.stopPropagation();
		const size = openRoof.resize.size;
		const length = size[axis] + delta;
		if (length >= roofMin) openRoof.resize.commit({ ...size, [axis]: length });
	}
	function roofCorner(node: Machine, size: RoofSize) {
		return { x: node.x - size.width * tileSize / 2, y: node.y - size.height * tileSize / 2 };
	}
	function resizeHandle(node: Machine, size: RoofSize, axis: ResizeAxis) {
		const corner = roofCorner(node, size);
		const { u, v } = roofGripPoint(size.width, size.height, axis);
		const p = project(turnPoint({ x: corner.x + u * tileSize, y: corner.y + v * tileSize }, viewTurn));
		return { x: Math.round(p.x), y: Math.round(p.y) - serviceDeckRise - roofRise(node.program?.storeys) };
	}
	function rectangle(corner: Point, size: RoofSize, rise: number) {
		const w = size.width * tileSize, h = size.height * tileSize;
		return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }]
			.map(p => {
				const at = project(turnPoint({ x: corner.x + p.x, y: corner.y + p.y }, viewTurn));
				return { x: at.x, y: at.y - rise };
			});
	}
	function stepRoof(e: KeyboardEvent, index: number) {
		if (!shownRoof || e.altKey || e.ctrlKey || e.metaKey) return;
		if (e.key === 'Escape' && dismissCable()) {
			e.stopPropagation();
			return;
		}
		const direction = e.key === 'ArrowRight' ? 0 : e.key === 'ArrowDown' ? 1
			: e.key === 'ArrowLeft' ? 2 : e.key === 'ArrowUp' ? 3 : undefined;
		if (direction === undefined) return;
		e.stopPropagation();
		e.preventDefault();
		const next = neighbor(index, direction, shownRoof.width, shownRoof.grid.length);
		world.querySelector<HTMLButtonElement>('[data-roof-cell="' + next + '"]')?.focus({ preventScroll: true });
	}
	export function focusPlacement() {
		view.querySelector<HTMLButtonElement>('.surface')?.focus({ preventScroll: true });
	}
	export function focusBay(id:string) {
		const bay=board.bays?.find(b=>b.id===id);
		if (!bay) return;
		pixels=cameraPixels(Math.min(dpr,Math.max(dpr*0.4,dpr*cameraWidth/840)));
		const mid=project({x:bay.x+bay.width/2,y:bay.y+bay.height/2});
		center={x:mid.x+(cameraWidth>700?Math.min(145,cameraWidth/8)/scale:0),
			y:mid.y+(cameraWidth<=700?cameraHeight/6/scale:0)};
	}
	function placeAt(p: Point) {
		const target = placement(p);
		if (!target) {
			placementNotice = platforms?'Choose a tile on a platform':'Choose a free tile';
			return;
		}
		if (occupied(target)) {
			placementNotice = 'Choose a clear tile';
			return;
		}
		placementNotice = '';
		const at = onInstalledFloor(target), cable = landingAt(target)?.cable;
		put(at.x, at.y, cable && installedLink(cable));
		preview = null;
		clearCable();
	}
	function clickNode(e: MouseEvent, id: string) {
		if (suppress && e.detail !== 0) {
			suppress = false;
			return;
		}
		if (pulled && e.detail !== 0) {
			const dragged = Math.abs(e.clientX - pulled.x) + Math.abs(e.clientY - pulled.y) > 4;
			pulled = null;
			if (dragged) return;
		}
		const n = byId.get(id);
		if (!n) return;
		if (n.fixed && origin) return;
		if (placing) {
			placeAt(e.detail ? pointer(e) : suggestedTile);
			return;
		}
		if (origin) {
			// Enter and a second tap both complete an armed connection.
			if (!editable || cablePointer) return;
			if (origin === id) clearCable();
			else finishCable(id);
		} else if (inspection) inspectInstalled(n);
	}
	const marks = $derived([pairHint?.to ?? "",...markedPath,selected, highlight, origin, over, hovered, focused, movingNode]);
	const deckCenter = $derived({ x: (corners[0].x + corners[2].x)/2, y: (corners[0].y + corners[2].y)/2 });
	function reveal(p: Point) {
		const margin = Math.min(90, viewport.width / 4, viewport.height / 4);
		if (p.x < viewport.left + margin || p.x > viewport.left + viewport.width - margin ||
			p.y < viewport.top + margin || p.y > viewport.top + viewport.height - margin) center = p;
	}
	function frameModem(id: string) {
		const node = byId.get(id);
		if (!node) return;
		const at = project(node), inset = adapterInsetAt(viewTurn);
		const { left, top, right, bottom } = modemBounds[viewTurn];
		const width = right - left + 42, height = bottom - top + 48;
		const available = equipmentSpace(width, height);
		const fit = Math.min(scale, available.width / width, available.height / height);
		pixels = Math.max(1, Math.floor(fit * dpr));
		center = {
			x: at.x - inset.x + (left + right) / 2 + ((cameraWidth - available.width) / 2 - available.left) / scale,
			y: at.y - inset.y + (top + bottom) / 2 + ((cameraHeight - available.height) / 2 - available.top) / scale,
		};
	}
	function revealInspection(id: string, panel: HTMLElement) {
		const node = byId.get(id);
		if (!node) return;
		if (allowOrbit && node.kind === 'client') { frameModem(id); return; }
		const point = project(node);
		const clearWidth = Math.min(cameraWidth, panel.getBoundingClientRect().left - camera.getBoundingClientRect().left);
		if (clearWidth <= 0) return;
		const side = Math.min(clearWidth * .4, 116 * scale);
		const top = Math.min(cameraHeight * .26, 150 * scale);
		const x = (point.x - viewport.left) * scale;
		const y = (point.y - viewport.top) * scale;
		const dx = x - Math.max(side, Math.min(x, clearWidth - side));
		const dy = y - Math.max(top, Math.min(y, cameraHeight - top));
		if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1)
			center = { x: center.x + dx / scale, y: center.y + dy / scale };
	}
	$effect(() => {
		const id = selected, panel = inspectionPanel;
		if (id && panel) untrack(() => revealInspection(id, panel));
	});
	// Keep the same physical pixels at every zoom. A short screen can
	// frame installed equipment and pan over the remaining empty deck.
	function cameraPixels(target: number) {
		return Math.max(1, Math.round(target));
	}
	function overviewPixels() {
		return cameraPixels(dpr * Math.min(2, cameraWidth / frame.width, cameraHeight / frame.height));
	}
	function fitPoints(points: readonly Point[], maxScale: number) {
		const left = Math.min(...points.map(p => p.x)), right = Math.max(...points.map(p => p.x));
		const top = Math.min(...points.map(p => p.y)), bottom = Math.max(...points.map(p => p.y));
		pixels = cameraPixels(dpr * Math.min(maxScale, cameraWidth / (right - left + 220), cameraHeight / (bottom - top + 190)));
		center = { x: (left + right) / 2, y: (top + bottom) / 2 - 28 };
	}
	function fitNetwork() {
		roofFrame = undefined;
		if (!platforms && !fitBoard) { reset(); return; }
		if ((cameraWidth <= 680 || cameraHeight * dpr < frame.height) && !platforms && !board.bays?.length && board.nodes.length) {
			fitPoints(grid.map(project), 1.2);
		} else {
			pixels = overviewPixels();
			center = deckCenter;
		}
		if (platforms || board.bays?.length || !fibers.length) return;
		// The hanging boom extends past the deck. Use any spare space on
		// the opposite edge before clipping it at the native zoom.
		const left = Math.min(...fibers.map(f => f.x)) - adapterInset.x - modemClearance.x;
		const top = Math.min(...fibers.map(f => f.y)) - adapterInset.y - modemClearance.y;
		const right = Math.max(...nodes.map(n => n.x)) + 80;
		const bottom = Math.max(...nodes.map(n => n.y)) + 52;
		// Only back off a zoom step when the fitted board would crop a
		// machine. Keep the same whole device-pixel steps as manual zoom.
		pixels = Math.max(1, Math.min(pixels, Math.floor(cameraHeight * dpr / (bottom - top))));
		const dx = Math.min(viewport.left - left + 6, viewport.left + viewport.width - right);
		const dy = Math.min(viewport.top - top + 72 / scale, viewport.top + viewport.height - bottom);
		center = { x: center.x - Math.max(0, dx), y: center.y - Math.max(0, dy) };
	}
	$effect(() => {
		const pair = guideEndpoints ?? guidedConnection;
		const width = cameraWidth;
		untrack(() => {
			if (!pair || width > 680 || cablePointer || drag) return;
			const source = byId.get(pair.from), target = byId.get(pair.to);
			if (!source || !target) return;
			const points = [project(source), project(target)];
			if (points.some(p => p.x < viewport.left + 34 / scale || p.x > viewport.left + viewport.width - 34 / scale ||
				p.y < viewport.top + 34 / scale || p.y > viewport.top + viewport.height - 70 / scale)) {
				fitPoints(points, 1.2);
			}
		});
	});
	$effect(() => {
		viewport;
		window.dispatchEvent(new Event('floor-camera'));
	});
	function reset() {
		roofFrame = undefined;
		if (fitBoard || board.bays?.length) {fitNetwork();return;}
		pixels = fitPixels(cameraWidth,cameraHeight,frame,dpr);
		center = deckCenter;
		const target = byId.get(highlight || (followSelection ? selected : ''));
		if (target) reveal(project(target));
		else if (placing && suggestion) reveal(ghost);
		else if (platforms?.length) {
			const entrance=grid.find(n=>n.kind==='client');
			const app=grid.find(n=>n.kind==='app');
			if(entrance && app){const a=project(entrance),b=project(app);center={x:(a.x+b.x)/2,y:(a.y+b.y)/2};}
		} else if (cameraWidth / scale < frame.width) reveal(fiberPosition);
	}
	let framedSelection = '';
	$effect(() => {
		const id = highlight || (followSelection ? selected : ''), spot = placing && suggestion && suggestedTile;
		untrack(() => {
			const n = byId.get(id);
			if (framedSelection && framedSelection === id) { framedSelection = ''; return; }
			framedSelection = '';
			if (cablePointer || drag) return;
			if (spot) reveal(project(spot));
			else if (n) reveal(project(n));
		});
	});
	function zoomBy(direction: number, pointer = { x: cameraWidth / 2, y: cameraHeight / 2 }) {
		manualCameraMove();
		if (fitBoard || board.bays?.length) {
			const next = Math.max(overviewPixels(), Math.min(maxPixels, pixels + direction));
			center=zoomCenter(viewport,pointer,cameraWidth,cameraHeight,scale,next/dpr);
			pixels=next;
			return;
		}
		const next = Math.max(minPixels, Math.min(maxPixels, pixels + direction));
		if(platforms && direction<0 && pixels<=minPixels){fitNetwork();return;}
		if (next === pixels) return;
		center = zoomCenter(viewport, pointer, cameraWidth, cameraHeight, scale, next/dpr);
		pixels = next;
	}
	const entrance = $derived(board.publicIngress ? byId.get(board.publicIngress.id) : undefined);
	const entrancePin = $derived.by(() => {
		if (!entrance) return;
		const p = project(entrance);
		return { x: (p.x - viewport.left) * scale, y: (p.y - viewport.top) * scale };
	});
	function inspectEntrance() {
		if (!entrance) return;
		const first = project(entrance);
		const hop = byId.get(board.publicIngress?.next ?? '');
		const end = hop ? project(hop) : first;
		const width = cameraWidth > 700 ? Math.max(280, cameraWidth - 380) : cameraWidth;
		const height = cameraHeight * (cameraWidth > 700 ? 1 : .56);
		const zoom = Math.min(1.25, width / (Math.abs(end.x-first.x)+180), height / (Math.abs(end.y-first.y)+160));
		pixels = cameraPixels(zoom * dpr);
		center = { x: (first.x+end.x)/2 + (cameraWidth-width)/(2*scale),
			y: (first.y+end.y)/2 + (cameraHeight-height)/(2*scale) };
		framedSelection = entrance.id;
		inspectInstalled(entrance);
	}
	const scene = $derived({
			nodes, roof, viewTurn, animatePausedWarnings,
			roofOutline: roofPreview && roof?.program.host === roofPreview.host && roof.program.resize ? {
				points: rectangle(roofCorner(installedById.get(roofPreview.host)!, roof.program.resize.size), roofPreview.size, serviceDeckRise + mountedRise),
				valid: !roofPreview.issue,
			} : undefined,
			stillTraffic: board.bays?.length ? reduceMotion && !animateAnyway : undefined, ingressId:board.publicIngress?.id, routes: visibleRoutes, flow: sim.flow, replyFlow: sim.replyFlow, traffic: sim.traffic, slots: sim.slots ? (id: string) => sim.slots?.(id) : undefined, clock: clock ?? sim.clock, paused, speed, frame: sceneView, deck: bounds, platforms, fibers, bays:board.bays, scale,
			patchedCables, fabricPanels: cableGeometry.fabric?.panels, underpasses: cableGeometry.underpasses, focusedCables, cableOwner: selected,
			rim: activeRim, marked: marks, destination: over !== origin ? over : '', highlightCable: highlightedCable,
			draft: draftCable, guidePath,
			suggestion: placing && suggestion ? { ...project(suggestedTile), radius: placingRadius } : undefined,
			ghost: placing && preview ? { ...ghost, url: machineSprite(placing,1,ghostArt).url, radius: placingRadius } : undefined,
		});
	onMount(() => {
		const coarse = matchMedia('(pointer: coarse)');
		function pointerChanged() { coarsePointer = coarse.matches; }
		pointerChanged();
		coarse.addEventListener('change', pointerChanged);
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		function motionChanged() { reduceMotion=motion.matches; animateAnyway=false; }
		motionChanged();
		motion.addEventListener('change',motionChanged);
		let resolution: MediaQueryList;
		function measure() {
			const zoom = scale;
			cameraWidth = Math.max(1,camera.clientWidth);
			cameraHeight = Math.max(1,camera.clientHeight);
			viewHeight = view.clientHeight;
			dpr = window.devicePixelRatio || 1;
			if (roofHost) frameRoof(roofHost);
			else if (selected && inspectionPanel) {
				pixels = cameraPixels(zoom * dpr);
				revealInspection(selected, inspectionPanel);
			}
			else reset();
		}
		function densityChanged() {
			measure();
			resolution = matchMedia('(resolution: ' + dpr + 'dppx)');
			resolution.addEventListener('change', densityChanged, {once:true});
		}
		densityChanged();
		const observer = new ResizeObserver(measure);
		observer.observe(camera);
		observer.observe(view);
		let lastWheel = -Infinity;
		function wheel(e: WheelEvent) {
			e.preventDefault();
			if (!e.deltaY || e.timeStamp-lastWheel < 100) return;
			lastWheel = e.timeStamp;
			const box = camera.getBoundingClientRect();
			zoomBy(e.deltaY < 0 ? 1 : -1, {x:e.clientX-box.left,y:e.clientY-box.top});
		}
		view.addEventListener('wheel', wheel, { passive: false });
		const controller = new AbortController();
		void import('./floor-renderer').then(({drawFloor}) => drawFloor(layer,() => scene,controller.signal));
		return () => {
			cancelAnimationFrame(edgeFrame);
			stretch.stop();
			coarse.removeEventListener('change', pointerChanged);
			motion.removeEventListener('change',motionChanged);
			resolution.removeEventListener('change', densityChanged);
			observer.disconnect();
			view.removeEventListener('wheel', wheel);
			controller.abort();
		};
	});
</script>

{#snippet cableEnd(route: (typeof routes)[number], end: CableEnd)}
	{@const source = end === 'source'}
	{@const point = cableGrab(route, source)}
	{@const anchor = source ? route.pts[route.pts.length - 1] : route.pts[0]}
	{@const fixed = route.link[source ? 1 : 0]}
	{@const edit = { link: route.link, end, id: route.id, anchor }}
	<button class="cable-handle cable-end" class:raised={route.id === (pointedCable || focusedCable)}
		data-cable-node={route.link[source ? 0 : 1]}
		data-cable-link={route.id} data-cable-end={end}
		style:left={Math.round(point.x) + 'px'} style:top={Math.round(point.y) + 'px'}
		aria-label={end + ' of cable from ' + route.fromLabel + ' to ' + route.toLabel}
		title="Drag to reroute. Drop on empty floor or press Delete to disconnect."
		onpointerdown={(e) => startCable(e, fixed, edit)} onlostpointercapture={up}
		onpointerenter={() => (pointedCable = route.id)}
		onpointerleave={() => (pointedCable = '')}
		onfocus={() => { focusedCable = route.id; reveal(point); }}
		onblur={() => (focusedCable = '')}
		onkeydown={(e) => {
			if (!disconnect || e.key !== 'Delete' && e.key !== 'Backspace') return;
			e.preventDefault();
			disconnect?.(route.link[0], route.link[1]);
			clearCable();
			focusedCable = pointedCable = '';
		}}
		onclick={(e) => { if (e.detail === 0) prepareCable(fixed, edit); }}
	></button>
{/snippet}

<svelte:window onkeydown={(e)=>{
		if (resizeDrag && e.key === 'Escape') {
			resizeDrag = undefined;
			roofPreview = undefined;
			return;
		}
		if(!platforms || e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]')||(e.target instanceof HTMLElement && e.target.closest('input,select,textarea,aside')))return;
		const offsets:Record<string,[number,number]>={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
		const offset=offsets[e.key];if(offset){e.preventDefault();manualCameraMove();center={x:center.x+offset[0]*90/scale,y:center.y+offset[1]*90/scale};}
	}} onpointermove={moving} onpointerup={up} onpointercancel={up} onblur={clearCable} />
<div
	class="viewport"
	bind:this={view}
	role="region"
	aria-label="Network construction canvas"
	style:--world-unit={Math.max(1, pixels) / dpr + 'px'}
	style:--label-size={13 / scale + 'px'}
	style:--label-width={144 / scale + 'px'}
	style:--endpoint-size={endpointSize + 'px'}
	class:coarse={coarsePointer}
	class:panning={!placing}
	class:placing={!!placing}
	class:wiring={!!origin}
	onpointermove={(e) => {
		if (editable && !placing && !drag && !cablePointer) {
			hovered = machineAt(e.target instanceof Element ? e.target : null)
				|| (e.target instanceof Element && e.target.matches('.surface') ? nearbyMachine(e) : '');
		}
		if (e.pointerType !== "touch") pointCable(e);
		if (placing) preview = placement(pointer(e));
		else if (origin && !cablePointer) updateCableTip(e);
	}}
	onpointerleave={(e) => { preview = null; hovered = ''; if (e.pointerType !== 'touch') hit = undefined; }}
>
	<OrbitalTraffic {paused} />
	<button
		class="surface"
		aria-label={placing ? 'Place ' + ghostLabel : 'Factory floor'}
		tabindex={placing ? 0 : -1}
		onpointerdown={(e) => down(e)}
		onlostpointercapture={up}
		onclick={(e) => {
			if (suppress) { suppress = false; return; }
			if(placePlatform){placePlatform(onInstalledFloor(pointer(e)));return;}
			if (!placing && e.detail) pointCable(e);
			if (placing && editable) placeAt(e.detail ? pointer(e) : suggestedTile);
		}}
	></button>
	<div class="camera" bind:this={camera}>
		<div class="layer" bind:this={layer} style:width={sceneView.width * scale + 'px'} style:height={sceneView.height * scale + 'px'}></div>
		{#if entrancePin && scale < .65 && !placing && !origin}
			{@const rightSide = entrancePin.x > cameraWidth / 2}
			<button class="ingress-pin" class:rightSide class:below={entrancePin.y < 50}
				style:left={entrancePin.x+'px'} style:top={entrancePin.y+'px'}
				onclick={inspectEntrance}>
				<span>{machines.client.name}{#if board.publicIngress?.status}<small>{board.publicIngress.status}</small>{/if}</span>
			</button>
		{/if}
		<div class="world" bind:this={world} style:zoom={scale}
			style:left={-viewport.left + 'px'} style:top={-viewport.top + 'px'}>
			{#each board.bays ?? [] as bay}
				{@const position=project({x:bay.x+bay.width/2,y:bay.y})}
				<button class="bay-label" class:overview={scale<0.65}
					class:smallOverview={scale<0.15} class:landmark={bay.id==='deployment' || bay.id==='activity' || bay.id==='auction-night'} style:left={position.x+'px'} style:top={position.y+'px'}
					aria-label={'Inspect '+bay.label+' scenario'} onclick={()=>{focusBay(bay.id);const n=byId.get(bay.anchor);if (n) inspectInstalled(n);}}>{bay.label}</button>
			{/each}
			{#if roof}
				{@const { program, mount: { center, layout, labels } } = roof}
				{@const anchor = project(byId.get(program.host)!)}
				{#each layout.centers as point, i}
					{@const x = Math.round(anchor.x) + point.x - center.x}
					{@const y = Math.round(anchor.y) + point.y - center.y - mountedRise}
					<button class="roof-cell" data-roof-host={program.host} data-roof-cell={i}
						style:left={x + 'px'} style:top={y + 'px'}
						style:width={layout.stride.x * 2 + 'px'} style:height={layout.stride.y * 2 + 'px'}
						aria-label={'Node.js tile ' + ((program.sourceIndex?.[i] ?? i) + 1) + ' · ' + labels[i]}
						aria-pressed={program.selected === i}
						onfocus={e => { if (e.currentTarget.matches(':focus-visible')) reveal({ x, y }); }}
						onkeydown={e => stepRoof(e, i)}
						onclick={() => { dismissCable(); program.choose(i); }}
					></button>
				{/each}
				{#if program.resize && !origin}
					{#each ['width', 'height'] as axis}
						{@const edge = axis === 'width' ? 'width' : 'height'}
						{@const position = resizeHandle(installedById.get(program.host)!, program.resize.size, edge)}
						<RoofGrip axis={edge} facing={viewTurn % 2 ? edge === 'width' ? 'height' : 'width' : edge}
							left={position.x + 'px'} top={position.y + 'px'}
							title={'Drag the edge or use arrow keys to resize ' + edge}
							onpointerdown={e => beginRoofResize(e, edge)}
							onpointermove={e => { if (resizeDrag?.pointer === e.pointerId) previewRoofResize(e); }}
							onpointerup={endRoofResize} onpointercancel={endRoofResize}
							onlostpointercapture={endRoofResize} onkeydown={e => keysForRoofResize(e, edge)} />
					{/each}
					{#if roofPreview?.host === program.host}
						<p class="roof-size" role="status" style:left={anchor.x + 'px'} style:top={anchor.y - 70 - serviceDeckRise - mountedRise + 'px'}>
							{roofPreview.size.width}×{roofPreview.size.height}{roofPreview.issue ? ' · ' + roofPreview.issue : ''}
						</p>
					{/if}
				{/if}
			{/if}
			{#each closedNodes as n (n.id)}
				<button
					class="machine"
					class:connect-target={origin && proposalFor(n.id)?.issue === ''}
					class:pull={n.kind === 'client' && !n.fixed && editable && wiring && !placing && (!guidedConnection || guidedConnection.from === n.id)}
					data-id={n.id}
					data-teach={'machine:' + n.id}
					tabindex={inspection || origin && (!guidedConnection || n.id === guidedConnection.to) ? 0 : -1}
					aria-label={origin
						? 'Select ' + n.label + ' as cable destination'
						: 'Inspect ' + n.label}
					aria-describedby={[
						n.status ? 'status-' + n.id : '',
						n.queue ? 'queue-' + n.id : '',
						n.cache ? 'cache-' + n.id : '',
						n.moduleDescription ? 'modules-' + n.id : '',
					].filter(Boolean).join(' ') || undefined}
					style:--rise={(n.program || n.sprite.platform ? serviceDeckRise + roofRise(n.program?.storeys) : n.cluster?.kind === 'host'
						? Math.max(0, podStackHeight(n.cluster.pods) - 28) : n.sprite.rise) + 'px'}
					class:platform={n.sprite.platform}
					class:stacked-roof={!!n.program?.storeys && n.program.storeys > 1}
					class:resized-roof={!!n.span}
					style:--roof-width={n.span ? ((n.span.width + n.span.height) * 24 / tileSize) + 'px' : undefined}
					style:--roof-height={n.span ? ((n.span.width + n.span.height) * 14 / tileSize) + 'px' : undefined}
					style:--roof-tip={n.span ? n.span.height / (n.span.width + n.span.height) * 100 + '%' : undefined}
					style:--roof-side={n.span ? n.span.width / (n.span.width + n.span.height) * 100 + '%' : undefined}
					style:--roof-left-y={n.span ? n.span.height * 14 / tileSize + 'px' : undefined}
					style:--roof-right-y={n.span ? n.span.width * 14 / tileSize + 'px' : undefined}
					class:fiber={n.sprite.art === 'client'}
					class:gantry={n.sprite.art === 'client' && !board.bays?.length}

					style:left={Math.round(n.x) + 'px'}
					style:top={Math.round(n.y) + 'px'}
					onpointerenter={() => hovered = n.id} onpointerleave={() => hovered = ''}
					onfocus={(e) => { if (e.currentTarget.matches(':focus-visible')) { focused = n.id; reveal(n); } }}
					onblur={() => focused = ''}
					onpointerdown={(e) => down(e, byId.get(n.id))}
					onlostpointercapture={up}
					onclick={(e) => clickNode(e, n.id)}
				>
					{#if n.cluster?.kind === 'host'}
						{#each n.cluster.pods as pod, i (pod.id)}
							{#if pod.remaining > 0}
								<small class="pod-timer" style:bottom={(34 + podStackHeight(n.cluster.pods, i)) + 'px'}>{pod.phase === 'draining' ? '↓' : '↑'} {pod.remaining}s</small>
							{/if}
						{/each}
					{/if}
					<span
						class:visible={(!n.fixed && n.kind === 'client' && (!board.bays || scale>=0.65)) ||
							(!!n.cluster && scale >= 0.65) ||
							details ||
							(!!n.status && (!board.bays || scale>=0.65)) ||
							n.id === selected ||
							n.id === highlight}
						class:broker-label={!!n.line}
						class:worker-label={n.id.startsWith('worker-') && n.kind === 'app'}
						class:alternate-label={Number(n.id.slice(7)) % 2 === 1}
						style:--label-shift={labelOffset(n.x)}
						 ><span class="full-label">{n.label}</span>{#if n.id.startsWith('worker-') && n.kind === 'app'}<span class="compact-label">Worker {Number(n.id.slice(7)) + 1}</span>{/if}{#if n.status}<b id={'status-' + n.id}
								>{#if n.kind !== 'client'}<i class="status-separator" aria-hidden="true"> · </i>{/if}{n.status}</b
							>{:else if details}
							· Online{/if}</span
					>
					{#if n.queue}
						<small class="queue-feedback" id={'queue-' + n.id} class:animated={!paused && (!reduceMotion || animateAnyway)}>
							<i class="request-tiles" aria-hidden="true">
								{#each requestTiles as tile}<i class:filled={tile < n.queue.waiting}></i>{/each}
							</i>
							{n.queue.waiting} waiting
							{#if n.queue.rejected}<strong><PixelIcon name="X" size={11} /> {n.queue.rejected} rejected</strong>{/if}
						</small>
					{/if}
					{#if n.cache}
						{@const lookups = n.cache.hits + n.cache.misses}
						{@const ratio = lookups ? n.cache.hits / lookups : 0}
						<!-- Painted on the cache's top face; the square is rotated and squashed into the floor's 2:1 projection. -->
						<small class="cache-meter" id={'cache-' + n.id} class:idle={!lookups}
							class:poor={lookups > 0 && ratio < 0.3} class:fair={ratio >= 0.3 && ratio < 0.7}>
							<i class="cache-face" aria-hidden="true"><i class="cache-bar"><i style:width={ratio * 100 + '%'}></i></i></i>
							<span class="visually-hidden">{lookups ? Math.round(ratio * 100) + '% cache hits' : 'No cache lookups yet'}</span>
						</small>
					{/if}
					{#if n.moduleDescription}<small id={'modules-' + n.id} hidden>{n.moduleDescription}</small>{/if}
				</button>
			{/each}
			{#if editable && wiring && !placing}
				{#each closedNodes.filter(n => !n.fixed && (!guidedConnection || n.id === guidedConnection.from || (origin && n.id === guidedConnection.to))) as node (node.id)}
					{#each (node.span ? rimHandles(node.span.width / 2, rimThickness, node.span.height / 2) : node.sprite.art === 'client' && node.kind === 'client' ? fiberRims : node.sprite.platform ? platformRims : machineRims) as rim, i}
						{@const side = rim.side}
						<button class="cable-handle rim-handle"
							class:revealed={node.id === pairHint?.from || node.id === hovered || node.id === focused || node.id === rimHover || node.id === origin || node.id === over || (node.id === highlight && !origin)}
							class:back={side === 'left' || side === 'top'}
							style:--rim-band={rim.band} style:--rim-stroke={rim.stroke}
							data-cable-source={node.id} data-cable-node={node.id} data-rim={side}
								data-teach={i === 0 ? 'cable:' + node.id : undefined}
							style:left={Math.round(node.x) + rim.left + 'px'} style:top={Math.round(node.y) + rim.top + 'px'}
							style:width={rim.width + 'px'} style:height={rim.height + 'px'}
							tabindex={i ? -1 : 0} aria-label={'Start cable from ' + node.label + ' (' + side + ' rim)'}
							onpointerenter={(e) => pointGrip(byId.get(node.id)!, e)}
							onpointermove={(e) => pointGrip(byId.get(node.id)!, e)}
							onpointerleave={() => { hoverGrip = null; rimHover = ''; }}
							onfocus={(e) => { if (e.currentTarget.matches(':focus-visible')) { hoverGrip = { id: node.id, port: { side, offset: 0 } }; reveal(node); } }}
							onblur={() => hoverGrip = null}
							onpointerdown={(e) => startCable(e, node.id)} onlostpointercapture={up}
							onclick={(e) => {
								if (e.detail !== 0) return;
								if (origin && origin !== node.id) {
									targetGrip = { id: node.id, port: { side, offset: 0 } };
									finishCable(node.id);
								} else if (origin) clearCable();
								else if (prepareCable(node.id)) {
									sourceGrip = { id: node.id, port: { side, offset: 0 } };
									const target = guidedConnection?.to;
									if (target) void tick().then(() => focusNode(target));
								}
							}}>
						</button>
					{/each}
				{/each}
				{#if (disconnect || rerouteOnly) && (!board.bays || scale >= 0.65)}
					{#each routes.filter(r=>!r.fixed) as route (route.id)}
						{#if route.link[0] !== roofHost}{@render cableEnd(route, 'source')}{/if}
						{#if route.link[1] !== roofHost}{@render cableEnd(route, 'destination')}{/if}
					{/each}
				{/if}
			{/if}
			{#each visibleRoutes as r}{#if r.note && !r.down && !r.mismatch && !r.repliesBlocked}{@const mid = interpolatePolyline(raisedCable(r.pts).pts, 0.5)}<b
						class="broken idle-cable" style:left={mid.x + 'px'} style:top={mid.y + 'px'}
						role="img" title={r.note} aria-label={r.note}>∅</b
					>{/if}{#if r.down || r.mismatch || r.repliesBlocked}{@const mid = interpolatePolyline(raisedCable(r.pts).pts, 0.5)}<b
						class="broken"
						class:mismatch={!r.down}
						style:left={mid.x + 'px'}
						style:top={mid.y + 'px'}
						role="img" title={r.down ? 'Failed network link' : r.mismatch || 'Replies blocked from ' + r.toLabel + ' to ' + r.fromLabel}
						aria-label={r.down ? 'Failed network link' : r.mismatch || 'Replies blocked from ' + r.toLabel + ' to ' + r.fromLabel}>{r.down ? '×' : r.repliesBlocked ? '↩×' : '!'}</b
					>{/if}{/each}
			{#if landing}
				{@const at = project(landing)}
				{@const held = byId.get(landing.id)}
				{@const rise = machineSprite(held?.kind ?? placing ?? 'app', held?.level ?? 1, held?.art ?? ghostArt).rise}
				<div class="join-hint" role="status" style:left={at.x + 'px'} style:top={at.y - 66 - rise + 'px'}>{landingHint}</div>
			{/if}
			{#if highlightedCable}
				{@const route = highlightedCable}
				{@const at = hit?.id === route.id ? hit : interpolatePolyline(raisedCable(route.pts).pts, 0.5)}
				<button class="cut-wire" style:left={at.x + 'px'} style:top={at.y + 'px'}
					style:--size={(coarsePointer ? 44 : 26) / scale + 'px'}
					aria-label={'Disconnect ' + route.fromLabel + ' to ' + route.toLabel}
					onclick={() => {
						const [from, to] = route.link;
						hit = undefined;
						pointedCable = focusedCable = '';
						disconnect?.(from, to);
					}}>×</button>
			{/if}
			{#if placing && suggestion}
				{@const tile = project(suggestedTile)}
				<div class="tile-target" data-teach="tile" style:left={tile.x + 'px'} style:top={tile.y + 'px'} aria-hidden="true"></div>
			{/if}

		</div>
	</div>

	<div class="zoom" data-floor-legend>
		{#if !placing && !origin}{#if board.bays?.length && paused && resumeTraffic}
			<button class="traffic-action" onclick={resumeTraffic}>▶ Resume traffic</button>
			{:else if board.bays?.length && reduceMotion}
			<button class="traffic-action" aria-pressed={animateAnyway} onclick={()=>animateAnyway=!animateAnyway}>Animate dots</button>
			{:else if showTrafficKey}<TrafficKey />{/if}{/if}
		{#if !dockCamera}<CameraControls {controls} />{/if}
	</div>
</div>

<style>
	/* These transparent buttons follow the projected floor geometry. */
	:is(.surface, .machine, .roof-cell, .cable-handle, .ingress-pin) {
		min-height: 0;
		box-shadow: none;
	}
	.cut-wire {
		position:absolute; z-index:20; pointer-events:auto; cursor:pointer;
		transform:translate(-50%, -50%); padding:0; width:var(--size); height:var(--size);
		display:grid; place-items:center; background:#1b2332; color:#ffcc83;
		border:1px solid currentColor; font-size:calc(var(--size) * .75); line-height:1;
	}
	.cut-wire:hover, .cut-wire:focus-visible { color:#ff897d; }

	.machine.connect-target { outline: 2px dashed var(--lunar-sand); outline-offset: 2px; }
	.ingress-pin {
		position:absolute; z-index:4; pointer-events:auto; cursor:pointer;
		display:flex; align-items:center; padding:0 0 0 18px; min-height:44px;
		border:0; background:transparent; transform:translateY(-100%);
		font:600 12px var(--mono); color:#d9f5ee; white-space:nowrap;
	}
	.ingress-pin.rightSide { padding:0 18px 0 0; transform:translate(-100%,-100%); }
	.ingress-pin::before {
		content:''; position:absolute; left:0; bottom:0; height:25px;
		border-left:2px solid #a6dbce; transform:rotate(43deg); transform-origin:bottom;
	}
	.ingress-pin.rightSide::before { left:auto; right:0; transform:rotate(-43deg); }
	.ingress-pin.below { transform:translateY(0); }
	.ingress-pin.rightSide.below { transform:translateX(-100%); }
	.ingress-pin.below::before { top:0; bottom:auto; transform-origin:top; transform:rotate(-43deg); }
	.ingress-pin.rightSide.below::before { transform:rotate(43deg); }
	.ingress-pin span { background:#203735; border:1px solid #a6c7bb; padding:4px 7px; }
	.ingress-pin small { display:block; color:#ffc094; }
	.bay-label {
		position:absolute; transform: translate(-50%,-100%); z-index:1;
		background:var(--lunar-raised); color:var(--lunar-text); border:1px solid var(--lunar-rim); border-radius:2px;
		font:600 13px var(--mono); padding:3px 8px; pointer-events:auto; white-space:nowrap;
	}
	.bay-label.overview { font-size:clamp(13px,calc(var(--label-size) * 0.72),36px); }
	.bay-label.smallOverview { display:none; }
	.bay-label.smallOverview.landmark { display:block;font-size:calc(var(--label-size) * .72);padding:.18em .36em; }
	.viewport {
		position: absolute;
		inset: 0;
		isolation: isolate;
		overflow: hidden;
		touch-action: none;
		background: var(--orbital-scene);
		background-size: calc(960 * var(--world-unit)) calc(640 * var(--world-unit));
		image-rendering:pixelated;
	}
	.layer, .surface { position:absolute; inset:0; }
	.layer :global(canvas) { display:block; width:100%; height:100%; image-rendering:pixelated; }
	.surface {
		background: transparent;
		width: 100%;
		height: 100%;
		cursor: inherit;
	}
	.camera {
		isolation:isolate;
		position: absolute;
		inset: 0 0 var(--dock-clearance, 95px);
		pointer-events: none;
	}
	.world {
		position: absolute;
		pointer-events: none;
	}
	.roof-cell {
		position: absolute;
		z-index: 8;
		pointer-events: auto;
		cursor: pointer;
		transform: translate(-50%, -50%);
		clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
		background: transparent;
		border: 0;
		padding: 0;
	}
	.roof-size {
		position: absolute;
		z-index: 10;
		transform: translateX(-50%);
		pointer-events: none;
		background: var(--desktop-paper);
		color: var(--desktop-ink, #172330);
		padding: 4px 6px;
		max-width: 260px;
		font: var(--game-label);
	}
	.roof-cell:hover { background: rgb(255 255 255 / 14%); }
	.roof-cell:focus-visible { background: rgb(255 255 255 / 34%); }
	.machine {
		--sprite-origin: calc(87px + var(--rise));
		position: absolute;
		z-index: 4;
		pointer-events: none;
		width: 98px;
		height: calc(112px + var(--rise));
		transform: translate(-50%, calc(-1 * var(--sprite-origin)));
		padding: 0;
		background: transparent;
		border: 0;
		color: var(--ink);
	}
	.machine.platform {
		--sprite-origin: calc(104px + var(--rise));
		width: 192px;
		height: calc(160px + var(--rise));
	}
	.machine.resized-roof {
		--sprite-origin: calc(var(--roof-height) / 2 + var(--rise));
		width: var(--roof-width);
		height: calc(var(--roof-height) + var(--rise));
	}
	.machine::before {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: auto;
		clip-path: polygon(0 var(--sprite-origin), 6% 34%, 50% 0, 94% 30%, 100% var(--sprite-origin), 50% 100%);
	}
	.machine.resized-roof::before {
		clip-path: polygon(var(--roof-tip) 0, 100% var(--roof-right-y), 100% calc(var(--roof-right-y) + var(--rise)),
			var(--roof-side) 100%, 0 calc(var(--roof-left-y) + var(--rise)), 0 var(--roof-left-y));
	}
	.machine.stacked-roof:not(.resized-roof) {
		--sprite-origin: calc(var(--roof-height, 160px) / 2 + var(--rise));
		height: calc(var(--roof-height, 160px) + var(--rise));
	}
	.machine.stacked-roof:not(.resized-roof)::before {
		clip-path: polygon(var(--roof-tip, 50%) 0, 100% calc(var(--roof-height, 160px) * .5),
			100% var(--sprite-origin), var(--roof-side, 50%) 100%, 0 var(--sprite-origin), 0 calc(var(--roof-height, 160px) * .5));
	}
	.placing .machine::before { pointer-events: none; }
	.machine { cursor: pointer; }
	.machine.pull { cursor: crosshair; }
	.panning .machine:active { cursor: grabbing; }
	.machine:disabled {
		opacity: 1;
	}
	.pod-timer {
		position: absolute;
		left: 84%;
		pointer-events: none;
		color: var(--lunar-sand);
		background: var(--lunar-inset);
		padding: 0 2px;
		white-space: nowrap;
		font: 9px/10px var(--mono);
	}
	.machine > span {
		position: absolute;
		left: calc(50% + var(--label-shift, 0px));
		top: calc(100% + 18px);
		transform: translateX(-50%);
		white-space: nowrap;
		display: none;
		background: var(--finish), var(--lunar-panel);
		border: 1px solid var(--lunar-edge);
		border-radius: 3px;
		padding: 3px 7px;
		font: var(--label-size) var(--body);
		pointer-events: none;
	}
	.machine:focus-visible {
		outline: none;
	}
	.machine > span.visible,
	.machine:hover > span,
	.machine:focus-visible > span {
		display: block;
	}
	.machine > .broker-label { top: auto; bottom: calc(100% + 24px); }
	.compact-label { display: none; }
	@media (max-width: 680px) {
		.machine > span { width: max-content; max-width: var(--label-width); white-space: normal; text-align: center; }
		.worker-label .full-label, .worker-label .status-separator { display: none; }
		.worker-label .compact-label, .worker-label b { display: block; }
		.worker-label { text-align: center; }
		.machine > .worker-label.alternate-label { top: auto; bottom: calc(100% + 18px); }
	}
	.status-separator { font-style: normal; }
	.machine b {
		color: #f5a98a;
	}
	.fiber > span b {
		display: block;
		font-size: 0.9em;
	}
	.machine.fiber {
		--sprite-origin: 112px;
		height: 137px;
		margin-left: -24px;
	}
	/* Extend the public jack's existing hit target over its boom and cabin. */
	.machine.gantry::after {
		content: '';
		position: absolute;
		left: -130px;
		top: -45px;
		width: 140px;
		height: 105px;
		pointer-events: auto;
		clip-path: polygon(0 5%, 83% 0, 100% 78%, 75% 98%, 38% 62%, 0 41%);
	}
	.placing .machine.gantry::after { pointer-events: none; }
	.queue-feedback {
		position: absolute;
		bottom: 32px;
		left: 72%;
		display: grid;
		justify-items: start;
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-rim);
		padding: 4px 6px;
		color: var(--lunar-light);
		font: var(--label-size) var(--mono);
		white-space: nowrap;
		pointer-events: none;
	}
	.queue-feedback strong { color: #ffc1a2; display: flex; align-items: center; gap: 3px; }
	.request-tiles { display: flex; gap: 2px; }
	.request-tiles i { width: 8px; height: 5px; border: 1px solid #f2c585; background: #9e6b37;
		opacity: 0; transform: translateY(-5px); }
	.request-tiles i.filled { opacity: 1; transform: none; }
	.queue-feedback.animated .request-tiles i {
		transition-property: opacity, transform;
		transition-duration: calc(5 * var(--frame-duration));
		transition-timing-function: steps(5);
	}
	/*
	 * Hit ratio over the last few seconds, painted on the cache's top face. The face centre sits at
	 * (48px, 39px) in the machine box for every Redis size, because taller tiers grow below the lid.
	 */
	.cache-meter {
		--hit: #8fd694;
		position: absolute;
		left: 48px;
		top: 39px;
		width: 0;
		height: 0;
		pointer-events: none;
	}
	.cache-meter.fair { --hit: #f2c276; }
	.cache-meter.poor { --hit: #ff9b91; }
	.cache-face {
		position: absolute;
		left: -24px;
		top: -24px;
		width: 48px;
		height: 48px;
		display: grid;
		place-items: center;
		transform: scaleY(0.5) rotate(45deg);
	}
	.cache-bar {
		display: block;
		width: 38px;
		height: 9px;
		background: #3b2624;
		outline: 1.5px solid #20282b;
	}
	.cache-meter.idle .cache-bar { background: #4a4441; }
	.cache-bar i { display: block; height: 100%; background: var(--hit); transition: width var(--meter-transition); }
	.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.join-hint {
		position: absolute;
		z-index: 7;
		transform: translate(-50%, -100%);
		white-space: nowrap;
		background: var(--lunar-panel);
		border: 1px solid var(--lunar-sand);
		border-radius: 3px;
		padding: 3px 7px;
		color: var(--lunar-sand);
		font: var(--label-size) var(--body);
		pointer-events: none;
	}
	.tile-target { position:absolute; width:128px; height:76px; transform:translate(-50%,-50%); pointer-events:none; }
	.cable-handle {
		position: absolute;
		z-index: 3;
		transform: translate(-50%, -50%);
		pointer-events: auto;
		display: grid;
		place-items: center;
		border: 0;
		padding: 0;
		color: var(--lunar-sand);
		background: transparent;
		cursor: crosshair;
		touch-action: none;
	}
	/* A rim is two layers that stack on their own, so the button itself must not form a stacking context. */
	.rim-handle {
		z-index: auto;
		transform: none;
		pointer-events: none;
	}
	/* The lit line is the focus mark. A ring would box the whole edge. */
	.rim-handle:focus-visible, .cable-handle.rim-handle:global(.lesson-target) { outline: none; }
	.rim-handle::before, .rim-handle::after { content: ''; position: absolute; inset: 0; pointer-events: auto; }
	/* The wide band takes presses on the open floor and leaves the sprites alone. */
	.rim-handle::before { z-index: 3; clip-path: var(--rim-band); }
	/* The drawn line stays within reach where a sprite stands in front of it. */
	.rim-handle::after { z-index: 5; clip-path: var(--rim-stroke); }
	/* A fingertip is wider than the line, so on touch the sprite keeps the press. */
	.coarse .rim-handle::after { z-index: 3; }
	.rim-handle.revealed::after { background: color-mix(in srgb, var(--lunar-sand) 65%, transparent); }
	/* The far edges run behind the machine, so they show through it faintly. */
	.rim-handle.back.revealed::after { background: color-mix(in srgb, var(--lunar-sand) 26%, transparent); }
	.rim-handle:hover::after, .rim-handle:focus-visible::after { background: var(--lunar-sand); }
	.cable-end { z-index: 6; width:var(--endpoint-size); height:var(--endpoint-size); cursor:grab; }
	.coarse .cable-end { z-index: 3; }
	.cable-end.raised::after {
		content: '';
		width: 8px;
		height: 8px;
		border: 1px solid var(--lunar-sand);
		background: var(--lunar-inset);
		pointer-events: none;
	}
	.cable-handle:active { cursor: grabbing; }

	.panning .surface {
		cursor: grab;
	}
	.panning .surface:active { cursor: grabbing; }
	.placing,
	.wiring {
		cursor: crosshair;
	}
	.placing .machine {
		pointer-events: none;
	}
	.zoom {
		position: absolute;
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 3px;
		border: 1px solid var(--lunar-edge);
		background: var(--finish), var(--lunar-panel);
		border-radius: 1px;
	}
	.zoom {
		right: var(--hud-gap);
		bottom: calc(var(--dock-clearance, 95px) + 5px);
	}
	.zoom:not(:has(*)) { display: none; }
	.zoom button {
		display: grid;
		place-items: center;
		width: 30px;
		height: 28px;
		background: transparent;
		color: var(--lunar-muted);
	}
	.zoom .traffic-action { width:auto; padding:0 7px; font:600 11px var(--mono); color:#d0ebbf; }
	.broken {
		position: absolute;
		z-index: 2;
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		transform: translate(-50%, -50%);
		background: #743e39;
		color: #fff2da;
		font: bold 15px/1 var(--mono);
		clip-path: polygon(3px 0, 17px 0, 17px 3px, 100% 3px, 100% 17px, 17px 17px,
			17px 100%, 3px 100%, 3px 17px, 0 17px, 0 3px, 3px 3px);
	}
	.broken.mismatch { background: #805a2e; }
	.broken.idle-cable { background: #4a5458; }
</style>
