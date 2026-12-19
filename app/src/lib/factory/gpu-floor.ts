import { platformModels, platformPreviews, serviceCell } from './desk-platform';
import { deskStroke } from './desk-stroke';
import { padSteps } from './yard-atlas';
import { AnimationFrames } from '../ui/animation-frames';
import { LinkMotion, seatedJack, type Lead, type LeadJack } from './link-motion';
import { machineSprites } from './machine-sprites';
import { vaultCell, vaultModels, vaultPreviews } from './desk-postgres';
import { settledQueueShutter } from '../pallet/vault';
import { lifeUrl, lifeAlpha } from './life';
import { liftSheet, liftBed, liftHead, liftOffset } from './floor-sprite';
import type { AssignedPod } from './cluster';
import { podInset, podOpacity, podSpriteX, podSpriteY, podStackHeight, podUrl } from './pod-art';
import { cableJacket } from './cable-colors';
import { motionStep, FloorMotion, type Pose } from './floor-motion';
// The Everything floor keeps world geometry in GPU memory. Camera motion changes one transform.
import {
	Application,
	Container,
	Graphics,
	MeshSimple,
	RendererType,
	Sprite,
	TilingSprite,
	Texture,
} from 'pixi.js';
import type { Point } from '$lib/game/polyline';
import type { FloorFrame, FloorNode, FloorRoute } from './floor-renderer';
import { foundationSheet, moduleSheet, mountRise, readModuleSheet } from './floor-exhaust';
import { floorAtlas, materialFace, materialTextures } from './gpu-floor-art';
import { deckRepeatSheet } from './deck-sprites';
import { raisedCable, socketRise } from './floor-cable';
import { updateHandoff } from './floor-handoff';
import { project, rimEdge } from './isometric';
import { footprintRadius, machineRadius } from './topology';
import type { InstancePhase } from './service-art';
import { TrafficPlayback, dotSize, pixelCount, serviceSlotColor, slotOutline, slotOutlineColor, streakColors, type TrafficPainter } from './traffic-playback';
import { pixelLine } from './pixel-line';
import { jackOrigin, jackSprite, jackFacing, type JackFacing } from './ethernet-jack';

const colors: Record<InstancePhase, number> = {
	ready: 0x93ead7,
	starting: 0xedc479,
	draining: 0xd0a1dc,
	failed: 0xee8d77,
	offline: 0x738381,
};
const flashes = { reply: 0x46beff, request: 0x58f9a6, rejected: 0xff5e39, background: 0xbdc9ec, waiting: 0xffd27e, address: 0xf1f3eb };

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

const previewLife = new Map(machineSprites.map((sprite) => [sprite.url, lifeUrl(sprite.model)]));

