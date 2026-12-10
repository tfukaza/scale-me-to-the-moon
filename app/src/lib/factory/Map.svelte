<script lang="ts">
	import { cableColors } from './cable-colors';
	import { cableDropTarget } from './cable-target';
	import OrbitalTraffic from '$lib/factory/OrbitalTraffic.svelte';
	import type { ServiceArt } from './service-art';
	import { publishingArt, stackLabel, stackNames } from './stack-art';
	import { machineSprite } from '$lib/factory/machine-sprites';
	import { onMount, tick, untrack } from 'svelte';
	import TrafficKey from './TrafficKey.svelte';
	import CameraControls from './CameraControls.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import { computeSimplePath, interpolatePolyline, polylineLength, type Point } from '$lib/game/polyline';
	import { cameraFrame, fitPixels, zoomCenter } from './pixel-camera';
	import { podStackHeight } from './pod-art';
	import {
		boardPoint, socketRadius, pickRim, rimPoint, rimSides, rimEdge,
		cablePaths,
		clampPlacement,
		deckPlacement,
		floorSize,
		project,
		unproject,
		suggestedCache,
	} from './isometric';
	import {
		cableMismatch,
		cableDirection,
		fiberConnection,
		fiberMount,
		footprintRadius, footprintOccupied, nearestOpenTile,
		deckBounds,
		extensionLength,

		machines,
		type Board,
		type CableRims, type Connection, type RimPort,
		type Kind,
		type Machine,
	} from './topology';

	// Rebuild on zoom changes. Keep the visible stroke thin while enlarging its grab area.
	function rimHandles(radius: number, thickness: number) {
		return rimSides.map(side => {
			const [a, b] = rimEdge(radius, side);
			const width = Math.abs(a.x - b.x), rise = Math.abs(a.y - b.y);
			const upper: string[] = [], lower: string[] = [], strokeUpper: string[] = [], strokeLower: string[] = [];
			const inset = (thickness - 10) / 2;
			for (let x = 0; x < width; x += 2) {
				const y = 2 * Math.round((x + 1) * rise / width / 2);
				const end = Math.min(x + 2, width);
				upper.push(x + 'px ' + y + 'px', end + 'px ' + y + 'px');
				lower.push(x + 'px ' + (y + thickness) + 'px', end + 'px ' + (y + thickness) + 'px');
				strokeUpper.push(x + 'px ' + (y + inset) + 'px', end + 'px ' + (y + inset) + 'px');
				strokeLower.push(x + 'px ' + (y + inset + 10) + 'px', end + 'px ' + (y + inset + 10) + 'px');
			}
			return {
				side, left: Math.min(a.x, b.x), top: Math.min(a.y, b.y) - thickness / 2,
				width, height: rise + thickness, rising: (b.x - a.x) * (b.y - a.y) < 0,
				clip: 'polygon(' + upper.concat(lower.reverse()).join(',') + ')',
				stroke: 'polygon(' + strokeUpper.concat(strokeLower.reverse()).join(',') + ')',
			};
		});
	}
	const requestTiles = [0, 1, 2, 3, 4, 5];

	interface MapSimulation {
		flow: ReadonlyMap<string, number>;
		replyFlow: ReadonlyMap<string, number>;
		queue(node: Machine): number;
		queueFeedback?(node: Machine): { waiting: number; rejected: number } | undefined;
		condition(id: string): string;
		lineDown?(id:string):boolean;
		connectionIssue?(a:string,b:string):string;
	}
	let {
		board,
		sim,
		revision,
		downLink = null,
		paused,
		speed,
		placing,
		editable,
		wiring = true,
		inspection = true,
		guidedConnection, guideEndpoints, showTrafficKey = true, showQueueFeedback = false, dockCamera = false,
		inspect,
		put,
		connect,
		disconnect,
		move,
		cancel,
		highlight = '',
		selected = '',
		followSelection = true, fitBoard = false,
		suggestion,
		beginMove,
		endMove,
		schematic = false,
		placePlatform,
		publishingStack = false, markedPath=[], placingArt, placingLabel, resumeTraffic,
	}: {
		board: Board;
		sim: MapSimulation;
		revision: number;
		downLink?: string | null;
		paused: boolean;
		speed: number;
		placing: Kind | null;
		editable: boolean;
		wiring?: boolean;
		inspection?: boolean;
		guidedConnection?: { from: string; to: string };
		guideEndpoints?: { from: string; to: string };
		showTrafficKey?: boolean;
		dockCamera?: boolean;
		inspect: (n: Machine) => void;
		put: (x: number, y: number) => void;
		connect: (a: string, b: string, replace?: Connection, rims?: CableRims) => void;
		disconnect?: (a: string, b: string) => void;
		move: (id: string, x: number, y: number) => void;
		cancel: () => void;
		highlight?: string;
		selected?: string;
		followSelection?: boolean; fitBoard?: boolean;
		suggestion?: Point;
		beginMove?: () => void;
		endMove?: () => void;
		schematic?: boolean;
		placePlatform?:(point:Point)=>void;
		resumeTraffic?:()=>void;
		publishingStack?: boolean; markedPath?:string[]; placingArt?:ServiceArt; placingLabel?:string; showQueueFeedback?: boolean;
	} = $props();
	const ghostArt = $derived(placingArt ?? (publishingStack && placing ? publishingArt[placing] : undefined));
	const ghostLabel = $derived(placing && stackLabel(placingLabel ?? machines[placing].name, ghostArt));
	let view: HTMLDivElement, camera: HTMLDivElement, world: HTMLDivElement, layer: HTMLDivElement;
	let pixels = $state(1), dpr = $state(1),
		cameraWidth = $state(floorSize.width),
		cameraHeight = $state(floorSize.height),
		viewHeight = $state(floorSize.height),
		center = $state({ x: 530, y: 350 });
	let hovered = $state(''), focused = $state('');
	type Grip = { id: string; port: RimPort };
	let hoverGrip = $state.raw<Grip | null>(null), sourceGrip = $state.raw<Grip | null>(null), targetGrip = $state.raw<Grip | null>(null);
	let tool = $state<'select' | 'wire'>('select'),
		origin = $state('');
	let details = $state(false),
		preview = $state<Point | null>(null);
	let placementNotice = $state('');
	let reduceMotion = $state(false), animateAnyway = $state(false);
	const byId = $derived.by(() => {
		revision;
		return new Map(board.nodes.map((n) => [n.id, n]));
	});
	// Sandbox owns a plain mutable board and signals changes with its revision.
	const nodes = $derived.by(() => {
		revision;
		const busy = new Set<string>();
		for (const [from, to] of board.links) {
			const id = from + '>' + to;
			if ((sim.flow.get(id) ?? 0) > 0 || (sim.replyFlow.get(id) ?? 0) > 0) {
				busy.add(from);
				busy.add(to);
			}
		}
		return board.nodes
			.map((n) => {
				const art = n.art ?? (publishingStack ? publishingArt[n.kind] : undefined);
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
					fixed:n.fixed, instancePhase:n.instancePhase,copies:n.copies, cluster:n.cluster,
					...project(n),
					status,
					queue: showQueueFeedback ? sim.queueFeedback?.(n) : undefined,
					smoking: n.kind !== 'client' && (
						status === 'Queued' || status === 'Saturated' || status === 'Throttled'
					),
				};
			})
			.sort((a, b) => a.y - b.y);
	});
	const platforms=$derived(board.platforms?.map(p=>({...p,base:p.width})));
	const bounds = $derived.by(() => {
		revision;
		if(!platforms?.length)return deckBounds(board);
		const x=Math.min(...platforms.map(p=>p.x)),y=Math.min(...platforms.map(p=>p.y));
		return {x,y,width:Math.max(...platforms.map(p=>p.x+p.width))-x,height:Math.max(...platforms.map(p=>p.y+p.height))-y,base:platforms[0].width};
	});
	// Traffic ticks leave cable geometry unchanged. Reuse the routed polylines until a socket moves.
	let geometryKey='', previousPaths:ReturnType<typeof cablePaths>;
	const paths = $derived.by(() => {
		revision;
		const key=JSON.stringify([bounds,board.nodes.map(n=>[n.id,n.x,n.y,n.kind,n.art]),board.links]);
		if (key!==geometryKey) { previousPaths=cablePaths(board.links, byId, bounds);geometryKey=key; }
		return previousPaths;
	});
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
				id, link, jacket: jackets.get(id), fixed:!!a.fixed || !!b.fixed, repliesBlocked: link[3] === 'block', fromLabel: a.label, toLabel: b.label, down: id === downLink || !!sim.lineDown?.(link[2]??''),
				mismatch: sim.connectionIssue?.(a.id,b.id) ?? (schematic ? '' : cableMismatch(a, b)), pts, length: polylineLength(pts),
			}];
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
	const machineRims = $derived(rimHandles(footprintRadius('app'), rimThickness));
	const fiberRims = $derived(rimHandles(footprintRadius('client'), rimThickness));
	const viewport = $derived(cameraFrame(cameraWidth, cameraHeight, center, scale));
	const sceneView = $derived({ ...viewport, height: Math.ceil(viewHeight / scale) });
	const minPixels = $derived(Math.max(1, Math.round(dpr)));
	const maxPixels = $derived(Math.max(minPixels * 4, fitPixels(cameraWidth, cameraHeight, frame, dpr)));
	const extension = $derived([corners[1], project({ x: bounds.width + extensionLength, y: bounds.y }),
		project({ x: bounds.width + extensionLength, y: bounds.y + bounds.height }), corners[2], corners[1]]);
	function placement(p: Point) {
		if(platforms){
			const platform=platforms.find(d=>p.x>=d.x && p.x<d.x+d.width && p.y>=d.y && p.y<d.y+d.height);
			if(!platform)return null;
			return {x:Math.max(platform.x+48,Math.min(platform.x+platform.width-48,Math.round(p.x/32)*32)),y:Math.max(platform.y+48,Math.min(platform.y+platform.height-48,Math.round(p.y/32)*32))};
		}
		return deckPlacement(p, bounds);
	}

	const suggestedTile = $derived.by(() => {
		const tile = clampPlacement(suggestion ?? suggestedCache, bounds);
		return placing && !platforms && occupied(tile) ? nearestOpenTile(board, tile) ?? tile : tile;
	});
	const ghost = $derived(project(preview ?? suggestedTile));

	function occupied(target: Point, except?: string) {
		return footprintOccupied(board, target, except);
	}


	function labelOffset(x: number) {
		if (cameraWidth > 680) return undefined;
		const screenX = (x - viewport.left) * scale;
		const margin = Math.min(78, cameraWidth / 2);
		const clamped = Math.max(margin, Math.min(cameraWidth - margin, screenX));
		return (clamped - screenX) / scale + 'px';
	}

	function pointer(e: MouseEvent | PointerEvent) {
		const r = world.getBoundingClientRect();
		return boardPoint({ x: e.clientX, y: e.clientY }, { x: r.left, y: r.top }, scale);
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
	let cablePointer: { id: number; x: number; y: number } | null = null;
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
	function updateCableTip(e: PointerEvent) {
		const hit = document.elementFromPoint(e.clientX, e.clientY);
		cableTip = pointer(e);
		// Ignore UI chrome, but tolerate the gaps between the sprite and its stepped rim.
		const onBoard = hit && (world.contains(hit) || hit === view.querySelector('.surface'));
		const n = onBoard ? cableDropTarget(board.nodes, cableTip, scale, origin, {
			directId: hit.closest('.machine, .cable-end') ? machineAt(hit) : undefined,
			guidedTo: guidedConnection?.to, pointerType: e.pointerType,
		}) : undefined;
		over = n?.id ?? '';
		const side = machineAt(hit) === over && hit instanceof HTMLElement ? hit.dataset.rim : undefined;
		const rim = rimSides.find(s => s === side);
		targetGrip = n ? gripAt(n, cableTip, rim) : null;
	}
	let cableEdit = $state.raw<CableEdit | null>(null);
	let pointedCable = $state('');
	let focusedCable = $state('');
	let cableTip = $state<Point | null>(null);
	let over = $state('');
	let suppress = false, movingNode = $state('');

	function machineAt(hit: Element | null) {
		const node = hit?.closest<HTMLElement>('[data-id], [data-cable-node]');
		if (!node || !world.contains(node)) return '';
		return node.dataset.id ?? node.dataset.cableNode ?? '';
	}
	function gripAt(n: Machine, p: Point, side?: RimPort['side']): Grip {
		return { id: n.id, port: pickRim(n, footprintRadius(n.kind,n.art), p, side) };
	}
	function pointGrip(n: Machine, e: PointerEvent, side: RimPort['side']) {
		if (cablePointer || drag) return;
		const grip = gripAt(n, pointer(e), side);
		if (hoverGrip?.id !== n.id || hoverGrip.port.side !== side || hoverGrip.port.offset !== grip.port.offset) hoverGrip = grip;
	}
	// Reveal the closest footprint before the pointer reaches its rim.
	function nearbyMachine(e: PointerEvent) {
		const p = pointer(e);
		let closest = '', distance = 0;
		for (const n of board.nodes) {
			if (n.fixed) continue;
			const gap = Math.max(Math.abs(p.x - n.x), Math.abs(p.y - n.y)) - footprintRadius(n.kind, n.art);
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
		if (!grip || !n || !editable || placing) return;
		const radius = footprintRadius(n.kind,n.art);
		const snapped = snappedCable?.paths.get(snappedCable.id);
		const end = snappedCable?.id.split('>').indexOf(n.id);
		const socket = snapped && end !== undefined && end >= 0
			? snapped[end === 0 ? 0 : snapped.length - 1] : project(rimPoint(n, socketRadius(n), grip.port));
		return { center: project(n), radius, side: grip.port.side, socket };
	});
	const draggingCable = $derived(cableTip !== null);
	const movingCableId = $derived(draggingCable ? cableEdit?.id : undefined);
	const highlightedCable = $derived(!origin ? routes.find(route => route.id === (pointedCable || focusedCable)) : undefined);
	const reversing = $derived(cableEdit?.end === 'source');
	const snappedCable = $derived.by(() => {
		if (!draggingCable) return null;
		const first = byId.get(reversing ? over : origin);
		const second = byId.get(reversing ? origin : over);
		if (!first || !second || first === second) return null;
		const [from, to] = cableDirection(first, second);
		const id = from.id + '>' + to.id;
		const issue=sim.connectionIssue?.(from.id,to.id)??cableMismatch(from,to);
		const direction = from.label + ' → ' + to.label + (issue ? ' · ' + issue : '');
		if (paths.has(id) && cableEdit?.id !== id) return { id, paths, direction };
		const links = board.links.slice();
		const index = cableEdit ? links.indexOf(cableEdit.link) : links.length;
		links[index < 0 ? links.length : index] = [from.id, to.id, undefined, undefined, selectedRims()];
		return { id, direction, paths: cablePaths(links, byId, bounds) };
	});
	const visibleRoutes = $derived.by(() => {
		if (!movingCableId && (!snappedCable || snappedCable.paths === paths)) return routes;
		return routes.flatMap(route => {
			if (route.id === movingCableId) return [];
			const pts = snappedCable?.paths.get(route.id);
			return [pts && pts !== route.pts ? { ...route, pts, length: polylineLength(pts) } : route];
		});
	});
	const draftCable = $derived.by(() => {
		const from = byId.get(origin);
		if (!from || !cableTip || over === origin) return [];
		const hoverRoute = snappedCable?.paths.get(snappedCable.id);
		if (hoverRoute) return hoverRoute;
		const radius = footprintRadius(from.kind,from.art);
		const port = sourceGrip?.port ?? pickRim(from, radius, cableTip);
		const fixed = cableEdit ? unproject(cableEdit.anchor) : rimPoint(from, socketRadius(from), port);
		const tipSide = pickRim(cableTip, radius, fixed).side;
		return computeSimplePath(fixed, port.side, cableTip, tipSide).map(project);
	});
	function clearCable() {
		cancelAnimationFrame(edgeFrame);
		edgeFrame = 0;
		cableEvent = undefined;
		cablePointer = null;
		cableEdit = null;
		origin = over = '';
		sourceGrip = targetGrip = hoverGrip = null;
		cableTip = null;
	}
	function prepareCable(from: string, edit: CableEdit | null = null) {
		if (!wiring || (guidedConnection && from !== guidedConnection.from)) return;
		clearCable();
		origin = from;
		cableEdit = edit;
	}
	function startCable(e: PointerEvent, from: string, edit?: CableEdit, side?: RimPort['side']) {
		if (!e.isPrimary || e.button !== 0 || !editable || !wiring || placing || drag || cablePointer) return;
		if (guidedConnection && from !== guidedConnection.from) return;
		if (origin && !edit && origin !== from) return;
		e.preventDefault();
		prepareCable(from, edit);
		const n = byId.get(from)!;
		sourceGrip = gripAt(n, edit ? unproject(edit.anchor) : pointer(e), side);
		if (edit) {
			const fixed = unproject(edit.anchor);
			const side = sourceGrip.port.side;
			sourceGrip = { id: from, port: edit.link[4]?.[from] ?? {
				side, offset: side === 'left' || side === 'right' ? fixed.y - n.y : fixed.x - n.x
			} };
		}
		cablePointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	function finishCable(to: string, dropOnFloor = false) {
		const from = origin;
		const edit = cableEdit;
		const reverse = reversing;
		const rims = selectedRims();
		clearCable();
		if (!editable || !wiring) return;
		const target = byId.get(to);
		if (target && !target.fixed && to !== from && (!guidedConnection || to === guidedConnection.to)) {
			const source = reverse ? to : from;
			const dest = reverse ? from : to;
			if (!edit || edit.link[0] !== source || edit.link[1] !== dest || rims?.[to]) connect(source, dest, edit?.link, rims);
		} else if (dropOnFloor && edit) {
			const [source, dest, id] = edit.link;
			if (board.links.some(([a, b, installation]) => a === source && b === dest && installation === id))
				disconnect?.(source, dest);
		}
	}
	function down(e: PointerEvent, n?: Machine) {
		if (!e.isPrimary || e.button !== 0 || drag || cablePointer) return;
		suppress = false;
		if (origin && n) return;
		if (n?.fixed) return;
		if (tool === 'wire' && n) return;
		if (n && (n.kind === 'client' || !editable)) return;
		drag = {
			pointerId: e.pointerId, node: n, px: e.clientX, py: e.clientY,
			x: n?.x ?? center.x, y: n?.y ?? center.y, start: pointer(e), moved: false, repositioned: false,
		};
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}

	function moving(e: PointerEvent) {
		if (e.pointerId === cablePointer?.id) {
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
		if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 4) {
			drag.moved = true;
			movingNode = drag.node?.id ?? '';
		}
		if (!drag.moved) return;
		if (drag.node) {
			const p = pointer(e);
			const point={x:drag.x+p.x-drag.start.x,y:drag.y+p.y-drag.start.y};
			const target=platforms?placement(point):clampPlacement(point,bounds);
			if(!target)return;
			if ((drag.node.x === target.x && drag.node.y === target.y) || occupied(target, drag.node.id)) return;
			if (!drag.repositioned) {
				beginMove?.();
				drag.repositioned = true;
			}
			move(drag.node.id, target.x, target.y);
		} else {
			center = { x: drag.x - dx / scale, y: drag.y - dy / scale };
		}
	}
	function up(e: PointerEvent) {
		if (cablePointer?.id === e.pointerId) {
			const moved = Math.abs(e.clientX - cablePointer.x) + Math.abs(e.clientY - cablePointer.y) > 4;
			if (e.type === 'pointerup' && moved) {
				updateCableTip(e);
				const hit = document.elementFromPoint(e.clientX, e.clientY);
				finishCable(over, hit === view.querySelector('.surface'));
			} else if (e.type === 'pointerup' && !cableEdit) {
				// A tap arms this rim. The next tap can finish the cable.
				cablePointer = null;
				cableTip = null;
			} else clearCable();
		}
		if (drag?.pointerId === e.pointerId) {
			suppress = drag.moved;
			if (drag.repositioned) endMove?.();
			drag = null;
			movingNode = '';
		}
	}
	export function choose(t: typeof tool) {
		cancel();
		placementNotice = '';
		preview = null;
		tool = t;
		clearCable();
	}
	export const controls = {
		get source() { return origin; },
		get cable() { return cableEdit?.id ?? ''; },
		get active() {
			return placing ? 'build' : tool;
		},
		get details() {
			return details;
		},
		get canZoomOut() { return pixels > minPixels || !!platforms || fitBoard; },
		get canZoomIn() { return pixels < maxPixels; },
		zoomBy,
		fitNetwork,
		toggleDetails() {
			details = !details;
		},
	};
	export function dismissTool() {
		if (!placing && tool === 'select' && !origin) return false;
		choose('select');
		return true;
	}
	export function focusNode(id: string, zoom = false) {
		const node = byId.get(id);
		if (node && zoom) { pixels=Math.max(dpr,1); center=project(node); }
		else if (node) reveal(project(node));
		world.querySelector<HTMLButtonElement>('[data-id="' + CSS.escape(id) + '"]')?.focus({ preventScroll: true });
	}
	export function focusPlacement() {
		view.querySelector<HTMLButtonElement>('.surface')?.focus({ preventScroll: true });
	}
	export function focusBay(id:string) {
		const bay=board.bays?.find(b=>b.id===id);
		if (!bay) return;
		pixels=Math.min(dpr,Math.max(dpr*0.4,dpr*cameraWidth/840));
		const mid=project({x:bay.x+bay.width/2,y:bay.y+bay.height/2});
		center={x:mid.x+(cameraWidth>700?Math.min(145,cameraWidth/8)/scale:0),
			y:mid.y+(cameraWidth<=700?cameraHeight/6/scale:0)};
	}
	function placeAt(p: Point) {
		const target = placement(p);
		if (!target) {
			placementNotice = platforms?'Choose a tile on a platform':'Choose a floor tile or the dashed expansion strip';
			return;
		}
		if (occupied(target)) {
			placementNotice = 'Choose a clear tile';
			return;
		}
		placementNotice = '';
		put(target.x, target.y);
		preview = null;
		tool = 'select';
		origin = '';
	}
	function clickNode(e: MouseEvent, id: string) {
		if (suppress) {
			suppress = false;
			return;
		}
		const n = byId.get(id);
		if (!n) return;
		if (n.fixed && origin) return;
		if (placing) {
			placeAt(preview ?? suggestedTile);
			return;
		}
		if (origin) {
			// Enter and a second tap both complete an armed connection.
			if (!editable || cablePointer) return;
			if (origin !== id) finishCable(id);
		} else if (inspection) inspect(n);
	}
	const marks = $derived([...markedPath,selected, highlight, origin, over, hovered, focused, movingNode]);
	const deckCenter = $derived({ x: (corners[0].x + corners[2].x)/2, y: (corners[0].y + corners[2].y)/2 });
	function reveal(p: Point) {
		const margin = Math.min(90, viewport.width / 4, viewport.height / 4);
		if (p.x < viewport.left + margin || p.x > viewport.left + viewport.width - margin ||
			p.y < viewport.top + margin || p.y > viewport.top + viewport.height - margin) center = p;
	}
	function fitPoints(points: readonly Point[], maxScale: number) {
		const left = Math.min(...points.map(p => p.x)), right = Math.max(...points.map(p => p.x));
		const top = Math.min(...points.map(p => p.y)), bottom = Math.max(...points.map(p => p.y));
		pixels = dpr * Math.min(maxScale, cameraWidth / (right - left + 220), cameraHeight / (bottom - top + 190));
		center = { x: (left + right) / 2, y: (top + bottom) / 2 - 28 };
	}
	function fitNetwork() {
		if (!platforms && !fitBoard) { reset(); return; }
		if (cameraWidth <= 680 && !platforms && !board.bays?.length && board.nodes.length) {
			fitPoints(board.nodes.map(project), 1.2);
			return;
		}
		pixels = Math.min(dpr * 2, dpr * Math.min(cameraWidth / frame.width, cameraHeight / frame.height));
		center = deckCenter;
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
		if (fitBoard || board.bays?.length) {fitNetwork();return;}
		pixels = fitPixels(cameraWidth,cameraHeight,frame,dpr);
		center = deckCenter;
		const target = byId.get(highlight || (followSelection ? selected : ''));
		if (target) reveal(project(target));
		else if (placing) reveal(ghost);
		else if (platforms?.length) {
			const entrance=board.nodes.find(n=>n.kind==='client');
			const app=board.nodes.find(n=>n.kind==='app');
			if(entrance && app){const a=project(entrance),b=project(app);center={x:(a.x+b.x)/2,y:(a.y+b.y)/2};}
		} else if (cameraWidth / scale < frame.width) reveal(fiberPosition);
	}
	let framedSelection = '';
	$effect(() => {
		const id = highlight || (followSelection ? selected : ''), spot = placing && suggestedTile;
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
		if (fitBoard || board.bays?.length) {
			const fit=dpr*Math.min(cameraWidth/frame.width,cameraHeight/frame.height);
			const next=Math.max(fit,Math.min(maxPixels,pixels*(direction>0?1.5:1/1.5)));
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
		pixels = zoom * dpr;
		center = { x: (first.x+end.x)/2 + (cameraWidth-width)/(2*zoom),
			y: (first.y+end.y)/2 + (cameraHeight-height)/(2*zoom) };
		framedSelection = entrance.id;
		inspect(entrance);
	}
	const scene = $derived({
			nodes,
			stillTraffic: board.bays?.length ? reduceMotion && !animateAnyway : undefined, ingressId:board.publicIngress?.id, routes: visibleRoutes, flow: sim.flow, replyFlow: sim.replyFlow, paused, speed, frame: sceneView, deck: bounds, platforms, fibers, bays:board.bays, scale,
			rim: activeRim, marked: marks, destination: over !== origin ? over : '', highlightCable: highlightedCable,
			draft: draftCable, extension: placing && !platforms ? extension : undefined,
			suggestion: placing ? project(suggestedTile) : undefined,
			ghost: placing ? { ...ghost, url: machineSprite(placing,1,ghostArt).url, radius: footprintRadius(placing,placingArt) } : undefined,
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
			cameraWidth = Math.max(1,camera.clientWidth);
			cameraHeight = Math.max(1,camera.clientHeight);
			viewHeight = view.clientHeight;
			dpr = window.devicePixelRatio || 1;
			reset();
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
	{@const point = source ? route.pts[0] : route.pts[route.pts.length - 1]}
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
			if (e.key !== 'Delete' && e.key !== 'Backspace') return;
			e.preventDefault();
			disconnect?.(route.link[0], route.link[1]);
			clearCable();
			focusedCable = pointedCable = '';
		}}
		onclick={(e) => { if (e.detail === 0) prepareCable(fixed, edit); }}
	></button>
{/snippet}

<svelte:window onkeydown={(e)=>{
		if(!platforms || e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]')||(e.target instanceof HTMLElement && e.target.closest('input,select,textarea,aside')))return;
		const offsets:Record<string,[number,number]>={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
		const offset=offsets[e.key];if(offset){e.preventDefault();center={x:center.x+offset[0]*90/scale,y:center.y+offset[1]*90/scale};}
	}} onpointermove={moving} onpointerup={up} onpointercancel={up} />
<div
	class="viewport"
	bind:this={view}
	role="region"
	aria-label="Network construction canvas"
	style:--label-size={13 / scale + 'px'}
	style:--label-width={144 / scale + 'px'}
	style:--endpoint-size={Math.max(16, (coarsePointer ? 44 : 24) / scale) + 'px'}
	class:panning={tool === 'select' && !placing}
	class:placing={!!placing}
	class:wiring={tool === 'wire' || !!origin}
	onpointermove={(e) => {
		if (editable && !placing && !drag && !cablePointer) {
			hovered = machineAt(e.target instanceof Element ? e.target : null)
				|| (e.target instanceof Element && e.target.matches('.surface') ? nearbyMachine(e) : '');
		}
		if (placing) preview = placement(pointer(e));
		else if (origin && !cablePointer) updateCableTip(e);
	}}
	onpointerleave={() => { preview = null; hovered = ''; }}
>
	<OrbitalTraffic />
	<button
		class="surface"
		aria-label={placing ? 'Place ' + ghostLabel : 'Factory floor'}
		tabindex={placing ? 0 : -1}
		onpointerdown={(e) => down(e)}
		onlostpointercapture={up}
		onclick={(e) => {
			if (suppress) { suppress = false; return; }
			if(placePlatform){placePlatform(pointer(e));return;}
			if (placing && editable) placeAt(e.detail ? pointer(e) : suggestedTile);
		}}
	></button>
	<div class="camera" bind:this={camera}>
		<div class="layer" bind:this={layer} style:width={viewport.width * scale + 'px'} style:height={sceneView.height * scale + 'px'}></div>
		{#if entrancePin && scale < .65 && !placing && tool === 'select' && !origin}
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
					aria-label={'Inspect '+bay.label+' scenario'} onclick={()=>{focusBay(bay.id);const n=byId.get(bay.anchor);if (n) inspect(n);}}>{bay.label}</button>
			{/each}
			{#each nodes as n (n.id)}
				<button
					class="machine"
					data-id={n.id}
					data-teach={'machine:' + n.id}
					tabindex={inspection || origin && (!guidedConnection || n.id === guidedConnection.to) ? 0 : -1}
					aria-label={origin
						? 'Select ' + n.label + ' as cable destination'
						: 'Inspect ' + n.label}
					aria-describedby={[
						n.status ? 'status-' + n.id : '',
						n.queue ? 'queue-' + n.id : '',
						n.moduleDescription ? 'modules-' + n.id : '',
					].filter(Boolean).join(' ') || undefined}
				style:--rise={(n.cluster?.kind === 'host' ? Math.max(0, podStackHeight(n.cluster.pods) - 28) : n.sprite.rise) + 'px'}
					class:fiber={n.sprite.art === 'client'}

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
					{#if n.moduleDescription}<small id={'modules-' + n.id} hidden>{n.moduleDescription}</small>{/if}
				</button>
			{/each}
			{#if editable && wiring && !placing}
				{#each nodes.filter(n => !n.fixed && (!guidedConnection || n.id === guidedConnection.from || (origin && n.id === guidedConnection.to))) as node (node.id)}
					{#each (node.sprite.art === 'client' && node.kind === 'client' ? fiberRims : machineRims) as rim, i}
						{@const side = rim.side}
						<button class="cable-handle rim-handle"
							class:revealed={node.id === hovered || node.id === focused || node.id === hoverGrip?.id || node.id === origin || node.id === over}
							class:rising={rim.rising} style:clip-path={rim.clip} style:--rim-stroke={rim.stroke}
							data-cable-source={node.id} data-cable-node={node.id} data-rim={side}
								data-teach={i === 0 ? 'cable:' + node.id : undefined}
							style:left={Math.round(node.x) + rim.left + 'px'} style:top={Math.round(node.y) + rim.top + 'px'}
							style:width={rim.width + 'px'} style:height={rim.height + 'px'}
							tabindex={i ? -1 : 0} aria-label={'Start cable from ' + node.label + ' (' + side + ' rim)'}
							onpointerenter={(e) => pointGrip(byId.get(node.id)!, e, side)}
							onpointermove={(e) => pointGrip(byId.get(node.id)!, e, side)}
							onpointerleave={() => hoverGrip = null}
							onfocus={(e) => { if (e.currentTarget.matches(':focus-visible')) { hoverGrip = { id: node.id, port: { side, offset: 0 } }; reveal(node); } }}
							onblur={() => hoverGrip = null}
							onpointerdown={(e) => startCable(e, node.id, undefined, side)} onlostpointercapture={up}
							onclick={(e) => {
								if (origin && origin !== node.id) {
									targetGrip = e.detail ? gripAt(byId.get(node.id)!, pointer(e), side) : { id: node.id, port: { side, offset: 0 } };
									finishCable(node.id);
								} else if (!origin && e.detail === 0) {
									prepareCable(node.id);
									sourceGrip = { id: node.id, port: { side, offset: 0 } };
									const target = guidedConnection?.to;
									if (target) void tick().then(() => focusNode(target));
								}
							}}>
						</button>
					{/each}
				{/each}
				{#if disconnect && (!board.bays || scale>=0.65 || tool==='wire')}
					{#each routes.filter(r=>!r.fixed) as route (route.id)}
						{@render cableEnd(route, 'source')}
						{@render cableEnd(route, 'destination')}
					{/each}
				{/if}
			{/if}
			{#each visibleRoutes as r}{#if r.down || r.mismatch || r.repliesBlocked}{@const mid = interpolatePolyline(r.pts, 0.5)}<b
						class="broken"
						class:mismatch={!r.down}
						style:left={mid.x + 'px'}
						style:top={mid.y + 'px'}
						role="img" title={r.down ? 'Failed network link' : r.mismatch || 'Replies blocked from ' + r.toLabel + ' to ' + r.fromLabel}
						aria-label={r.down ? 'Failed network link' : r.mismatch || 'Replies blocked from ' + r.toLabel + ' to ' + r.fromLabel}>{r.down ? '×' : r.repliesBlocked ? '↩×' : '!'}</b
					>{/if}{/each}
			{#if placing}
				{@const tile = project(suggestedTile)}
				<div class="tile-target" data-teach="tile" style:left={tile.x + 'px'} style:top={tile.y + 'px'} aria-hidden="true"></div>
			{/if}

		</div>
	</div>
	{#if placing || tool === 'wire' || origin}<div class="hint" role="status">
			{placing
				? placementNotice || 'Place ' + ghostLabel + (platforms?' · Choose a free tile':' · Dashed edge extends floor')
				: origin
					? snappedCable?.direction ?? (cableEdit ? 'Drop on a machine to reroute or on the floor to disconnect' : 'Drop on a machine or its rim to connect')
					: 'Drag from a machine rim to connect a cable'}
			<button aria-label="Cancel tool" onclick={() => choose('select')}><PixelIcon name="X" size={14} /></button>
		</div>{/if}
	<div class="zoom">
		{#if !placing && tool !== 'wire' && !origin}{#if board.bays?.length && paused && resumeTraffic}
			<button class="traffic-action" onclick={resumeTraffic}>▶ Resume traffic</button>
			{:else if board.bays?.length && reduceMotion}
			<button class="traffic-action" aria-pressed={animateAnyway} onclick={()=>animateAnyway=!animateAnyway}>Animate dots</button>
			{:else if showTrafficKey}<TrafficKey directional={!!board.bays?.length} />{/if}{/if}
		{#if !dockCamera}<CameraControls {controls} />{/if}
	</div>
</div>

<style>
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
		background:#273937; color:#d9e3ce; border:1px solid #819580; border-radius:2px;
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
	@media (max-width: 700px) {
		.viewport {
			background-position: right 5% top 8%, center;
		}
	}
	.machine {
		--sprite-origin: calc(60px + var(--rise));
		position: absolute;
		z-index: 2;
		pointer-events: none;
		width: 98px;
		height: calc(85px + var(--rise));
		transform: translate(-50%, calc(-1 * var(--sprite-origin)));
		padding: 0;
		background: transparent;
		border: 0;
		color: var(--ink);
	}
	.machine::before {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: auto;
		clip-path: polygon(0 var(--sprite-origin), 6% 34%, 50% 0, 94% 30%, 100% var(--sprite-origin), 50% 100%);
	}
	.placing .machine::before { pointer-events: none; }
	.machine { cursor: pointer; }
	.panning .machine:active { cursor: grabbing; }
	.machine:disabled {
		opacity: 1;
	}
	.pod-timer {
		position: absolute;
		left: 84%;
		pointer-events: none;
		color: #fff1bd;
		background: #202b31;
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
		background: var(--finish), #232c30;
		border: 1px solid #53615c;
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
		--sprite-origin: 50%;
		height: max(50px, calc(2.6 * var(--label-size)));
	}
	.queue-feedback {
		position: absolute;
		bottom: 32px;
		left: 72%;
		display: grid;
		justify-items: start;
		background: #232c30;
		border: 1px solid #65716b;
		padding: 4px 6px;
		color: #fff4db;
		font: var(--label-size) var(--mono);
		white-space: nowrap;
		pointer-events: none;
	}
	.queue-feedback strong { color: #ffc1a2; display: flex; align-items: center; gap: 3px; }
	.request-tiles { display: flex; gap: 2px; }
	.request-tiles i { width: 8px; height: 5px; border: 1px solid #f2c585; background: #9e6b37;
		opacity: 0; transform: translateY(-5px); }
	.request-tiles i.filled { opacity: 1; transform: none; }
	.queue-feedback.animated .request-tiles i { transition: opacity 180ms ease-out, transform 180ms ease-out; }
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
		color: #f4d5a9;
		background: transparent;
		cursor: crosshair;
		touch-action: none;
	}
	.rim-handle {
		transform: none;
	}
	.rim-handle::before { content: ''; position: absolute; inset: 0; clip-path: var(--rim-stroke); }
	.rim-handle.revealed::before { background: rgb(255 200 113 / 65%); }
	.rim-handle:hover::before, .rim-handle:focus-visible::before { background: #ffdc8c; }
	.rim-handle.rising { transform: scaleX(-1); }
	.cable-end { width:var(--endpoint-size); height:var(--endpoint-size); cursor:grab; }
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
	.zoom,
	.hint {
		position: absolute;
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 3px;
		border: 1px solid #495557;
		background: var(--finish), #232c30;
		border-radius: 1px;
	}
	.zoom {
		right: var(--hud-gap);
		bottom: calc(var(--dock-clearance, 95px) + 5px);
	}
	.zoom:not(:has(*)) { display: none; }
	.zoom button,
	.hint button {
		display: grid;
		place-items: center;
		width: 30px;
		height: 28px;
		background: transparent;
		color: #c1ccc3;
	}
	.zoom .traffic-action { width:auto; padding:0 7px; font:600 11px var(--mono); color:#d0ebbf; }
	.hint {
		bottom: calc(var(--dock-clearance, 95px) + 5px);
		left: 50%;
		transform: translateX(-50%);
		white-space: nowrap;
		padding-left: 10px;
		color: #f6c596;
		font: 12px var(--mono);
	}
	@media (max-width: 700px) {
		.hint {
			left: var(--hud-gap);
			right: calc(var(--hud-gap) + 105px);
			width: fit-content;
			max-width: calc(100% - 135px);
			transform: none;
			white-space: normal;
		}
	}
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
</style>
