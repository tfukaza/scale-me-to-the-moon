import type { AssignedPod } from './cluster';
import { podOpacity, podSpriteX, podSpriteY, podStackHeight, podUrl } from './pod-art';
import { cableJacket } from './cable-colors';
import { FloorMotion } from './floor-motion';
// The Everything floor keeps world geometry in GPU memory. Camera motion changes one transform.
import {
	Application,
	Container,
	Graphics,
	MeshSimple,
	RendererType,
	Sprite,
	TilingSprite,
} from 'pixi.js';
import type { Point } from '$lib/game/polyline';
import type { FloorFrame, FloorNode, FloorRoute } from './floor-renderer';
import { moduleArtUrl, moduleScale, moduleTile, vents } from './floor-renderer';
import { floorAtlas, materialFace, materialTextures } from './gpu-floor-art';
import { floorAspectRatio, project, rimEdge } from './isometric';
import { footprintRadius, machineRadius } from './topology';
import type { InstancePhase } from './service-art';
import { TrafficPlayback, dotSize, pixelCount, serviceSlotColor, slotOutline, slotOutlineColor, streakColors, type TrafficPainter } from './traffic-playback';
import { pixelLine } from './pixel-line';
import { ethernetArt, ethernetOrigins, cableJackFacing, jackFacing, type JackFacing } from './ethernet-jack';

const colors: Record<InstancePhase, number> = {
	ready: 0x93ead7,
	starting: 0xedc479,
	draining: 0xd0a1dc,
	failed: 0xee8d77,
	offline: 0x738381,
};

function stroke(g: Graphics, pts: readonly Point[], color: number, width: number, dash = 0) {
	const sink = {
		fillRect(x: number, y: number, w: number, h: number) {
			g.rect(x, y, w, h);
		},
	};
	for (let i = 1; i < pts.length; i++) {
		const a = pts[i - 1],
			b = pts[i];
		pixelLine(sink, a.x, a.y, b.x, b.y, width, dash);
	}
	if (pts.length > 1) g.fill(color);
}

function samePath(a: readonly Point[], b: readonly Point[]) {
	return a === b || (a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y));
}

type Atlas = ReturnType<typeof floorAtlas>;
class Equipment {
	readonly assembly: Container;
	readonly body: Sprite;
	private podSprites: Sprite[] = [];
	private moduleSprites: Sprite[] = [];
	readonly plate: Sprite;
	readonly glow: Sprite;
	readonly lights = new Graphics();
	readonly smoke: Sprite;
	private lamps = '';
	private previous?: FloorNode;
	constructor(
		private atlas: Atlas,
		pads: Container,
		props: Container,
	) {
		this.plate = pads.addChild(new Sprite());
		this.glow = pads.addChild(new Sprite());
		this.assembly = props.addChild(new Container());
		this.body = this.assembly.addChild(new Sprite());
		// Smoke and lamps belong to their machine, so they sort with it and a nearer machine covers them.
		this.smoke = props.addChild(new Sprite(atlas.get('smoke0')));
		props.addChild(this.lights);
		this.plate.anchor.set(0.5);
		this.glow.anchor.set(0.5);
	}
	update(n: FloorNode) {
		const old = this.previous;
		this.previous = n;
		const lamps = n.copies?.join(',') ?? '';
		if (
			old &&
			old.x === n.x &&
			old.y === n.y &&
			old.sprite === n.sprite &&
			old.kind === n.kind &&
			old.cluster === n.cluster &&
			old.modules === n.modules &&
			old.smoking === n.smoking &&
			old.instancePhase === n.instancePhase &&
			this.lamps === lamps
		)
			return;
		const r = footprintRadius(n.kind, n.sprite.art);
		this.body.texture = this.atlas.get(n.sprite.url);
		this.assembly.position.set(n.x - 68, n.y - 100 - n.sprite.rise);
		this.assembly.zIndex = n.y;
		this.smoke.zIndex = this.lights.zIndex = n.y + 0.25;
		for (let i = 0; i < Math.max(this.moduleSprites.length, n.modules?.length ?? 0); i++) {
			const sprite = this.moduleSprites[i] ?? (this.moduleSprites[i] = this.assembly.addChild(new Sprite()));
			const module = n.modules?.[i];
			sprite.visible = !!module;
			if (module) {
				sprite.texture = this.atlas.get(moduleArtUrl(module.art));
				const tile = moduleTile(i);
				sprite.position.set(tile.x, tile.y);
				sprite.setSize(Math.round(sprite.texture.width * moduleScale), Math.round(sprite.texture.height * moduleScale));
			}
		}
		const pods = n.cluster?.kind === 'host' ? n.cluster.pods : undefined;
		for (let i = 0; i < Math.max(this.podSprites.length, pods?.length ?? 0); i++) {
			const sprite = this.podSprites[i] ?? (this.podSprites[i] = this.assembly.addChild(new Sprite()));
			const pod = pods?.[i];
			sprite.visible = !!pod;
			if (pods && pod) {
				sprite.texture = this.atlas.get(podUrl(pod));
				sprite.position.set(podSpriteX, podSpriteY - podStackHeight(pods, i));
			}
		}
		this.plate.texture = this.atlas.get('plate' + r);
		this.glow.texture = this.atlas.get('outline' + r);
		this.plate.position.set(n.x + 0.5, n.y + 0.5);
		this.glow.position.copyFrom(this.plate.position);
		const phase = n.instancePhase ?? n.copies?.[0];
		this.glow.visible = !!phase;
		if (phase) this.glow.tint = colors[phase];
		this.lights.position.set(n.x, n.y);
		if (this.lamps !== lamps) {
			this.lamps = lamps;
			this.lights.clear();
			const copies = n.copies ?? [];
			for (let i = 0; i < copies.length; i++) {
				const top = -16 + i * 8;
				this.lights.rect(23, top, 7, 8).fill(0x233638);
				this.lights.rect(24, top + 1, 5, 5).fill(colors[copies[i]]);
			}
		}
		this.smoke.visible = !!n.smoking;
	}
	placePods(pods: readonly AssignedPod[], positions: ReadonlyMap<number, { y: number }>, clock: number, still: boolean) {
		for (let i = 0; i < pods.length; i++) {
			this.podSprites[i].alpha = podOpacity(pods[i].phase, clock, still);
			this.podSprites[i].y = Math.round(positions.get(pods[i].id)!.y);
		}
	}