type Atlas = ReturnType<typeof floorAtlas>;
class Equipment {
	readonly assembly: Container;
	readonly body: Sprite;
	private readonly podSprites: Sprite[] = [];
	private readonly podTextures: Texture[] = [];
	private tierWindow?: Texture;
	private readonly modules: Sprite[] = [];
	private rail?: Sprite;
	private handoff?: Sprite;
	private queueShutters?: Sprite;
	private bed?: Sprite;
	private readonly contact: Sprite;
	private readonly chassis: Sprite;
	readonly plate: Sprite;
	readonly glow: Sprite;
	readonly lights = new Graphics();
	private readonly exhaust: Sprite[] = [];
	private x = 0;
	private y = 0;
	private lamps = '';
	private previous?: FloorNode;
	constructor(
		private atlas: Atlas,
		contacts: Container,
		private pads: Container,
		private props: Container,
	) {
		this.contact = contacts.addChild(new Sprite(atlas.get('contact')));
		this.plate = pads.addChild(new Sprite(atlas.get('plate')));
		this.chassis = pads.addChild(new Sprite(atlas.get('chassis')));
		this.glow = pads.addChild(new Sprite());
		this.assembly = props.addChild(new Container());
		this.body = this.assembly.addChild(new Sprite());
		// Smoke and lamps belong to their machine, so they sort with it and a nearer machine covers them.
		props.addChild(this.lights);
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
			old.fullPad === n.fullPad &&
			old.sprite === n.sprite &&
			old.kind === n.kind &&
			old.cluster === n.cluster &&
			old.modules === n.modules &&
			old.smoking === n.smoking &&
			old.instancePhase === n.instancePhase &&
			this.lamps === lamps
		)
			return;
		// The edge modem projects out over the deck, retaining the original jack.
		const modem = n.sprite.art === 'client' && !n.fullPad;
		this.x = Math.round(n.x) - (modem ? 24 : 0);
		this.y = Math.round(n.y) - (modem ? 14 : 0);
		this.assembly.zIndex = n.y;
		this.lights.zIndex = n.y + 0.25;
		const broker = n.sprite.model === 'rabbitmq';
		if (broker) this.rail ??= this.pads.addChild(new Sprite(this.atlas.get('rail')));
		if (this.rail) {
			this.rail.visible = broker;
			this.rail.position.set(this.x - 80, this.y - 110 - mountRise);
		}
		for (let i = 0; i < Math.max(this.modules.length, n.modules?.length ?? 0); i++) {
			const module = this.modules[i] ??= this.assembly.addChild(new Sprite());
			module.visible = !!n.modules?.[i];
		}
		const pods = n.cluster?.kind === 'host' ? n.cluster.pods : undefined;
		for (let i = 0; i < Math.max(this.podSprites.length, pods?.length ?? 0); i++) {
			const sprite = this.podSprites[i] ?? (this.podSprites[i] = this.assembly.addChild(new Sprite()));
			const pod = pods?.[i];
			sprite.visible = !!pod;
			if (pods && pod) {
				this.podTextures[i] = this.atlas.get(podUrl(pod));
				sprite.position.set(podSpriteX, podSpriteY + podInset - podStackHeight(pods, i));
			}
		}
		this.glow.texture = this.atlas.get('outline' + footprintRadius(n.kind, n.sprite.art));
		this.plate.position.set(this.x - 80, this.y - 110);
		this.contact.position.set(this.x - 96, this.y - 76);
		this.chassis.position.copyFrom(this.contact.position);
		this.glow.position.set(this.x + 0.5, this.y + 0.5);
		const phase = n.instancePhase ?? n.copies?.[0];
		this.glow.visible = !!phase;
		if (phase) this.glow.tint = colors[phase];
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
	}

	animate(pose: Pose, handoff: ReturnType<typeof updateHandoff>, stroke: number, waiting = 0, refused = false) {
		const { node, dx, dy, frame, read } = pose;
		this.contact.visible = this.plate.visible = pose.pad >= 0;
		this.plate.texture = this.atlas.get(pose.pad >= padSteps || pose.pad < 0 ? 'plate' : 'pad' + pose.pad);
		this.chassis.visible = pose.pad >= padSteps - 1;
		if (this.rail) this.rail.visible = node.sprite.model === 'rabbitmq' && pose.life === -1;
		this.assembly.visible = pose.life !== -2;
		const building = pose.life !== -1;
		this.lights.visible = !building;
		const lifting = !building && !pose.tierY && node.sprite.lift && frame >= 6 && frame < 12;
		const bed = lifting ? liftBed(pose) : -1;
		if (bed >= 0) {
			const socket = this.bed ??= this.assembly.addChildAt(new Sprite(), 0);
			socket.texture = this.atlas.animation(liftSheet, bed);
			socket.y = node.sprite.rise;
			socket.visible = true;
		} else if (this.bed) this.bed.visible = false;
		const vault = node.sprite.vault;
		const image = node.sprite.platform ? this.atlas.platform(stroke, !building && !!(node.pressure || node.smoking))
			: vault ? this.atlas.postgres(vault, stroke, !building && !!(node.pressure || node.smoking || refused))
			: pose.life >= 0 ? this.atlas.animation(lifeUrl(node.sprite.model), pose.life)
			: lifting ? this.atlas.animation(liftSheet, liftHead(pose))
			: this.atlas.animation(read ? node.sprite.readUrl : node.sprite.motionUrl, pose.tierY ? 0 : frame);
		// Clip the moving head at its mounting surface without scaling or mutating a shared frame.
		if (image !== Texture.EMPTY && pose.tierClip > 0) {
			const window = this.tierWindow ??= new Texture({ source: image.source, frame: image.frame, dynamic: true });
			if (window.source !== image.source) window.source = image.source;
			window.frame.copyFrom(image.frame);
			window.frame.height -= pose.tierClip;
			window.update();
			this.body.texture = window;
		} else this.body.texture = image;
		this.body.alpha = pose.life >= 0 ? lifeAlpha(pose.life) : 1;
		this.body.y = lifting ? node.sprite.rise + liftOffset(pose) : pose.tierY;
		if (vault) {
			const shutters = this.queueShutters ??= this.assembly.addChild(new Sprite());
			shutters.texture = this.atlas.postgresShutters(settledQueueShutter(building ? 0 : waiting));
			shutters.alpha = this.body.alpha;
			shutters.y = this.body.y;
		}
		if (node.sprite.platform) this.assembly.position.set(this.x + dx - serviceCell.x, this.y + dy - serviceCell.y);
		else if (vault) this.assembly.position.set(this.x + dx - vaultCell.x, this.y + dy - vaultCell.y);
		else this.assembly.position.set(this.x + dx - 68, this.y - mountRise - 100 - node.sprite.rise + dy);
		this.lights.position.set(this.x + dx, this.y + dy - mountRise);
		if (!building && handoff) {
			const stamp = this.handoff ??= this.props.addChild(new Sprite());
			stamp.texture = this.atlas.handoff(handoff.style, handoff.frame);
			stamp.zIndex = node.y + 0.125;
			stamp.position.set(Math.round(handoff.x), Math.round(handoff.y));
			stamp.visible = true;
		} else if (this.handoff) this.handoff.visible = false;
		if (node.modules) for (let i = 0; i < node.modules.length; i++) {
			const module = this.modules[i];
			module.visible = !building;
			const col = node.modules[i].status === 'File closed' ? 0 : frame;
			const life = pose.modules[i];
			module.texture = life >= 0 ? this.atlas.animation(lifeUrl('sqlite'), life)
				: this.atlas.animation(read ? readModuleSheet : moduleSheet, col);
			module.alpha = life >= 0 ? lifeAlpha(life) : 1;
			if (node.sprite.platform) module.position.set(serviceCell.x + 31 - 68 - dx, serviceCell.y - 100 - dy - i * 28);
			else module.position.set(31 - dx, 16 + node.sprite.rise - dy - i * 28);
		}
		const stamps = building ? undefined : pose.exhaust?.stamps;
		for (let i = 0; i < Math.max(this.exhaust.length, stamps?.length ?? 0); i++) {
			const puff = stamps?.[i];
			if (!puff || puff.cell < 0) {
				if (this.exhaust[i]) this.exhaust[i].visible = false;
				continue;
			}
			const sprite = this.exhaust[i] ??= this.props.addChild(new Sprite());
			sprite.texture = this.atlas.get('smoke' + puff.cell);
			sprite.zIndex = node.y + 0.5;
			sprite.position.set(puff.x - 32 + this.x - Math.round(node.x), puff.y - 87 + this.y - Math.round(node.y));
			sprite.visible = true;
		}
	}
	placePods(pods: readonly AssignedPod[], positions: NonNullable<Pose['pods']>, clock: number, still: boolean) {
		for (let i = 0; i < pods.length; i++) {
			const sprite = this.podSprites[i];
			const { life, y, model } = positions.get(pods[i].id)!;
			sprite.texture = life >= 0
				? this.atlas.animation(lifeUrl(model), life)
				: this.podTextures[i];
			sprite.alpha = podOpacity(pods[i].phase, clock, still) * (life >= 0 ? lifeAlpha(life) : 1);
			sprite.y = Math.round(y) + podInset;
		}
	}

	destroy() {
		this.assembly.destroy({ children: true });
		this.tierWindow?.destroy();
		this.handoff?.destroy();
		this.contact.destroy();
		this.chassis.destroy();
		this.plate.destroy();
		this.glow.destroy();
		this.lights.destroy();
		for (const sprite of this.exhaust) sprite?.destroy();
		this.rail?.destroy();
	}
}

