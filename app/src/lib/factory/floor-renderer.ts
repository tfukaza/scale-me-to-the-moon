import { LinkMotion, paintLead } from './link-motion';
import { AnimationFrames } from '../ui/animation-frames';
import { padFilm, padSteps } from './yard-atlas';
import { lifeUrl, paintLife } from './life';
import { deckTileSheet, deckRepeatSheet, deckShadowSheet, stampShadow } from './deck-sprites';
import { handoffSheet, updateHandoff, paintHandoff } from './floor-handoff';
import { raisedCable, socketRise } from './floor-cable';
import { motionStep, FloorMotion } from './floor-motion';
import type { InstancePhase } from './service-art';
import { podArtUrls, podOpacity, podInset, podSpriteX, podSpriteY, podStackHeight, podUrl } from './pod-art';
import type { Board, Kind, Machine } from './topology';
import { project, rimSides } from './isometric';
import { footprintRadius, machineRadius, type RimPort } from './topology';
import type { Point } from '$lib/game/polyline';
import { machineSprites, type machineSprite } from './machine-sprites';
import { drawDeck, earthFiber, mountingPlate, pixelPath, type Deck } from './floor-material';
import { pixelLine } from './pixel-line';
import type { ViewFrame } from './pixel-camera';
import { TrafficPlayback, dotSize, dotStyles, pixelCount, serviceSlotColor, slotOutline, slotOutlineColor, streakColors, type DotStyle, type PlaybackFrame, type PlaybackRoute, type TrafficPainter } from './traffic-playback';
import type { TrafficView } from '../game/traffic';
import { ethernetArt, jackOrigin, jackSprite, cableSheet, cableJackFacing, jackFacing, type JackFacing } from './ethernet-jack';

import { renderCrane } from './lunar-crane';
import { crateStamp } from './lunar-crates';
import { conveyorPainter, paintSorter, sorterSheet } from './floor-conveyor';
import { usesRim } from './lunar-transit';
import { rim } from './lunar-atlas.json';
import { liftSheet, paintMachine, drawExhaust } from './floor-sprite';
import type { QueueLine } from '../game/resources/broker';
import { exhaustSheet, foundationSheet, moduleSheet, readModuleSheet, mountRise, type Pressure } from './floor-exhaust';

export interface FloorNode extends Point {
	/** The yard draws this host directly on the deck. */
	park?: boolean;
	introAt?: number;
	line?: QueueLine;
	/** Center the assembly when a diagram already reserves the entire pad for its intake. */
	fullPad?: boolean;
	pressure?: Pressure;
	id: string;
	kind: Kind;
	instancePhase?: InstancePhase;
	copies?: readonly InstancePhase[];
	cluster?: Machine['cluster'];
	modules?: Machine['modules'];
	sprite: ReturnType<typeof machineSprite>;
	smoking?: boolean;
	active?: boolean;
}
export interface FloorRoute {
	yardStart?: boolean;
	yardEnd?: boolean;
	jacket?: string;
	id: string;
	pts: Point[];
	length: number;
	down: boolean;
	fixed?: boolean;
	mismatch: string;
}
export interface FloorArt {
	deck(ctx: CanvasRenderingContext2D, deck: Deck): void;
	mount(ctx: CanvasRenderingContext2D, nodes: FloorNode[], routes: FloorRoute[]): void;
	pulse(ctx: CanvasRenderingContext2D, route: PlaybackRoute, progress: number, style: DotStyle): void;
	readonly pulseDuration: number;
	admissions(ctx: CanvasRenderingContext2D): void;
	machine(ctx: CanvasRenderingContext2D, n: FloorNode, playback: TrafficPlayback, still: boolean): void;
}
export interface FloorFrame {
	yard?: {
		draw(ctx: CanvasRenderingContext2D, elapsedMs: number, still: boolean, links: LinkMotion): void;
		signals(ctx: CanvasRenderingContext2D, elapsedMs: number, still: boolean): void;
	};
	art?: FloorArt;
	/** Scrollable illustrations can present the raster directly to avoid WebGL scissoring. */
	directCanvas?: boolean;
	/** Output pixels per world pixel for a fixed composition on the shared art grid. */
	rasterScale?: number;
	frame: ViewFrame;
	nodes: FloorNode[];
	routes: FloorRoute[];
	flow: ReadonlyMap<string, number>;
	replyFlow: ReadonlyMap<string, number>;
	/** Every packet's cable crossings and machine stays, played back at `clock`. */
	traffic?: TrafficView;
	/** The simulated time to show, read every frame. */
	clock?: { readonly playhead: number; readonly previous: number };
	/** Machine limits drawn as rows of slots that their packets fill. */
	slots?: PlaybackFrame['slots'];
	speed: number;
	paused: boolean;
	animatePausedWarnings?: boolean;
	deck?: Deck;
	bays?: Board['bays'];
	scale?: number;
	platforms?: readonly Deck[];
	fibers?: Point[];
	guidePath?: readonly Point[];
	draft?: Point[];
	highlightCable?: FloorRoute;
	marked?: readonly string[];
	destination?: string;
	ingressId?: string;
	stillTraffic?: boolean;
	rim?: { center: Point; radius: number; side: RimPort['side']; socket: Point };
	suggestion?: Point;
	ghost?: Point & { url: string; radius: number };
}