	destroy() {
		this.assembly.destroy({ children: true });
		this.plate.destroy();
		this.glow.destroy();
		this.lights.destroy();
		this.smoke.destroy();
	}
}

class Cable {
	readonly ink = new Graphics();
	private previous?: FloorRoute;
	constructor() {
		this.ink.context.batchMode = 'batch';
	}
	update(r: FloorRoute) {
		const old = this.previous;
		this.previous = r;
		if (old && old.jacket === r.jacket && old.down === r.down && old.mismatch === r.mismatch && samePath(old.pts, r.pts))
			return;
		const pts = r.pts;
		this.ink.clear();
		stroke(this.ink, pts, 0x192629, 5);
		stroke(this.ink, pts, Number.parseInt(cableJacket(r).slice(1), 16), 3);
	}
}

export async function drawGpuFloor(
	layer: HTMLElement,
	frame: () => FloorFrame,
	signal: AbortSignal,
	images: Map<string, HTMLImageElement>,
	fallback: () => void,
) {
	const app = new Application();
	await app.init({
		autoStart: false,
		preference: 'webgl',
		antialias: false,
		backgroundAlpha: 0,
		width: 1,
		height: 1,
		resolution: Math.min(window.devicePixelRatio || 1, 2),
	});
	if (signal.aborted) {
		app.destroy(true, { children: true });
		return;
	}
	if (app.renderer.type !== RendererType.WEBGL) {
		app.destroy(true, { children: true });
		fallback();
		return;
	}
	const atlas = floorAtlas(images),
		material = materialTextures();
	const world = app.stage.addChild(new Container());
	world.eventMode = 'none';
	const tethers = world.addChild(new Container()),
		ground = world.addChild(new Container()),
		pads = world.addChild(new Container()),
		leads = world.addChild(new Container()),
		traffic = world.addChild(new Container()),
		streaks = traffic.addChild(new Graphics()),
		counts = world.addChild(new Graphics()),
		overlay = world.addChild(new Graphics()),
		jackLayer = world.addChild(new Container()),
		props = world.addChild(new Container()),
		indicators = world.addChild(new Container()),
		// The machine being placed sorts with the others, so nearer machines stand in front of it.
		ghost = props.addChild(new Sprite());
	props.sortableChildren = true;
	ghost.alpha = 0.7;
	const equipment = new Map<string, Equipment>(),
		cables = new Map<string, Cable>();
	const packets: Sprite[] = [],
		jacks: Sprite[] = [],
		tails: TilingSprite[] = [];
	let previous: FloorFrame | undefined,
		terrainKey = '',
		fiberKey = '';
	const playback = new TrafficPlayback();
	let shownPlayhead = NaN, drawnPlayhead = NaN, streakWidth = 3;
	const streakSink = { fillRect(x: number, y: number, w: number, h: number) { streaks.rect(x, y, w, h); } };
	const countSink = { fillRect(x: number, y: number, w: number, h: number) { counts.rect(x, y, w, h); } };
	const painter: TrafficPainter = {
		streak(points, count, style) {
			for (let i = 1; i < count; i++)
				pixelLine(streakSink, points[i - 1].x, points[i - 1].y, points[i].x, points[i].y, streakWidth);
			streaks.fill({ color: style.lost ? streakColors.lost : style.kind === 'background' ? streakColors.background
				: style.reply ? streakColors.reply : streakColors.request, alpha: style.alpha });
		},
		dot(x, y, style) { placePacket(x, y, style); },
		more(x, y, count) {
			pixelCount(countSink, count, Math.round(x - 2), Math.round(y - 3), Math.max(1, Math.round(markerDiameter / 8)));
			counts.fill(0xedffcd);
		},
		slot(x, y, state) {
			if (state === 'serving' || state === 'waiting') return placePacket(x, y, state === 'serving' ? 'request' : 'waiting');
			slotOutline(countSink, x, y, markerDiameter);
			counts.fill(state === 'service' ? serviceSlotColor : slotOutlineColor);
		},
	};
	let index = 0,
		elapsedMs = 0,
		last = 0,
		raf = 0,
		stopped = false;
	const motion = new FloorMotion();
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	function clearTerrain() {
		for (const child of ground.removeChildren()) {
			if (child instanceof MeshSimple) child.geometry.destroy();
			child.destroy();
		}
	}
	function syncTerrain(f: FloorFrame) {
		const key = JSON.stringify([f.platforms, f.bays]);
		if (key === terrainKey) return;
		terrainKey = key;
		clearTerrain();
		for (const d of f.platforms ?? []) {
			const a = project(d),
				b = project({ x: d.x + d.width, y: d.y }),
				c = project({ x: d.x + d.width, y: d.y + d.height }),
				w = project({ x: d.x, y: d.y + d.height });
			for (const [i, start, end] of [
				[0, w, c],
				[1, c, b],
			] as const) {
				const bottom = (p: Point) => ({ x: p.x, y: p.y + 24 });
				const span = (end.x - start.x) / 45;
				ground.addChild(
					materialFace(
						material.borders[i],
						[start, end, bottom(end), bottom(start)],
						[0, 0, span, 0, span, 1, 0, 1],
					),
				);
			}
			const pts = [a, b, c, w];
			ground.addChild(
				materialFace(
					material.top,
					pts,
					pts.flatMap((p) => [(p.x - a.x) / 240, (p.y - a.y) / 140]),
				),
			);
		}
		const outlines = ground.addChild(new Graphics());
		for (const bay of f.bays ?? []) {
			const { x, y, width, height } = bay;
			const p = [
				{ x, y },
				{ x: x + width, y },
				{ x: x + width, y: y + height },
				{ x, y: y + height },
				{ x, y },
			].map(project);
			stroke(outlines, p, 0x738780, 2);
		}
	}
	function syncFibers(f: FloorFrame) {
		const key = JSON.stringify(f.fibers);
		if (key === fiberKey) return;
		fiberKey = key;
		for (const child of tethers.removeChildren()) child.destroy();
		tails.length = 0;
		for (const p of f.fibers ?? []) {
			const head = tethers.addChild(new Sprite(atlas.get('/fiber-elbow.png')));
			head.position.set(p.x - 160, p.y - 84);
			const tail = tethers.addChild(
				new TilingSprite({ texture: atlas.get('/fiber-drop.png'), width: 28, height: 128 }),
			);
			tail.position.set(head.x + 12, head.y + head.height);
			tails.push(tail);
		}
	}
	function syncMachines(f: FloorFrame) {
		const ids = new Set<string>();
		for (const n of f.nodes) {
			let item = equipment.get(n.id);
			if (!item) {
				item = new Equipment(atlas, pads, props);
				equipment.set(n.id, item);
			}
			item.update(n);
			ids.add(n.id);
		}
		for (const [id, item] of equipment)
			if (!ids.has(id)) {
				item.destroy();
				equipment.delete(id);
			}
	}
	function syncCables(f: FloorFrame) {
		const ids = new Set<string>();
		for (const r of f.routes) {
			let cable = cables.get(r.id);
			if (!cable) {
				cable = new Cable();
				cables.set(r.id, cable);
				leads.addChild(cable.ink);
			}
			cable.update(r);
			ids.add(r.id);
		}
		for (const [id, c] of cables)
			if (!ids.has(id)) {
				c.ink.destroy();
				cables.delete(id);
			}
	}
	let jackCount = 0;
	function paintJack(point: Point, selected: boolean, { mirrored, rear }: JackFacing) {
		const origin = ethernetOrigins[Number(rear)];
		const anchorX = origin.x + Number(mirrored);
		const jack = jacks[jackCount] ?? (jacks[jackCount] = jackLayer.addChild(new Sprite()));
		jackCount++;
		jack.texture = atlas.get(ethernetArt[Number(rear) * 2 + Number(selected)]);
		jack.anchor.set(anchorX / jack.texture.width, origin.y / jack.texture.height);
		jack.position.set(Math.round(point.x), Math.round(point.y));
		jack.scale.x = mirrored ? -1 : 1;
		jack.visible = true;
	}
	function syncJacks(f: FloorFrame) {
		jackCount = 0;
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
		for (let i = jackCount; i < jacks.length && jacks[i].visible; i++) jacks[i].visible = false;
	}
	function syncOverlay(f: FloorFrame) {
		overlay.clear();
		function outline(center: Point, r: number, color: number) {
			for (const side of ['left', 'right', 'top', 'bottom'] as const)
				stroke(
					overlay,
					rimEdge(r, side).map((p) => ({ x: p.x + center.x, y: p.y + center.y })),
					color,
					2,
				);
		}
		for (const id of f.marked ?? []) {
			if (!id) continue;
			const n = f.nodes.find((n) => n.id === id);
			if (n)
				outline(
					n,
					footprintRadius(n.kind, n.sprite.art),
					id === f.destination ? 0xb6db9d : 0xefbd82,
				);
		}
		if (f.suggestion) outline(f.suggestion, machineRadius, 0xefbd82);
		if (f.extension) stroke(overlay, f.extension, 0xb3c49d, 2, 7);
		if (f.highlightCable) stroke(overlay, f.highlightCable.pts, 0xffdc8c, 3);
		if (f.draft) stroke(overlay, f.draft, f.destination ? 0xb8dc9e : 0xffdc8c, 4, 8);
		ghost.visible = !!f.ghost;
		if (f.ghost) {
			ghost.texture = atlas.get(f.ghost.url);
			ghost.position.set(f.ghost.x - 68, f.ghost.y - 100);
			ghost.zIndex = f.ghost.y;
			outline(f.ghost, f.ghost.radius, 0xefbd82);
		}
		if (f.rim) {
			const { center, radius, side } = f.rim;
			stroke(
				overlay,
				rimEdge(radius, side).map((p) => ({ x: p.x + center.x, y: p.y + center.y })),
				0xffcc83,
				3,
			);
		}
	}
	const chips = indicators.addChild(new Graphics());
	const paintChip = (x: number, y: number, size: number, color: number) => {
		chips.rect(x, y, size, size).fill(color);
	};
	let markerDiameter = 12;
	function placePacket(x: number, y: number, style: string) {
		const sprite = packets[index] ?? (packets[index] = traffic.addChild(new Sprite()));
		sprite.texture = atlas.get(style);
		sprite.visible = true;
		const height = Math.round(markerDiameter * floorAspectRatio);
		sprite.position.set(Math.round(x - markerDiameter / 2), Math.round(y - height / 2));
		sprite.setSize(markerDiameter, height);
		index++;
	}
	function draw(now: number) {
		const f = frame(),
			v = f.frame,
			scale = f.scale ?? 1;
		const dt = last ? Math.min(100, now - last) : 0;
		last = now;
		raf = requestAnimationFrame(draw);
		const still = f.stillTraffic ?? reduced.matches;
		// A host without its own clock shows its model's latest moment.
		const playhead = f.clock?.playhead ?? f.traffic?.now ?? 0;
		if (previous === f && playhead === shownPlayhead && !motion.needsFrame(still, f.paused, f.animatePausedWarnings)) return;
		shownPlayhead = playhead;
		const width = Math.max(1, Math.round(v.width * scale)),
			height = Math.max(1, Math.round(v.height * scale));
		if (app.screen.width !== width || app.screen.height !== height)
			app.renderer.resize(width, height);
		world.scale.set(scale);
		world.position.set(-v.left * scale, -v.top * scale);
		if (previous?.platforms !== f.platforms || previous?.bays !== f.bays) syncTerrain(f);
		if (previous?.fibers !== f.fibers) syncFibers(f);
		for (const t of tails) t.height = Math.max(1, v.top + v.height - t.y);
		if (previous?.nodes !== f.nodes) syncMachines(f);
		if (previous?.routes !== f.routes) syncCables(f);
		if (
			!previous ||
			previous.routes !== f.routes ||
			previous.highlightCable !== f.highlightCable ||
			previous.rim !== f.rim
		)
			syncJacks(f);
		if (
			!previous ||
			previous.nodes !== f.nodes ||
			previous.routes !== f.routes ||
			previous.marked !== f.marked ||
			previous.extension !== f.extension ||
			previous.highlightCable !== f.highlightCable ||
			previous.draft !== f.draft ||
			previous.ghost !== f.ghost ||
			previous.rim !== f.rim ||
			previous.destination !== f.destination
		)
			syncOverlay(f);
		if (!f.paused && !(f.stillTraffic ?? reduced.matches)) elapsedMs += dt * f.speed;
		motion.update(f.nodes, now, elapsedMs, still, f.paused && f.animatePausedWarnings ? now : elapsedMs);
		for (const [id, pose] of motion.poses) {
			const item = equipment.get(id)!;
			const n = pose.node;
			if (n.cluster?.kind === 'host' && pose.pods) item.placePods(n.cluster.pods, pose.pods, now, !!f.paused || (f.stillTraffic ?? reduced.matches));
			item.body.texture = atlas.animation(n.sprite.motionUrl, pose.frame);
			item.assembly.position.set(n.x + pose.dx - 68, n.y - 100 - n.sprite.rise + pose.dy);
			item.lights.position.set(n.x + pose.dx, n.y + pose.dy);
			if (n.smoking) {
				const vent = vents[n.sprite.art];
				item.smoke.position.set(item.lights.x + (vent?.[0] ?? 0) - 18,
					item.lights.y - (vent?.[1] ?? 32) - n.sprite.rise - 56);
				item.smoke.texture = atlas.get('smoke' + pose.frame % 6);
			}
		}
		chips.clear();
		motion.paint(now, paintChip);
		index = 0;
		markerDiameter = dotSize(scale);
		streakWidth = Math.max(2, Math.round(3 / Math.min(1, scale)));
		streaks.clear();
		counts.clear();
		playback.paint({ routes: f.routes, nodes: f.nodes, traffic: f.traffic, playhead,
			previous: f.clock?.previous ?? (Number.isNaN(drawnPlayhead) ? playhead : drawnPlayhead), scale, still, slots: f.slots }, painter);
		drawnPlayhead = playhead;
		for (let i = index; i < packets.length && packets[i].visible; i++) packets[i].visible = false;
		previous = f;
		app.render();
	}
	function stop() {
		if (stopped) return;
		stopped = true;
		cancelAnimationFrame(raf);
		app.canvas.removeEventListener('webglcontextlost', lost);
		signal.removeEventListener('abort', stop);
		clearTerrain();
		app.destroy(true, { children: true, context: true });
		atlas.destroy();
		material.top.destroy(true);
		for (const t of material.borders) t.destroy(true);
	}
	function lost(e: Event) {
		e.preventDefault();
		// Let Pixi finish handling its context-loss event before disposing the application.
		queueMicrotask(() => {
			stop();
			if (!signal.aborted) fallback();
		});
	}
	signal.addEventListener('abort', stop, { once: true });
	app.canvas.addEventListener('webglcontextlost', lost, { once: true });
	layer.replaceChildren(app.canvas);
	layer.dataset.renderer = 'pixi-webgl';
	try {
		draw(performance.now());
	} catch (error) {
		stop();
		throw error;
	}
}