class Cable {
	readonly ink: MeshSimple;
	readonly glass = new Graphics();
	private previous?: FloorRoute;
	constructor(private atlas: Atlas, route: FloorRoute) {
		this.ink = new MeshSimple({ texture: atlas.wire(cableJacket(route)) });
		this.ink.autoUpdate = false;
	}
	private count = -1;
	private indices = new Uint32Array();
	update({ route: r, count, parts }: Lead) {
		const old = this.previous;
		this.previous = r;
		if (!old || old.jacket !== r.jacket || old.down !== r.down || old.mismatch !== r.mismatch)
			this.ink.texture = this.atlas.wire(cableJacket(r));
		this.glass.visible = count === parts.length && !r.down && !r.mismatch;
		if (old && samePath(old.pts, r.pts)) {
			this.show(count);
			return;
		}
		this.glass.clear();
		this.glass.alpha = 0.14;
		stroke(this.glass, raisedCable(r.pts).pts, 0xb9fff4, 2);
		// One unscaled quad per modeled sleeve or elbow. Reuse it for
		// every frame until a socket moves or the route changes.
		const vertices: number[] = [], uv: number[] = [], indices: number[] = [];
		const { width, height } = this.ink.texture;
		for (const { sx, sy, w, h, x, y } of parts) {
			const i = vertices.length / 2;
			const u = sx / width, v = sy / height;
			const right = (sx + w) / width, bottom = (sy + h) / height;
			vertices.push(x, y, x + w, y, x + w, y + h, x, y + h);
			uv.push(u, v, right, v, right, bottom, u, bottom);
			indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
		}
		this.ink.visible = indices.length > 0;
		if (!this.ink.visible) return;
		this.ink.geometry.positions = new Float32Array(vertices);
		this.ink.geometry.uvs = new Float32Array(uv);
		this.indices = new Uint32Array(indices);
		this.count = -1;
		this.show(count);
	}
	private show(count: number) {
		if (count === this.count) return;
		this.count = count;
		this.ink.visible = count > 0;
		if (count) this.ink.geometry.indices = this.indices.subarray(0, count * 6);
	}
	destroy() {
		this.glass.destroy();
		this.ink.geometry.destroy();
		this.ink.destroy();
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
		resolution: 1,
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
		material = materialTextures(images.get(foundationSheet)!, images.get(deckRepeatSheet)!);
	const world = app.stage.addChild(new Container());
	world.eventMode = 'none';
	const tethers = world.addChild(new Container()),
		ground = world.addChild(new Container()),
		deckMask = world.addChild(new Graphics()),
		contacts = world.addChild(new Container()),
		ghostContact = contacts.addChild(new Sprite(atlas.get('contact'))),
		leads = world.addChild(new Container()),
		streaks = world.addChild(new Graphics()),
		cableOverlay = world.addChild(new Graphics()),
		rearJacks = world.addChild(new Container()),
		pads = world.addChild(new Container()),
		ghostPad = pads.addChild(new Sprite(atlas.get('plate'))),
		ghostChassis = pads.addChild(new Sprite(atlas.get('chassis'))),
		overlay = world.addChild(new Graphics()),
		jackLayer = world.addChild(new Container()),
		props = world.addChild(new Container()),
		indicators = world.addChild(new Container()),
		counts = indicators.addChild(new Graphics()),
		// The machine being placed sorts with the others, so nearer machines stand in front of it.
		ghost = props.addChild(new Sprite());
	// Only the ground contact is clipped. The edge modem and its tray
	// can overhang the deck without leaving a dark patch in the sky.
	contacts.mask = deckMask;
	props.sortableChildren = true;
	ghost.alpha = 0.7;
	const equipment = new Map<string, Equipment>(),
		cables = new Map<string, Cable>();
	const debris: Sprite[] = [],
		packets: Sprite[] = [],
		jacks: Sprite[] = [],
		tails: TilingSprite[] = [];
	let previous: FloorFrame | undefined,
		terrainKey = '',
		fiberKey = '';
	const playback = new TrafficPlayback();
	let shownPlayhead = NaN, drawnPlayhead = NaN;
	const streakSink = { fillRect(x: number, y: number, w: number, h: number) { streaks.rect(x, y, w, h); } };
	const countSink = { fillRect(x: number, y: number, w: number, h: number) { counts.rect(x, y, w, h); } };
	const painter: TrafficPainter = {
		mounted: true,
		flash(points, count, style) {
			for (let width = 5; width >= 1; width -= 2) {
				for (let i = 1; i < count; i++)
					pixelLine(streakSink, points[i - 1].x, points[i - 1].y, points[i].x, points[i].y, width);
				streaks.fill({ color: width === 1 ? 0xffffdc : flashes[style], alpha: width === 5 ? 0.3 : 1 });
			}
		},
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
		raf = 0,
		stopped = false;
	const frames = new AnimationFrames();
	const motion = new FloorMotion();
	const links = new LinkMotion();
	const oldPads: Sprite[] = [];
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
		deckMask.clear();
		for (const d of f.platforms ?? []) {
			const a = project(d),
				b = project({ x: d.x + d.width, y: d.y }),
				c = project({ x: d.x + d.width, y: d.y + d.height }),
				w = project({ x: d.x, y: d.y + d.height });
			for (const [i, start, end] of [
				[0, w, c],
				[1, c, b],
			] as const) {
				const bottom = (p: Point) => ({ x: p.x, y: p.y + material.borders[i].height });
				const span = (end.x - start.x) / material.borders[i].width;
				ground.addChild(
					materialFace(
						material.borders[i],
						[start, end, bottom(end), bottom(start)],
						[0, 0, span, 0, span, 1, 0, 1],
					),
				);
			}
			const pts = [a, b, c, w];
			deckMask.poly(pts).fill(0xffffff);
			ground.addChild(
				materialFace(
					material.top,
					pts,
					pts.flatMap((p) => [(p.x - a.x) / material.top.width, (p.y - a.y) / material.top.height]),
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
				item = new Equipment(atlas, contacts, pads, props);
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
	function syncCables() {
		for (const lead of links.leads.values()) {
			const r = lead.route;
			let cable = cables.get(r.id);
			if (!cable) {
				cable = new Cable(atlas, r);
				cables.set(r.id, cable);
				leads.addChild(cable.ink, cable.glass);
			}
			cable.update(lead);
		}
		for (const [id, c] of cables)
			if (!links.leads.has(id)) {
				c.destroy();
				cables.delete(id);
			}
	}
	let jackCount = 0;
	function paintJack(point: Point, selected: boolean, facing: JackFacing, layer: Container, depth = 0) {
		const jack = jacks[jackCount] ??= new Sprite();
		if (jack.parent !== layer) layer.addChild(jack);
		jackCount++;
		jack.texture = atlas.get(jackSprite(facing, selected));
		jack.position.set(Math.round(point.x) - jackOrigin.x, Math.round(point.y) - jackOrigin.y);
		jack.zIndex = depth;
		jack.visible = true;
	}
	function syncJacks(f: FloorFrame) {
		jackCount = 0;
		function drawJacks(jacks: readonly LeadJack[], layer: Container, depth = 0) {
			for (const jack of jacks) {
				if (!seatedJack(jack)) continue;
				const { route } = jack.lead;
				const focused = jack.owner === f.cableOwner && !!f.focusedCables?.has(route.id);
				paintJack(jack.point, route === f.highlightCable || focused, jack.facing, layer, depth);
			}
		}
		drawJacks(links.rearJacks, rearJacks);
		for (const [owner, jacks] of links.frontJacks) {
			const machine = equipment.get(owner);
			if (machine) drawJacks(jacks, props, machine.assembly.zIndex + 0.0625);
			else drawJacks(jacks, jackLayer);
		}
		if (f.rim) {
			const { side, socket } = f.rim;
			paintJack({ x: socket.x, y: socket.y - socketRise }, true, jackFacing[side], jackLayer);
		}
		for (let i = jackCount; i < jacks.length && jacks[i].visible; i++) jacks[i].visible = false;
	}
	function syncOverlay(f: FloorFrame) {
		overlay.clear();
		cableOverlay.clear();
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
		if (f.suggestion) outline(f.suggestion, f.suggestion.radius ?? machineRadius, 0xefbd82);
		if (f.guidePath) stroke(cableOverlay, raisedCable(f.guidePath).mounts, 0xffcc83, 3, 8);
		if (f.highlightCable) stroke(cableOverlay, raisedCable(f.highlightCable.pts).pts, 0xffdc8c, 3);
		if (f.draft) stroke(cableOverlay, raisedCable(f.draft).mounts, f.destination ? 0xb8dc9e : 0xffdc8c, 4, 8);
		ghost.visible = ghostPad.visible = ghostContact.visible = ghostChassis.visible = !!f.ghost;
		if (f.ghost) {
			const x = Math.round(f.ghost.x) - (f.ghost.radius >= machineRadius ? 0 : 24);
			const y = Math.round(f.ghost.y) - (f.ghost.radius >= machineRadius ? 0 : 14);
			ghostPad.position.set(x - 80, y - 110);
			ghostContact.position.set(x - 96, y - 76);
			ghostChassis.position.copyFrom(ghostContact.position);
			const vault = vaultPreviews.get(f.ghost.url);
			if (platformPreviews.has(f.ghost.url)) {
				ghost.texture = atlas.platform();
				ghost.position.set(x - serviceCell.x, y - serviceCell.y);
			} else if (vault) {
				ghost.texture = atlas.postgres(vault);
				ghost.position.set(x - vaultCell.x, y - vaultCell.y);
			} else {
				const film = previewLife.get(f.ghost.url);
				if (film) atlas.prepare(film);
				ghost.texture = atlas.get(f.ghost.url);
				ghost.position.set(x - 68, y - 100 - mountRise);
			}
			ghost.zIndex = f.ghost.y;
			outline(f.ghost, f.ghost.radius, 0xefbd82);
		}
		if (f.rim) {
			const { center, radius, side } = f.rim;
			const edge = rimEdge(radius, side).map((p) => ({ x: p.x + center.x, y: p.y + center.y - socketRise }));
			stroke(overlay, edge, 0x38433c, 4);
			stroke(overlay, edge, 0xffcc83, 2);
		}
	}
	const chips = indicators.addChild(new Graphics());
	const paintChip = (x: number, y: number, size: number, color: number) => {
		chips.rect(x, y, size, size).fill(color);
	};
	let markerDiameter = 12, streakWidth = 3;
	function placePacket(x: number, y: number, style: string) {
		const sprite = packets[index] ?? (packets[index] = indicators.addChild(new Sprite()));
		sprite.texture = atlas.get(style);
		sprite.visible = true;
		sprite.position.set(Math.round(x) - 12, Math.round(y) - 12);
		index++;
	}
	function draw(timestamp: number) {
		raf = requestAnimationFrame(draw);
		const now = frames.sample(timestamp);
		if (now === undefined) return;
		const dt = Math.min(100, frames.elapsedMs);
		if (previous && !previous.paused && !(previous.stillTraffic ?? reduced.matches))
			elapsedMs += motionStep(dt, previous.speed);
		const f = frame(),
			v = f.frame,
			scale = f.scale ?? 1;
		const still = f.stillTraffic ?? reduced.matches;
		// A host without its own clock shows its model's latest moment.
		const playhead = f.clock?.playhead ?? f.traffic?.now ?? 0;
		const emphasis = reduced.matches ? 1 : 0.72 + 0.28 * Math.cos(now * Math.PI / 650);
		cableOverlay.alpha = f.guidePath ? emphasis : 1;
		overlay.alpha = f.suggestion ? emphasis : 1;
		if (!f.guidePath && !f.suggestion && previous === f && playhead === shownPlayhead && !links.moving && !motion.needsFrame(still, f.paused, f.animatePausedWarnings)) return;
		shownPlayhead = playhead;
		// Render at native resolution above 1:1. At overview zoom rasterize
		// the complete scene directly to the device grid in one pass.
		const raster = Math.min(1, scale * (window.devicePixelRatio || 1));
		const width = Math.max(1, Math.round(v.width * raster)),
			height = Math.max(1, Math.round(v.height * raster));
		if (app.screen.width !== width || app.screen.height !== height)
			app.renderer.resize(width, height);
		world.scale.set(raster);
		world.position.set(-v.left * raster, -v.top * raster);
		if (previous?.platforms !== f.platforms || previous?.bays !== f.bays) syncTerrain(f);
		if (previous?.fibers !== f.fibers) syncFibers(f);
		for (const t of tails) t.height = Math.max(1, v.top + v.height - t.y);
		if (previous?.nodes !== f.nodes) syncMachines(f);
		const rewired = links.update(f.routes, now, elapsedMs, still, f.paused);
		if (rewired) syncCables();
		if (
			rewired || !previous ||
			previous.routes !== f.routes ||
			previous.nodes !== f.nodes ||
			previous.focusedCables !== f.focusedCables ||
			previous.highlightCable !== f.highlightCable ||
			previous.rim !== f.rim
		)
			syncJacks(f);
		if (
			!previous ||
			previous.nodes !== f.nodes ||
			previous.routes !== f.routes ||
			previous.marked !== f.marked ||
			previous.guidePath !== f.guidePath || previous.suggestion !== f.suggestion ||
			previous.highlightCable !== f.highlightCable ||
			previous.draft !== f.draft ||
			previous.ghost !== f.ghost ||
			previous.rim !== f.rim ||
			previous.destination !== f.destination
		)
			syncOverlay(f);
		motion.update(f.nodes, now, elapsedMs, still, f.paused && f.animatePausedWarnings ? now : elapsedMs, f.paused);
		// The live Equipment has already been removed. Its final pixels remain
		// depth-sorted with the surviving machines until the collapse finishes.
		let oldCount = 0;
		for (let i = 0; i < motion.removed.length; i++) {
			const { x, y, z, model, life, pad } = motion.removed[i];
			if (pad !== undefined) {
				const base = oldPads[oldCount++] ??= pads.addChild(new Sprite());
				base.texture = atlas.get(pad >= padSteps ? 'plate' : 'pad' + pad);
				base.position.set(x - 12, z - 110);
				base.visible = true;
			}
			const sprite = debris[i] ??= props.addChild(new Sprite());
			const vault = vaultModels.get(model);
			const platform = platformModels.has(model);
			sprite.texture = platform ? atlas.platform() : vault ? atlas.postgres(vault) : atlas.animation(lifeUrl(model), life);
			sprite.alpha = lifeAlpha(life);
			if (platform) sprite.position.set(x + 68 - serviceCell.x, Math.round(z) - serviceCell.y);
			else if (vault) sprite.position.set(x + 68 - vaultCell.x, Math.round(z) - vaultCell.y);
			else sprite.position.set(x, y);
			sprite.zIndex = z + 0.01;
			sprite.visible = true;
		}
		for (let i = oldCount; i < oldPads.length && oldPads[i].visible; i++) oldPads[i].visible = false;
		for (let i = motion.removed.length; i < debris.length && debris[i].visible; i++) debris[i].visible = false;
		chips.clear();
		motion.paint(now, paintChip);
		index = 0;
		markerDiameter = dotSize(scale);
		streakWidth = Math.max(2, Math.round(3 / Math.min(1, scale)));
		streaks.clear();
		counts.clear();
		playback.paint({ routes: links.connected, nodes: f.nodes, traffic: f.traffic, playhead, realNow: now,
			previous: Number.isNaN(drawnPlayhead) || playhead < drawnPlayhead ? f.clock?.previous ?? playhead : drawnPlayhead, scale, still, slots: f.slots }, painter);
		drawnPlayhead = playhead;
		for (const [id, pose] of motion.poses) {
			const item = equipment.get(id)!;
			const n = pose.node;
			if (n.cluster?.kind === 'host' && pose.pods) item.placePods(n.cluster.pods, pose.pods, now, !!f.paused || still);
			const load = playback.occupancy(id), service = load?.service;
			if (service && (pose.frame % 6 === 0 || pose.read === undefined)) pose.read = service.kind === 'read';
			if (pose.frame < 6) pose.read = undefined;
			const stroke = n.sprite.platform || n.sprite.vault ? deskStroke(pose, playback, playhead, still, !!f.traffic) : 0;
			item.animate(pose, updateHandoff(pose, playback, elapsedMs, still, !f.traffic && !!n.active),
				stroke, load?.waiting, !!load?.rejected);
		}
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
		for (const cable of cables.values()) cable.destroy();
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