const elbow = '/fiber-elbow.png',
	drop = '/fiber-drop.png';
const crateStrip = '/lunar/crate-strip.png';
const craneLife = '/lunar/crane-life.png';
const craneSheet = '/lunar/crane-sheet.png';
const conveyorSheet = '/lunar/rabbit-rim.png';

export async function decodeArt(url: string) {
	const image = new Image();
	image.src = url;
	await image.decode();
	return image;
}

async function loadArt(f: FloorFrame) {
	// The GPU atlas covers every buildable bay. Smaller canvas boards decode new machines as placed.
	const sprites = f.bays?.length ? machineSprites : f.art ? [] : f.nodes.map(node => node.sprite);
	const urls = new Set([...sprites.flatMap(s => [s.motionUrl, s.readUrl]),
		exhaustSheet, foundationSheet, padFilm, deckTileSheet, deckShadowSheet, handoffSheet, crateStrip, ...ethernetArt]);
	if (!f.bays?.length) {
		for (const s of sprites) if (s.art !== 'client' || !f.deck || f.fibers?.length === 0) urls.add(lifeUrl(s.model));
		if (f.nodes.some(n => n.cluster)) {
			urls.add(lifeUrl('pod-web-ready'));
			urls.add(lifeUrl('pod-render-ready'));
		}
	}
	if (f.bays?.length) for (const sprite of sprites) urls.add(sprite.url);
	if (f.bays?.length || f.nodes.some(n => n.cluster)) for (const url of podArtUrls) urls.add(url);
	if (f.bays?.length || f.nodes.some(n => n.modules?.length)) { urls.add(moduleSheet); urls.add(readModuleSheet); }
	if (f.bays?.length) { urls.add(deckRepeatSheet); urls.add(elbow); urls.add(drop); }
	else if (!f.art && f.fibers?.length !== 0 && f.deck && f.nodes.some(n => n.sprite.art === 'client')) {
		urls.add(craneSheet);
		urls.add(craneLife);
	}
	if (!f.art && !f.bays?.length) urls.add(conveyorSheet);
	if (!f.art && f.nodes.some(n => n.line)) urls.add(sorterSheet);
	if (!f.art && sprites.some(s => s.lift)) urls.add(liftSheet);
	return new Map(await Promise.all([...urls].map(async url => [url, await decodeArt(url)] as const)));
}

export async function drawFloor(layer: HTMLElement, frame: (elapsedMs?: number) => FloorFrame, signal: AbortSignal) {
	const initial = frame();
	const art = await loadArt(initial);
	if (signal.aborted) return;
	if (initial.bays?.length) {
		const fallback = () => {
			if (!signal.aborted) void drawCanvasFloor(layer, frame, signal, art, false);
		};
		try {
			const { drawGpuFloor } = await import('./gpu-floor');
			if (!signal.aborted) await drawGpuFloor(layer, frame, signal, art, fallback);
		} catch {
			fallback();
		}
		return;
	}
	await drawCanvasFloor(layer, frame, signal, art, !initial.directCanvas);
}

/** Render a lesson illustration without a second animation loop or WebGL context. */
export async function drawFloorStill(layer: HTMLElement, frame: FloorFrame, signal: AbortSignal) {
	const art = await loadArt(frame);
	if (!signal.aborted) await drawCanvasFloor(layer, () => frame, signal, art, false, true);
}

