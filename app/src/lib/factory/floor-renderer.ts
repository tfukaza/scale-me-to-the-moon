import { cableJacket } from './cable-colors';
import { FloorMotion } from './floor-motion';
import type { InstancePhase } from './service-art';
import { podArtUrls, podOpacity, podSpriteX, podSpriteY, podStackHeight, podUrl } from './pod-art';
import type { Board, Kind, Machine } from './topology';
import { floorAspectRatio, project, rimSides } from './isometric';
import { footprintRadius, machineRadius, type RimPort } from './topology';
import type { Point } from '$lib/game/polyline';
import { machineSprites, type machineSprite } from './machine-sprites';
import { drawDeck, earthFiber, mountingPlate, pixelPath, type Deck } from './floor-material';
import { pixelLine } from './pixel-line';
import type { ViewFrame } from './pixel-camera';
import { TrafficPlayback, dotSize, dotStyles, packetStamp, pixelCount, serviceSlotColor, slotOutline, slotOutlineColor, streakColors, type DotStyle, type PlaybackFrame, type TrafficPainter } from './traffic-playback';
import type { TrafficView } from '../game/traffic';
import { ethernetArt, ethernetOrigins, cableJackFacing, jackFacing, type JackFacing } from './ethernet-jack';

export interface FloorNode extends Point {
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
	jacket?: string;
	id: string;
	pts: Point[];
	length: number;
	down: boolean;
	fixed?: boolean;
	mismatch: string;
}
export interface FloorFrame {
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
	extension?: Point[];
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
const smoke = '/machines/overload.png';
export const moduleScale = 0.42;
export const moduleTile = (index: number) => ({ x: 76, y: 36 - index * 28 });
export const moduleArtUrl = (art: string) => '/machines/stack/' + art + '.png';
export const vents: Record<string, [number, number]> = {
	client: [0, 0],
	app: [-6, 30],
	cache: [-6, 30],
	primary: [0, 29],
	replica: [0, 29],
	router: [8, 28],
	balance: [0, 30],
};

async function decodeArt(url: string) {
	const image = new Image();
	image.src = url;
	await image.decode();
	return image;
}

async function loadArt(f: FloorFrame) {
	// The GPU atlas covers every buildable bay. Smaller canvas boards decode new machines as placed.
	const sprites = f.bays?.length ? machineSprites : f.nodes.map(node => node.sprite);
	const urls = new Set([...sprites.flatMap(s => [s.url, s.motionUrl]), smoke, elbow, drop, ...ethernetArt, ...podArtUrls]);
	return new Map(await Promise.all([...urls].map(async url => [url, await decodeArt(url)] as const)));
}

export async function drawFloor(layer: HTMLElement, frame: () => FloorFrame, signal: AbortSignal) {
	const art = await loadArt(frame());
	if (signal.aborted) return;
	if (frame().bays?.length) {
		const fallback = () => {
			if (!signal.aborted) drawCanvasFloor(layer, frame, signal, art, false);
		};
		try {
			const { drawGpuFloor } = await import('./gpu-floor');
			if (!signal.aborted) await drawGpuFloor(layer, frame, signal, art, fallback);
		} catch {
			fallback();
		}
		return;
	}
	drawCanvasFloor(layer, frame, signal, art, true);
}

function drawCanvasFloor(
	layer: HTMLElement,
	frame: () => FloorFrame,
	signal: AbortSignal,
	art: Map<string, HTMLImageElement>,
	usePresenter: boolean,
) {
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
	let oldView: ViewFrame | undefined,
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
	let elapsedMs = 0,
		last = 0,
		raf = 0;
	const motion = new FloorMotion();
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const plates = new Map(
		[machineRadius, footprintRadius('client')].map((r) => [r, mountingPlate(r)]),
	);
	function plate(p: Point, radius: number) {
		const stamp = plates.get(radius)!;
		ctx.drawImage(stamp.canvas, Math.round(p.x) + stamp.left, Math.round(p.y) + stamp.top);
	}
	function marker(p: Point, valid: boolean, radius = machineRadius) {
		ctx.save();
		ctx.translate(Math.round(p.x), Math.round(p.y));
		for (const edge of plates.get(radius)!.edges)
			pixelPath(ctx, edge, valid ? '#b6db9d' : '#efbd82', 2);
		ctx.restore();
	}
	function paintJack(point: Point, selected: boolean, { mirrored, rear }: JackFacing) {
		const origin = ethernetOrigins[Number(rear)];
		const anchorX = origin.x + Number(mirrored);
		ctx.save();
		ctx.translate(Math.round(point.x), Math.round(point.y));
		if (mirrored) ctx.scale(-1, 1);
		ctx.drawImage(art.get(ethernetArt[Number(rear) * 2 + Number(selected)])!, -anchorX, -origin.y);
		ctx.restore();
	}
	const playback = new TrafficPlayback();
	const stamps = new Map(dotStyles.map(style => [style, packetStamp(style)]));
	let markerDiameter = 12, streakWidth = 3;
	const hex = (color: number) => '#' + color.toString(16).padStart(6, '0');
	const painter: TrafficPainter = {
		streak(points, count, style) {
			ctx.fillStyle = hex(style.lost ? streakColors.lost : style.kind === 'background' ? streakColors.background
				: style.reply ? streakColors.reply : streakColors.request);
			ctx.globalAlpha = style.alpha;
			for (let i = 1; i < count; i++)
				pixelLine(ctx, points[i - 1].x, points[i - 1].y, points[i].x, points[i].y, streakWidth);
			ctx.globalAlpha = 1;
		},
		dot(x, y, style: DotStyle) {
			const height = Math.round(markerDiameter * floorAspectRatio);
			ctx.drawImage(stamps.get(style)!, Math.round(x - markerDiameter / 2), Math.round(y - height / 2), markerDiameter, height);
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
		if (!preview) return;
		ctx.globalAlpha = 0.7;
		ctx.drawImage(preview, Math.round(ghost.x) - 68, Math.round(ghost.y) - 100);
		ctx.globalAlpha = 1;
	}
	function draw(now: number) {
		raf = requestAnimationFrame(draw);
		if (last && now - last < 1000 / 30 - 1) return;
		const dt = last ? Math.min(100, now - last) : 0;
		last = now;
		const f = frame(),
			v = f.frame;
		const still = f.stillTraffic ?? reduced.matches;
		// A host without its own clock shows its model's latest moment.
		const playhead = f.clock?.playhead ?? f.traffic?.now ?? 0;
		if (f === lastFrame && playhead === shownPlayhead && !motion.needsFrame(still, f.paused, f.animatePausedWarnings)) return;
		lastFrame = f;
		shownPlayhead = playhead;
		const ratio = f.bays?.length ? Math.min(1, Math.max(0.12, (f.scale ?? 1) * 1.35)) : 1;
		const width = Math.max(1, Math.ceil(v.width * ratio)),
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
		if (
			moved ||
			platformsMoved ||
			f.deck?.width !== oldDeck?.width ||
			f.deck?.height !== oldDeck?.height ||
			fibersMoved
		) {
			ground.setTransform(1, 0, 0, 1, 0, 0);
			ground.clearRect(0, 0, v.width, v.height);
			ground.setTransform(ratio, 0, 0, ratio, -v.left * ratio, -v.top * ratio);
			if (f.deck) {
				const head = art.get(elbow)!,
					tail = art.get(drop)!;
				if (f.fibers) for (const anchor of f.fibers) earthFiber(ground, v, head, tail, anchor);
				else earthFiber(ground, v, head, tail);
				if (f.platforms) for (const platform of f.platforms) drawDeck(ground, platform, v);
				else drawDeck(ground, f.deck, v);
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
			oldDeck = f.deck;
			oldPlatforms = f.platforms;
		}
		oldFibers = f.fibers;
		if (
			moved ||
			f.routes.length !== oldRoutes?.length ||
			f.routes.some((r, i) => {
				const prior = oldRoutes?.[i];
				return (
					!prior || prior.pts !== r.pts || prior.jacket !== r.jacket || prior.down !== r.down || prior.mismatch !== r.mismatch
				);
			})
		) {
			leads.setTransform(1, 0, 0, 1, 0, 0);
			leads.clearRect(0, 0, v.width, v.height);
			leads.setTransform(ratio, 0, 0, ratio, -v.left * ratio, -v.top * ratio);
			for (const r of f.routes) {
				pixelPath(leads, r.pts, '#192629', 5);
				pixelPath(leads, r.pts, cableJacket(r), 3);
			}
			oldRoutes = f.routes;
		}
		oldView = v;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, v.width, v.height);
		ctx.drawImage(terrain, 0, 0);
		ctx.setTransform(ratio, 0, 0, ratio, -v.left * ratio, -v.top * ratio);
		for (const n of f.nodes) {
			const radius = footprintRadius(n.kind, n.sprite.art);
			if (f.deck) plate(n, radius);
			if (n.instancePhase || n.copies?.length) virtualPad(n, n.instancePhase ?? n.copies![0]);
			if (f.marked?.includes(n.id)) marker(n, n.id === f.destination, radius);
		}
		if (f.suggestion) marker(f.suggestion, false);
		if (f.ghost) {
			plate(f.ghost, f.ghost.radius);
			marker(f.ghost, true, f.ghost.radius);
		}
		if (f.extension) pixelPath(ctx, f.extension, '#b3c49d', 2, 7);
		ctx.drawImage(wires, v.left, v.top, width / ratio, height / ratio);
		if (!f.paused && !(f.stillTraffic ?? reduced.matches)) elapsedMs += dt * f.speed;
		motion.paint(now, paintChip);
		const scale = f.scale ?? 1;
		markerDiameter = dotSize(scale);
		streakWidth = Math.max(2, Math.round(3 / Math.min(1, scale)));
		playback.paint({ routes: f.routes, nodes: f.nodes, traffic: f.traffic, playhead,
			previous: f.clock?.previous ?? (Number.isNaN(drawnPlayhead) ? playhead : drawnPlayhead), scale, still, slots: f.slots }, painter);
		drawnPlayhead = playhead;
		if (f.highlightCable) pixelPath(ctx, f.highlightCable.pts, '#ffdc8c', 3);
		if (f.draft) pixelPath(ctx, f.draft, f.destination ? '#b8dc9e' : '#ffdc8c', 4, 8);
		if (f.rim) {
			const { center, radius, side } = f.rim;
			ctx.save();
			ctx.translate(Math.round(center.x), Math.round(center.y));
			const edge = plates.get(radius)!.edges[rimSides.indexOf(side)];
			pixelPath(ctx, edge, '#38433c', 4);
			pixelPath(ctx, edge, '#ffcc83', 2);
			ctx.restore();
		}
		for (const r of f.routes) {
			const start = r.pts[0],
				end = r.pts[r.pts.length - 1];
			paintJack(start, r === f.highlightCable, cableJackFacing(r.pts, false));
			paintJack(end, r === f.highlightCable, cableJackFacing(r.pts, true));
		}
		if (f.rim) {
			const { side, socket } = f.rim;
			paintJack(socket, true, jackFacing[side]);
		}
		motion.update(f.nodes, now, elapsedMs, still, f.paused && f.animatePausedWarnings ? now : elapsedMs);
		// The machine being placed takes its turn in the back-to-front order, so nearer machines stand in front of it.
		let ghost = f.ghost;
		for (const n of f.nodes) {
			if (ghost && n.y > ghost.y) {
				paintGhost(ghost);
				ghost = undefined;
			}
			const pose = motion.poses.get(n.id)!;
			const x = Math.round(n.x) + pose.dx, y = Math.round(n.y) + pose.dy;
			const sheet = machineImage(n.sprite.motionUrl);
			if (!sheet) continue;
			const w = sheet.width / 6, h = sheet.height / 3;
			ctx.drawImage(sheet, pose.frame % 6 * w, Math.floor(pose.frame / 6) * h, w, h,
				x - 68, y - 100 - n.sprite.rise, w, h);
			if (n.modules) for (let i = 0; i < n.modules.length; i++) {
				const image = machineImage(moduleArtUrl(n.modules[i].art));
				if (!image) continue;
				const tile = moduleTile(i);
				ctx.drawImage(image, x - 68 + tile.x, y - 100 - n.sprite.rise + tile.y,
					Math.round(image.width * moduleScale), Math.round(image.height * moduleScale));
			}
			if (n.cluster?.kind === 'host') {
				const pods = n.cluster.pods;
				for (let i = 0; i < pods.length; i++) {
					const pod = pods[i];
					const top = pose.pods?.get(pod.id)?.y ?? podSpriteY - podStackHeight(pods, i);
					ctx.globalAlpha = podOpacity(pod.phase, now, !!f.paused || (f.stillTraffic ?? reduced.matches));
					ctx.drawImage(art.get(podUrl(pod))!, x - 68 + podSpriteX, y - 100 + Math.round(top));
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
			if (n.smoking) {
				const [dx, h] = vents[n.sprite.art] ?? [0, 32];
				ctx.drawImage(
					art.get(smoke)!,
					(pose.frame % 6) * 48,
					0,
					48,
					56,
					x + dx - 18,
					y - h - n.sprite.rise - 56,
					48,
					56,
				);
			}
		}
		if (ghost) paintGhost(ghost);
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