async function drawCanvasFloor(
	layer: HTMLElement,
	frame: (elapsedMs?: number) => FloorFrame,
	signal: AbortSignal,
	art: Map<string, HTMLImageElement>,
	usePresenter: boolean,
	singleFrame = false,
) {
	const crane = art.has(craneSheet) ? renderCrane(art.get(craneSheet)!, 'Dither', 0) : undefined;
	const conveyor = art.has(conveyorSheet) ? await conveyorPainter(art.get(conveyorSheet)!, 'Dither') : undefined;
	if (signal.aborted) return;
	const footing = art.get(foundationSheet)!;
	const tiles = art.get(deckTileSheet)!;
	const shadows = art.get(deckShadowSheet)!;
	const canvas = document.createElement('canvas'),
		terrain = document.createElement('canvas'),
		wires = document.createElement('canvas');
	const ctx = canvas.getContext('2d')!,
		ground = terrain.getContext('2d')!,
		leads = wires.getContext('2d')!;
	layer.replaceChildren(canvas);
	layer.dataset.renderer = 'canvas2d';
	let present: (() => void) | undefined;
	let release: (() => void) | undefined;
	async function enableWebGL() {
		const { Application, Sprite, Texture } = await import('pixi.js');
		if (signal.aborted) return;
		const app = new Application();
		await app.init({
			width: canvas.width,
			height: canvas.height,
			resolution: 1,
			antialias: false,
			backgroundAlpha: 0,
			preference: 'webgl',
			autoStart: false,
		});
		if (signal.aborted) {
			app.destroy(true, { children: true });
			return;
		}
		const texture = Texture.from(canvas, true);
		texture.dynamic = true;
		texture.source.scaleMode = 'nearest';
		app.stage.addChild(new Sprite(texture));
		present = () => {
			if (app.screen.width !== canvas.width || app.screen.height !== canvas.height) {
				app.renderer.resize(canvas.width, canvas.height);
				texture.source.resize(canvas.width, canvas.height);
			}
			texture.source.update();
			app.render();
		};
		release = () => {
			app.destroy(true, { children: true });
			texture.destroy(true);
		};
		app.canvas.addEventListener(
			'webglcontextlost',
			() => {
				if (signal.aborted) return;
				present = undefined;
				layer.replaceChildren(canvas);
				layer.dataset.renderer = 'canvas2d';
			},
			{ once: true },
		);
		present();
		layer.replaceChildren(app.canvas);
		layer.dataset.renderer = 'webgl';
	}
	let oldNodes: FloorNode[] | undefined,
		oldView: ViewFrame | undefined,
		oldDeck: Deck | undefined,
		oldPlatforms: FloorFrame['platforms'],
		oldFibers: Point[] | undefined,
		oldRoutes: FloorRoute[] | undefined;
	const phaseColors: Record<InstancePhase, string> = {
		ready: '#93ead7',
		starting: '#edc479',
		draining: '#d0a1dc',
		failed: '#ee8d77',
		offline: '#738381',
	};
	function virtualPad(p: Point, phase: InstancePhase) {
		ctx.save();
		ctx.translate(Math.round(p.x), Math.round(p.y));
		const color = phaseColors[phase];
		const edges = plates.get(machineRadius)!.edges;
		ctx.strokeStyle = color;
		ctx.lineJoin = 'bevel';
		ctx.beginPath();
		ctx.moveTo(edges[0][0].x, edges[0][0].y);
		for (const [a, b] of edges) {
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
		}
		ctx.globalAlpha = 0.22;
		ctx.lineWidth = 8;
		ctx.stroke();
		ctx.globalAlpha = 0.9;
		for (const edge of edges) pixelPath(ctx, edge, color, 2);
		ctx.restore();
	}
	let oldRatio = 0;
	let elapsedMs = 0, raf = 0;
	const frames = new AnimationFrames();
	const motion = new FloorMotion();
	const links = new LinkMotion();
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const plates = new Map(
		[machineRadius, footprintRadius('client')].map((r) => [r, mountingPlate(r)]),
	);
	function drawPad(x: number, y: number, stage: number) {
		if (stage < 0) return;
		if (stage >= padSteps) ctx.drawImage(footing, 0, 0, 160, 160, x - 80, y - 110, 160, 160);
		else ctx.drawImage(art.get(padFilm)!, (stage % 4) * 160, Math.floor(stage / 4) * 160, 160, 160, x - 80, y - 110, 160, 160);
		if (stage >= padSteps - 1) stampShadow(ctx, shadows, x, y, true);
	}
	function plate(p: Point, radius: number, stage = padSteps) {
		// Keep the original single ingress socket and extend the other two
		// rows of the modem pad off deck, clear of the buildable cells.
		const edge = radius !== machineRadius;
		const x = Math.round(p.x) - (edge ? 24 : 0);
		const y = Math.round(p.y) - (edge ? 14 : 0);
		drawPad(x, y, stage);
	}
	function marker(p: Point, valid: boolean, radius = machineRadius) {
		ctx.save();
		ctx.translate(Math.round(p.x), Math.round(p.y));
		for (const edge of plates.get(radius)!.edges)
			pixelPath(ctx, edge, valid ? '#b6db9d' : '#efbd82', 2);
		ctx.restore();
	}
	function paintJack(point: Point, selected: boolean, facing: JackFacing) {
		ctx.drawImage(art.get(jackSprite(facing, selected))!, Math.round(point.x) - jackOrigin.x,
			Math.round(point.y) - jackOrigin.y);
	}
	function jacks(f: FloorFrame, front: boolean) {
		for (const { route: r, count, parts } of links.leads.values()) {
			if (!count) continue;
			const mounts = raisedCable(r.pts).mounts;
			if (mounts.length < 2) continue;
			for (let i = 0; i < (count === parts.length ? 2 : 1); i++) {
				if (i ? r.yardEnd : r.yardStart) continue;
				const facing = cableJackFacing(mounts, !!i);
				if (front === (facing === 'right' || facing === 'bottom'))
					paintJack(mounts[i ? mounts.length - 1 : 0], r === f.highlightCable, facing);
			}
		}
	}
	const playback = new TrafficPlayback();
	const stamps = new Map(dotStyles.map(style => [style, crateStamp(art.get(crateStrip)!, style)]));
	let markerDiameter = 12, streakWidth = 3;
	const hex = (color: number) => '#' + color.toString(16).padStart(6, '0');
	let integratedArt: FloorArt | undefined;
	const pulse = (route: PlaybackRoute, progress: number, style: DotStyle) =>
		integratedArt?.pulse(ctx, route, progress, style);
	const colors = { reply: '#46beff', request: '#58f9a6', rejected: '#ff5e39', background: '#bdc9ec', waiting: '#ffd27e' };
	const painter: TrafficPainter = {
		mounted: true,
		flash(points, count, style) {
			for (let width = 5; width >= 1; width -= 2) {
				ctx.globalAlpha = width === 5 ? 0.3 : 1;
				ctx.fillStyle = width === 1 ? '#ffffdc' : colors[style];
				for (let i = 1; i < count; i++)
					pixelLine(ctx, points[i-1].x, points[i-1].y, points[i].x, points[i].y, width);
			}
			ctx.globalAlpha = 1;
		},
		streak(points, count, style) {
			ctx.fillStyle = hex(style.lost ? streakColors.lost : style.kind === 'background' ? streakColors.background
				: style.reply ? streakColors.reply : streakColors.request);
			ctx.globalAlpha = style.alpha;
			for (let i = 1; i < count; i++)
				pixelLine(ctx, points[i - 1].x, points[i - 1].y, points[i].x, points[i].y, streakWidth);
			ctx.globalAlpha = 1;
		},
		dot(x, y, style: DotStyle) {
			ctx.drawImage(stamps.get(style)!, Math.round(x) - 12, Math.round(y) - 12);
		},
		more(x, y, count) {
			ctx.fillStyle = '#edffcd';
			pixelCount(ctx, count, Math.round(x - 2), Math.round(y - 3), Math.max(1, Math.round(markerDiameter / 8)));
		},
		slot(x, y, state) {
			if (state === 'serving' || state === 'waiting') return painter.dot(x, y, state === 'serving' ? 'request' : 'waiting');
			ctx.fillStyle = hex(state === 'service' ? serviceSlotColor : slotOutlineColor);
			slotOutline(ctx, x, y, markerDiameter);
		},
	};
	let shownPlayhead = NaN, drawnPlayhead = NaN;
	const paintChip = (x: number, y: number, size: number, color: number) => {
		ctx.fillStyle = '#' + color.toString(16);
		ctx.fillRect(x, y, size, size);
	};
	let lastFrame: FloorFrame | undefined;
	const pending = new Set<string>();
	function machineImage(url: string) {
		const loaded = art.get(url);
		if (!loaded && !pending.has(url)) {
			pending.add(url);
			void decodeArt(url).then(image => {
				if (signal.aborted) return;
				art.set(url, image);
				pending.delete(url);
				lastFrame = undefined;
			}).catch(error => console.warn('Could not load machine sprite', url, error));
		}
		return loaded;
	}
	function paintGhost(ghost: NonNullable<FloorFrame['ghost']>) {
		const preview = machineImage(ghost.url);
		const model = ghost.url.split('/').pop()?.replace(/\.png$/, '');
		if (model) machineImage(lifeUrl(model));
		if (!preview) return;
		ctx.globalAlpha = 0.7;
		ctx.drawImage(preview, Math.round(ghost.x) - 68, Math.round(ghost.y) - 100 - mountRise);
		ctx.globalAlpha = 1;
	}
	function draw(timestamp: number) {
		if (!singleFrame) raf = requestAnimationFrame(draw);
		const now = frames.sample(timestamp);
		if (now === undefined) return;
		const dt = Math.min(100, frames.elapsedMs);
		// The interval just completed ran at the previous speed. Sample
		// the title's recorded traffic, cable work and hardware together.
		if (lastFrame && !lastFrame.paused && !(lastFrame.stillTraffic ?? reduced.matches))
			elapsedMs += motionStep(dt, lastFrame.speed);
		const f = frame(elapsedMs),
			v = f.frame;
		const still = f.stillTraffic ?? reduced.matches;
		// A host without its own clock shows its model's latest moment.
		const playhead = f.clock?.playhead ?? f.traffic?.now ?? 0;
		if (!(f.guidePath || f.suggestion) && f === lastFrame && v === oldView && playhead === shownPlayhead && !links.moving && !motion.needsFrame(still, f.paused, f.animatePausedWarnings)) return;
		lastFrame = f;
		shownPlayhead = playhead;
		// Below native zoom, sample the entire floor once at physical resolution.
		const physicalScale = (f.scale ?? 1) * (window.devicePixelRatio || 1);
		const ratio = f.rasterScale ?? Math.min(1, physicalScale);
		const width = Math.max(1, f.rasterScale ? Math.round(v.width * ratio) : Math.ceil(v.width * ratio)),
			height = Math.max(1, Math.ceil(v.height * ratio));
		const moved =
			oldRatio !== ratio ||
			!oldView ||
			v.width !== oldView.width ||
			v.height !== oldView.height ||
			v.left !== oldView.left ||
			v.top !== oldView.top;
		oldRatio = ratio;
		if (canvas.width !== width || canvas.height !== height) {
			for (const surface of [canvas, terrain, wires]) {
				surface.width = width;
				surface.height = height;
			}
			ctx.imageSmoothingEnabled = false;
		}
		const fibersMoved =
			f.fibers !== oldFibers &&
			(f.fibers?.length !== oldFibers?.length ||
				f.fibers?.some(
					(point, index) => point.x !== oldFibers?.[index]?.x || point.y !== oldFibers[index].y,
				));
		const platformsMoved =
			f.platforms?.length !== oldPlatforms?.length ||
			f.platforms?.some((p, i) => {
				const prior = oldPlatforms?.[i];
				return (
					!prior ||
					p.x !== prior.x ||
					p.y !== prior.y ||
					p.width !== prior.width ||
					p.height !== prior.height
				);
			});
		const relocated = f.nodes.length !== oldNodes?.length || f.nodes.some((n, i) => {
			const prior = oldNodes?.[i];
			return !prior || n.x !== prior.x || n.y !== prior.y || n.fullPad !== prior.fullPad || n.sprite.art !== prior.sprite.art;
		});
		if (
			moved || relocated ||
			platformsMoved ||
			f.deck?.x !== oldDeck?.x || f.deck?.y !== oldDeck?.y ||
			f.deck?.width !== oldDeck?.width ||
			f.deck?.height !== oldDeck?.height ||
			fibersMoved
		) {
			ground.setTransform(1, 0, 0, 1, 0, 0);
			ground.clearRect(0, 0, width, height);
			ground.imageSmoothingEnabled = false;
			ground.setTransform(ratio, 0, 0, ratio, -v.left * ratio, -v.top * ratio);
			if (f.deck) {
				if (f.bays?.length && f.fibers) for (const p of f.fibers)
					earthFiber(ground, v, art.get(elbow)!, art.get(drop)!, p);
				if (f.art) f.art.deck(ground, f.deck);
				else if (f.platforms) for (const platform of f.platforms) drawDeck(ground, platform, v, tiles);
				else drawDeck(ground, f.deck, v, tiles);
				for (const bay of f.bays ?? []) {
					const { x, y, width: w, height: h } = bay;
					const border = [
						{ x, y },
						{ x: x + w, y },
						{ x: x + w, y: y + h },
						{ x, y: y + h },
						{ x, y },
					].map(project);
					pixelPath(ground, border, '#738780', 2, 10);
				}
			}
			oldNodes = f.nodes;
			oldDeck = f.deck;
			oldPlatforms = f.platforms;
		}
		oldFibers = f.fibers;
		const rewired = !f.art && links.update(f.routes, now, elapsedMs, still, f.paused);
		if (
			moved || rewired ||
			(f.art && relocated) || f.routes.length !== oldRoutes?.length ||
			f.routes.some((r, i) => {
				const prior = oldRoutes?.[i];
				return (
					!prior || prior.pts !== r.pts || prior.jacket !== r.jacket || prior.down !== r.down || prior.mismatch !== r.mismatch
				);
			})
		) {
			leads.setTransform(1, 0, 0, 1, 0, 0);
			leads.clearRect(0, 0, width, height);
			leads.imageSmoothingEnabled = false;
			leads.setTransform(ratio, 0, 0, ratio, -v.left * ratio, -v.top * ratio);
			if (f.art) f.art.mount(leads, f.nodes, f.routes);
			else for (const lead of links.leads.values()) {
				const r = lead.route;
				const core = raisedCable(r.pts);
				paintLead(leads, art.get(cableSheet)!, lead);
				if (lead.count === lead.parts.length && !r.down && !r.mismatch) {
					leads.globalAlpha = 0.14;
					pixelPath(leads, core.pts, '#b9fff4', 2);
					leads.globalAlpha = 1;
				}
			}
			oldRoutes = f.routes;
		}
		oldView = v;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, width, height);
		motion.update(f.nodes, now, elapsedMs, still, f.paused && f.animatePausedWarnings ? now : elapsedMs, f.paused);
		// A wide deck can cross in front of the long drop. Tuck the hanging
		// section behind the deck and draw the moving jib with the machines.
		if (crane) {
			ctx.setTransform(ratio, 0, 0, ratio, -v.left * ratio, -v.top * ratio);
			for (const n of f.nodes) if (n.sprite.art === 'client') {
				const pose = motion.poses.get(n.id)!;
				if (pose.life !== -1) continue;
				crane(ctx, Math.round(n.x) - (n.fullPad ? 0 : 24), Math.round(n.y) - (n.fullPad ? 0 : 14) - mountRise, elapsedMs, still,
					n.active ? (elapsedMs % 750) / 750 : -1, false, v.top + v.height, 'tail', pose.dx);
			}
			ctx.setTransform(1, 0, 0, 1, 0, 0);
		}
		ctx.drawImage(terrain, 0, 0);
		ctx.setTransform(ratio, 0, 0, ratio, -v.left * ratio, -v.top * ratio);
		if (f.deck) {
			ctx.globalCompositeOperation = 'source-atop';
			for (const n of f.nodes) {
				if (n.park || motion.poses.get(n.id)!.pad < 0) continue;
				const edge = !f.art && !n.fullPad && footprintRadius(n.kind, n.sprite.art) !== machineRadius;
				stampShadow(ctx, shadows, n.x - (edge ? 24 : 0), n.y - (edge ? 14 : 0));
			}
			ctx.globalCompositeOperation = 'source-over';
		}
		ctx.drawImage(wires, v.left, v.top, width / ratio, height / ratio);
		const scale = f.scale ?? 1;
		markerDiameter = dotSize(scale);
		streakWidth = Math.max(2, Math.round(3 / Math.min(1, scale)));
		integratedArt = f.art;
		painter.pulse = f.art ? pulse : undefined;
		if (!still) f.art?.admissions(ctx);
		playback.paint({ routes: f.art ? f.routes : links.connected, nodes: f.nodes, traffic: f.traffic, playhead, realNow: now,
			previous: Number.isNaN(drawnPlayhead) || playhead < drawnPlayhead ? f.clock?.previous ?? playhead : drawnPlayhead, scale, still, integrated: !!f.art, pulseDuration: f.art?.pulseDuration }, painter);
		drawnPlayhead = playhead;
		const emphasis = reduced.matches ? 1 : 0.72 + 0.28 * Math.cos(now * Math.PI / 650);
		if (f.guidePath) {
			ctx.globalAlpha = emphasis;
			pixelPath(ctx, raisedCable(f.guidePath).mounts, '#ffcc83', streakWidth, 8);
			ctx.globalAlpha = 1;
		}
		if (f.highlightCable) pixelPath(ctx, raisedCable(f.highlightCable.pts).pts, '#ffdc8c', 3);
		if (f.draft) pixelPath(ctx, raisedCable(f.draft).mounts, f.destination ? '#b8dc9e' : '#ffdc8c', 4, 8);
		if (!f.art) {
			jacks(f, false);
			for (const part of motion.removed) if (part.pad !== undefined)
				drawPad(part.x + 68, part.z, part.pad);
		}
		for (const n of f.nodes) {
			if (n.park) continue;
			const radius = f.art || n.fullPad ? machineRadius : footprintRadius(n.kind, n.sprite.art);
			if (!f.art) plate(n, radius, motion.poses.get(n.id)!.pad);
			if (n.instancePhase || n.copies?.length) virtualPad(n, n.instancePhase ?? n.copies![0]);
			if (f.marked?.includes(n.id)) marker(n, n.id === f.destination, radius);
		}
		if (f.suggestion) { ctx.globalAlpha = emphasis; marker(f.suggestion, false); ctx.globalAlpha = 1; }
		if (f.ghost) {
			plate(f.ghost, f.ghost.radius);
			marker(f.ghost, true, f.ghost.radius);
		}

		motion.paint(now, paintChip);
		if (!f.art) jacks(f, true);
		f.yard?.draw(ctx, elapsedMs, still, links);
		for (const part of motion.removed) {
			const wide = crane && part.model === 'client';
			const image = machineImage(wide ? craneLife : lifeUrl(part.model));
			if (image) paintLife(ctx, image, part.life, part.x - (wide ? 196 : 0), part.y - (wide ? 76 : 0));
		}
		if (f.rim) {
			const { center, radius, side } = f.rim;
			ctx.save();
			ctx.translate(Math.round(center.x), Math.round(center.y) - socketRise);
			const edge = plates.get(radius)!.edges[rimSides.indexOf(side)];
			pixelPath(ctx, edge, '#38433c', 4);
			pixelPath(ctx, edge, '#ffcc83', 2);
			ctx.restore();
		}
		if (f.rim) {
			const { side, socket } = f.rim;
			paintJack({ x: socket.x, y: socket.y - socketRise }, true, jackFacing[side]);
		}
		// The machine being placed takes its turn in the back-to-front order, so nearer machines stand in front of it.
		let ghost = f.ghost;
		for (const n of f.nodes) {
			if (n.park) continue;
			if (ghost && n.y > ghost.y) {
				paintGhost(ghost);
				ghost = undefined;
			}
			if (f.art) {
				f.art.machine(ctx, n, playback, still);
				continue;
			}
			const pose = motion.poses.get(n.id)!;
			const modem = n.sprite.art === 'client';
			const bx = Math.round(n.x) - (modem && !n.fullPad ? 24 : 0);
			const by = Math.round(n.y) - mountRise - (modem && !n.fullPad ? 14 : 0);
			if (pose.life === -2) continue;
			if (pose.life >= 0) {
				const wide = modem && crane;
				const image = machineImage(wide ? craneLife : lifeUrl(n.sprite.model));
				if (image) paintLife(ctx, image, pose.life, bx - (wide ? 264 : 68), by - (wide ? 176 : 100 + n.sprite.rise));
				continue;
			}
			if (modem && crane) {
				crane(ctx, bx, by, elapsedMs, still, n.active ? (elapsedMs % 750) / 750 : -1,
					false, v.top + v.height, 'body', pose.dx);
				if (pose.exhaust) drawExhaust(ctx, art.get(exhaustSheet)!, pose.exhaust, n.fullPad ? 7 : -17, n.fullPad ? -48 : -62);
				continue;
			}
			const line = n.sprite.model === 'rabbitmq' ? n.line : undefined;
			const raised = line && usesRim(line);
			if (n.sprite.model === 'rabbitmq') {
				if (raised) conveyor?.railing(ctx, bx, by, false);
				else ctx.drawImage(footing, 160, 0, 160, 160, bx-80, by-110, 160, 160);
			}
			const x = bx + pose.dx, y = by + Math.round(pose.dy) + (raised ? rim.bodyY : 0);
			const service = playback.occupancy(n.id)?.service;
			if (service && (pose.frame % 6 === 0 || pose.read === undefined)) pose.read = service.kind === 'read';
			if (pose.frame < 6) pose.read = undefined;
			const sheet = machineImage(pose.read ? n.sprite.readUrl : n.sprite.motionUrl);
			if (!sheet) continue;
			const col = pose.frame % 6, row = Math.floor(pose.frame / 6);
			const sorter = line && (!n.pressure || n.pressure === 'strained') && machineImage(sorterSheet);
			if (pose.tierY) {
				const h = 132 + n.sprite.rise - pose.tierClip;
				ctx.drawImage(sheet, 0, 0, 136, h, x - 68, y - 100 - n.sprite.rise + pose.tierY, 136, h);
			} else if (!sorter || !line || !paintSorter(ctx, sorter, line, x, y, playhead, still))
				paintMachine(ctx, pose, x, y, sheet, n.sprite.lift ? machineImage(liftSheet) : undefined);
			if (line) conveyor?.unload(ctx, line, bx, by, playhead, still);
			const handoff = updateHandoff(pose, playback, elapsedMs, still, !f.traffic && !!n.active);
			if (handoff) paintHandoff(ctx, art.get(handoffSheet)!, handoff);
			if (n.modules) for (let i = 0; i < n.modules.length; i++) {
				if (pose.modules[i] >= 0) {
					const film = machineImage(lifeUrl('sqlite'));
					if (film) paintLife(ctx, film, pose.modules[i], bx - 37, by - 84 - i * 28);
					continue;
				}
				const module = n.modules[i];
				const image = machineImage(pose.read ? readModuleSheet : moduleSheet);
				if (!image) continue;
				const closed = module.status === 'File closed';
				ctx.drawImage(image, closed ? 0 : col*136, closed ? 0 : row*132, 136, 132,
					bx + 31 - 68, by + 16 - 100 - i*28, 136, 132);
			}
			if (n.cluster?.kind === 'host') {
				const pods = n.cluster.pods;
				for (let i = 0; i < pods.length; i++) {
					const pod = pods[i];
					const top = pose.pods?.get(pod.id)?.y ?? podSpriteY - podStackHeight(pods, i);
					ctx.globalAlpha = podOpacity(pod.phase, now, !!f.paused || (f.stillTraffic ?? reduced.matches));
					const part = pose.pods?.get(pod.id);
					if (part && part.life >= 0) {
						const film = machineImage(lifeUrl(part.model));
						if (film) paintLife(ctx, film, part.life, x - 68 + podSpriteX, y - 100 + podInset + Math.round(top));
						continue;
					}
					const podImage = machineImage(podUrl(pod));
					if (podImage) ctx.drawImage(podImage, x - 68 + podSpriteX, y - 100 + podInset + Math.round(top));
				}
				ctx.globalAlpha = 1;
			}
			if (n.copies?.length) {
				for (let i = 0; i < n.copies.length; i++) {
					const top = y - 16 + i * 8;
					ctx.fillStyle = '#233638';
					ctx.fillRect(x + 23, top, 7, 8);
					ctx.fillStyle = phaseColors[n.copies[i]];
					ctx.fillRect(x + 24, top + 1, 5, 5);
				}
			}
			if (pose.exhaust) drawExhaust(ctx, art.get(exhaustSheet)!, pose.exhaust, bx - Math.round(n.x), by + mountRise - Math.round(n.y) + (raised ? rim.bodyY : 0));
		}
		if (ghost) paintGhost(ghost);
		if (f.slots && !f.art) playback.paintIndicators(f.slots, scale, painter);
		f.yard?.signals(ctx, elapsedMs, still);
		present?.();
	}
	draw(performance.now());
	signal.addEventListener(
		'abort',
		() => {
			cancelAnimationFrame(raf);
			release?.();
			canvas.remove();
		},
		{ once: true },
	);
	if (usePresenter)
		void enableWebGL().catch(() => {
			present = undefined;
		});
}
