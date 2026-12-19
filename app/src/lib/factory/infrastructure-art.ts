import { podPlatform } from './pod-platform';
import { elapsedFrames } from '../ui/animation-frames';
import { liftFrames, workFrames, machineColumn } from './machine-cycle';
import { interpolatePolyline } from '../game/polyline';
import { LinkMotion, paintLead } from './link-motion';
import { YardLeads, fiberBase } from './yard-leads';
import { curbSockets, slab } from './yard-slab';
import { mastY, yardX, yardY } from './yard-atlas';
import { cableSheet } from './ethernet-jack';
import { raisedCable } from './floor-cable';
import { RadioLayer } from './radio-layer';
import poses from './receiver.json';
import { lifeUrl, paintLife } from './life';
import { concreteSheet, curbRise, paintSheet, paintRows, paintCell, glyphs, glyphY, hatch } from './yard-paint';
import { deckTileSheet, deckVariant, stampDeckTile } from './deck-sprites';
import { deskModem, modemArt } from './desk-modem';
import {
	area,
	deck,
	free,
	type Area,
	type Cell,
	type HostPlan,
	type Infrastructure,
	type Region,
} from '../game/infrastructure/plan';
import type { InfrastructureFrame } from '../game/infrastructure/runtime';

export const sceneWidth = 624,
	sceneHeight = 436;
// Leave the full crane sweep above the landing. This is the same origin
// for hit testing, radio masts, equipment, cables and the deck.
const deckLeft = 278, deckTop = 80;
export function screen(x: number, y: number) {
	return { x: deckLeft + Math.round((x - y) * 24), y: deckTop + Math.round((x + y) * 14) };
}
export function tile(p: Cell) {
	const x = (p.x - deckLeft) / 48,
		y = (p.y - deckTop) / 28;
	return { x: Math.floor(y + x), y: Math.floor(y - x) };
}
export const landing = screen(fiberBase.x + fiberBase.width / 2, fiberBase.y + fiberBase.height / 2);
export const queueSeat = screen(5.5, -3);
export function beacon(h: HostPlan) {
	const p = screen(h.x + 0.5, h.y + h.height - 0.5);
	return { x: p.x - 16, y: p.y - 10 - curbRise };
}
const urls = {
	concrete: concreteSheet,
	cable: cableSheet,
	paint: paintSheet,
	receiver: '/machines/receiver.png',
	deck: deckTileSheet,
	modem: modemArt,
	yard: '/machines/yard.png',
};
type Keys = keyof typeof urls;
export type Sprites = Record<Keys, HTMLImageElement> & {
	films: Record<number, HTMLImageElement>[];
	fiber: ReturnType<typeof deskModem>;
};
export async function loadSprites(menu = false) {
	const images = {} as Sprites;
	await Promise.all(
		(Object.keys(urls) as Keys[]).map(async (k) => {
			if (menu && (k === 'deck' || k === 'cable')) return;
			const img = new Image();
			img.src = urls[k];
			await img.decode();
			images[k] = img;
		}),
	);
	images.fiber = deskModem(images.modem);
	images.films = [];
	if (menu) return images;
	images.films = await Promise.all(
		['nodejs', 'ffmpeg', 'postgresql', 'otel', 'kube-service', 'rabbitmq', undefined, 'node-cloud'].map(
			async (model, row) => {
				const films: Record<number, HTMLImageElement> = {};
				if (!model) return films;
				await Promise.all(
					(row < 4 ? [24, 36, 48, 72] : [72]).map(async (size) => {
						const img = new Image();
						img.src = lifeUrl(model, size);
						await img.decode();
						films[size] = img;
					}),
				);
				return films;
			},
		),
	);
	return images;
}
type Ctx = CanvasRenderingContext2D;
function line(ctx: Ctx, a: Cell, b: Cell, color: string, dash = false) {
	const length = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), 1);
	ctx.fillStyle = color;
	for (let i = 0; i <= length; i++)
		if (!dash || i % 8 < 5)
			ctx.fillRect(
				Math.round(a.x + ((b.x - a.x) * i) / length),
				Math.round(a.y + ((b.y - a.y) * i) / length),
				2,
				2,
			);
}
function pad(ctx: Ctx, rect: Area, color: string) {
	const { x, y, width: w, height: h } = rect;
	const a = screen(x, y),
		b = screen(x + w, y),
		c = screen(x + w, y + h),
		d = screen(x, y + h);
	line(ctx, a, b, color);
	line(ctx, b, c, color);
	line(ctx, c, d, color);
	line(ctx, d, a, color);
}
function fill(ctx: Ctx, p: Cell, color: string, dy = 0) {
	ctx.fillStyle = color;
	for (let i = -14; i <= 14; i++) {
		const half = Math.round((14 - Math.abs(i)) * 1.7);
		ctx.fillRect(p.x - half, p.y + i - dy, half * 2, 1);
	}
}
const amber = '#f6bf6a',
	mint = '#99e2ac',
	coral = '#ff8a80';
/** A snake visits the whole rectangle without jumps. An allocation can wrap at the edge. */
export function packed(h: Area, i: number) {
	const row = Math.floor(i / h.width);
	return { x: h.x + (row % 2 ? h.width - 1 - (i % h.width) : i % h.width), y: h.y + row };
}
type NodeView = InfrastructureFrame['nodes'][number];
export function mount(h: HostPlan, pod: NodeView['pods'][number]) {
	// Find the visual center of the span even if it snakes onto the next row.
	let x = 0,
		y = 0;
	for (let i = 0; i < pod.units; i++) {
		const cell = packed(h, pod.offset + i);
		x += cell.x;
		y += cell.y;
	}
	const p = screen(x / pod.units + 0.5, y / pod.units + 0.5);
	p.y -= curbRise;
	return p;
}
export function machine(ctx: Ctx, art: Sprites, row: number, p: Cell, size = 72, pose = 0, life = -1, platformFrame?: number) {
	if (platformFrame !== undefined) podPlatform(ctx, p.x, p.y, size, platformFrame);
	const x = p.x - size / 2,
		y = p.y - Math.round(size * 0.71) - (platformFrame === undefined ? 0 : 3);
	const film = art.films[row]?.[size];
	if (life >= 0 && life < 21 && film) paintLife(ctx, film, life, x, y);
	else
		ctx.drawImage(
			art.yard,
			yardX(row, size, pose),
			yardY(row, pose),
			size,
			size,
			x,
			y,
			size,
			size,
		);
}
const images = { nodejs: 0, ffmpeg: 1, postgresql: 2, otel: 3 };
/** A fixture builds over 800 ms; the mast rises in its last 45%. A dish turns to its controller over 450 ms. */
export const fixtureMs = 800;
export const mastStart = 0.55;
export const joinMs = 450;
export function mast(ctx: Ctx, art: Sprites, p: Cell, now: number, still = false, progress = 1) {
	const stage = Math.min(5, Math.floor(progress * 6));
	ctx.drawImage(art.yard, stage * 64, mastY, 64, 64, p.x - 32, p.y - 48, 64, 64);
	if (stage === 5) {
		ctx.fillStyle = still || now % 1200 < 920 ? '#ffc773' : '#fffce3';
		ctx.fillRect(p.x - 1, p.y - 36, 3, 3);
	}
}
// Undo the ground projection before solving azimuth, otherwise a northeast
// antenna on the deck appears to track the reflection of its target.
export function bearing(p: Cell, target: Cell, mastRise = 36) {
	const a = (target.x - p.x) / 48,
		b = (target.y + mastRise - p.y) / 28;
	const x = a + b,
		z = b - a;
	return {
		yaw: (Math.atan2(x, z) * 180) / Math.PI,
		elevation:
			(Math.atan2((26 + mastRise) / Math.sqrt(1 - (14 / 24) ** 2), Math.hypot(x, z) * Math.sqrt(2) * 24) * 180) /
			Math.PI,
	};
}
export function receiver(
	ctx: Ctx,
	radio: RadioLayer,
	art: Sprites,
	p: Cell,
	target: Cell | undefined,
	still = false,
	progress = 1,
	pulseAge = Infinity,
	ack = false,
	down = false,
	selected = false,
	connected = !!target,
	mastRise = 36,
	extent = 1,
) {
	const q = target ? bearing(p, target, mastRise) : { yaw: 0, elevation: 90 };
	const yaw = (Math.round(q.yaw * progress) + 360) % 360;
	const tilt = Math.round((90 - (90 - q.elevation) * progress) / 15);
	const [sx, sy, w, h, ox, oy, dx, dy] = poses[tilt === 6 ? 2160 : tilt * 360 + yaw];
	if (target && connected) {
		radio.link(
			target.x,
			target.y - 35,
			p.x + dx,
			p.y + dy,
			down,
			selected,
			still ? Infinity : pulseAge / 650,
			ack,
			extent,
		);
	}
	ctx.drawImage(art.receiver, sx, sy, w, h, p.x + ox, p.y + oy, w, h);
	ctx.fillStyle = down ? coral : connected ? mint : amber;
	ctx.fillRect(p.x - 2, p.y - 3, 4, 2);
}
type Bay = Pick<HostPlan, 'id' | 'x' | 'y' | 'width' | 'height' | 'purchase'>;
function coat(
	ctx: Ctx,
	sheet: CanvasImageSource,
	x: number,
	y: number,
	edges: number,
	layer: (typeof paintRows)[number],
) {
	const p = screen(x, y);
	const cell = paintCell(edges, deckVariant(x, y), layer);
	ctx.drawImage(sheet, cell.x, cell.y, 48, 28, p.x - 24, p.y, 48, 28);
}

export function standbyHatching(ctx: Ctx, sheet: CanvasImageSource, x: number, y: number, count = 1) {
	for (let i = 0; i < count; i++) {
		const offset = i - (count - 1) / 2;
		ctx.drawImage(sheet, hatch * 48, glyphY, 48, 28, x - 24 + offset * 24, y - 14 + offset * 14, 48, 28);
	}
}

export function markings(ctx: Ctx, sheet: CanvasImageSource, h: Bay, standby = false) {
	for (let x = 0; x < h.width; x++)
		for (let y = 0; y < h.height; y++) {
			const edges =
				Number(y === 0) + 2 * Number(x === h.width - 1) + 4 * Number(y === h.height - 1) + 8 * Number(x === 0);
			coat(ctx, sheet, h.x + x, h.y + y, edges, h.purchase);
		}
	function stencil(x: number, y: number, index: number) {
		const p = screen(h.x + x, h.y + y);
		ctx.drawImage(sheet, index * 48, glyphY, 48, 28, p.x - 24, p.y - 14, 48, 28);
	}
	const symbol = glyphs.length + paintRows.indexOf(h.purchase);
	// Keep a clear strip along the near side for the bay number and contract.
	if (h.width >= 3) {
		const label = h.id.slice(0, 3);
		for (let i = 0; i < label.length; i++) {
			const glyph = glyphs.indexOf(label[i]);
			if (glyph >= 0) stencil(0.86 + i * 0.51, h.height - 0.55, glyph);
		}
	}
	if (h.width >= 2 || h.height >= 2) stencil(h.width - 0.56, h.height - 0.56, symbol);
	if (h.width >= 4 && h.height >= 2) {
		for (let i = 1; i < h.width - 1; i++) stencil(i + 0.5, 0.45, hatch);
	}
	// Chalk hatching across an empty cloud lane. Keep the provider's
	// contract stencil and border separate from temporary occupancy.
	if (standby && h.width >= 2 && h.height >= 2) {
		const p = screen(h.x + h.width / 2, h.y + h.height / 2);
		standbyHatching(ctx, sheet, p.x, p.y, Math.min(3, h.width - 1));
	}
}

// Four corner stamps frame a two-tile title slot even when it is vacant.
export function slotBrackets(ctx: Ctx, sheet: CanvasImageSource, x: number, y: number) {
	coat(ctx, sheet, x - 1, y - 1, 9, 'allocation');
	coat(ctx, sheet, x, y - 1, 3, 'allocation');
	coat(ctx, sheet, x, y, 6, 'allocation');
	coat(ctx, sheet, x - 1, y, 12, 'allocation');
}

function platform(ctx: Ctx, sheet: CanvasImageSource, h: HostPlan, n: NodeView, selected: string) {
	markings(ctx, sheet, h, h.purchase !== 'owned' && h.start !== 'always' && n.pods.length === 0);
	for (const pod of n.pods) {
		const adjacent = (u: number, v: number) => {
			const index = v * h.width + (v % 2 ? h.width - 1 - u : u);
			return (
				u >= 0 && v >= 0 && u < h.width && v < h.height && index >= pod.offset && index < pod.offset + pod.units
			);
		};
		for (let j = 0; j < pod.units; j++) {
			const c = packed(h, pod.offset + j),
				x = c.x - h.x,
				y = c.y - h.y;
			const edges =
				Number(!adjacent(x, y - 1)) +
				2 * Number(!adjacent(x + 1, y)) +
				4 * Number(!adjacent(x, y + 1)) +
				8 * Number(!adjacent(x - 1, y));
			if (edges) coat(ctx, sheet, c.x, c.y, edges, pod.group === selected ? 'focus' : 'allocation');
		}
	}
	// Selection is a set of handles. Leave the painted perimeter alone.
	if (selected === h.id)
		for (const x of [h.x, h.x + h.width])
			for (const y of [h.y, h.y + h.height]) {
				const p = screen(x, y);
				ctx.fillStyle = '#1b2530';
				ctx.fillRect(p.x - 3, p.y - 3, 7, 7);
				ctx.fillStyle = '#ded5b7';
				ctx.fillRect(p.x - 2, p.y - 2, 5, 5);
			}
}
// Cache the painted boundaries and stencils between changes to allocations.
const surfaces = new WeakMap<HostPlan, { layer: HTMLCanvasElement; selected: string; pods: NodeView['pods'] }>();
function stampPlatform(ctx: Ctx, art: Sprites, h: HostPlan, n: NodeView, selected: string, progress: number) {
	if (progress < 1) {
		const p = screen(h.x, h.y);
		slab(ctx, art.concrete, h, p.x, p.y, progress);
		return;
	}
	const key = selected === h.id || n.pods.some((p) => p.group === selected) ? selected : '';
	let cached = surfaces.get(h);
	const { x, y } = screen(h.x, h.y),
		left = x - h.height * 24 - 10,
		top = y - 24;
	if (!cached) {
		const layer = document.createElement('canvas');
		layer.width = (h.width + h.height) * 24 + 20;
		layer.height = (h.width + h.height) * 14 + 36;
		layer.getContext('2d')!.translate(-left, -top);
		cached = { layer, selected: ' ', pods: [] };
		surfaces.set(h, cached);
	}
	const { layer, pods } = cached;
	if (
		key !== cached.selected ||
		pods.length !== n.pods.length ||
		pods.some(
			(p, i) =>
				p.id !== n.pods[i].id ||
				p.offset !== n.pods[i].offset ||
				p.units !== n.pods[i].units ||
				p.group !== n.pods[i].group,
		)
	) {
		const brush = layer.getContext('2d')!;
		brush.clearRect(left, top, layer.width, layer.height);
		slab(brush, art.concrete, h, x, y);
		brush.save();
		brush.translate(0, -curbRise);
		platform(brush, art.paint, h, n, key);
		brush.restore();
		cached.selected = key;
		cached.pods = n.pods;
	}
	ctx.drawImage(layer, left, top);
}
const managedSlot = (i: number) => ({ x: 54 + (i % 3) * 24, y: 334 + Math.floor(i / 3) * 24 });
interface Fixture {
	platform: boolean;
	row: number;
	size: number;
	p: Cell;
	start: number;
	restart: boolean;
	edit: boolean;
	seen: number;
	pod?: number;
	stroke?: number;
}
interface Exit extends Fixture {
	removed: number;
}
// Only remembers sprites long enough to finish an edit or release. Scheduling,
// boot times and identities come from InfrastructureFrame.
export class YardMotion {
	readonly radio = new RadioLayer();
	readonly links = new LinkMotion();
	private readonly paths = new YardLeads();
	hosts: HostPlan[] = [];
	private readonly fixtures = new Map<string, Fixture>();
	readonly exits: Exit[] = [];
	private joins = new Map<string, { joined: boolean; start: number; seen: number; laid: number }>();
	private previous?: InfrastructureFrame;
	private layout?: Infrastructure;
	private serial = 0;
	private site = '';
	private time = 0;
	private now = 0;
	private edit = false;
	private fresh = true;
	private track(key: string, row: number, size: number, p: Cell, pod?: NodeView['pods'][number], delay = 0, platform = false) {
		const old = this.fixtures.get(key);
		const changed = !old || old.row !== row || (!this.edit && pod && old.pod !== pod.id);
		if (changed && old) this.release(old);
		if (changed) {
			this.fixtures.set(key, {
				platform,
				row,
				size,
				p,
				start: this.fresh ? -Infinity : this.edit ? this.time + delay : (pod?.createdAt ?? this.now),
				edit: this.edit,
				seen: this.serial,
				pod: pod?.id,
				restart: false,
			});
		} else if (old) {
			old.seen = this.serial;
			old.p = p;
			old.size = size;
			old.platform = platform;
			old.pod = pod?.id;
			if (
				!this.edit &&
				pod &&
				pod.restartedAt >= 0 &&
				(old.edit || pod.restartedAt > old.start) &&
				pod.restartedAt >= (this.previous?.now ?? 0)
			) {
				old.start = pod.restartedAt;
				old.edit = false;
				old.restart = true;
			}
		}
	}
	private release(f: Fixture) {
		if (!this.fresh && this.exits.length < 300)
			this.exits.push({ ...f, removed: this.edit ? this.time : this.now, edit: this.edit });
	}
	update(plan: Infrastructure, r: Region, frame: InfrastructureFrame, still: boolean, time: number, now: number) {
		this.time = time;
		this.now = now;
		if (this.previous !== frame || this.layout !== plan || r.id !== this.site || still) {
			this.edit = this.layout !== plan;
			if (this.edit || this.site !== r.id)
				this.hosts = plan.hosts.filter((h) => h.region === r.id).sort((a, b) => a.x + a.y - b.x - b.y);
			this.fresh = still || this.site !== r.id || (!this.edit && frame.now < (this.previous?.now ?? 0));
			if (this.fresh) {
				this.fixtures.clear();
				this.exits.length = 0;
				this.joins.clear();
				this.ids.clear();
			}
			this.links.update(this.paths.read(this.hosts, r, frame, screen(0, 0)), time, now, this.fresh, this.edit);
			if (this.edit && this.previous?.now) this.exits.length = 0;
			this.serial++;
			if (r.control) this.track('mast', 4, 72, screen(r.control.x + 1.5, r.control.y + 1.5));
			if (r.managed) this.track('pool', 7, 72, { x: 78, y: 307 });
			for (const n of frame.nodes) {
				if (n.region !== r.id) continue;
				const h = plan.hosts.find((h) => h.id === n.id);
				if (h) {
					const joined = !!(h.joined && r.control);
					const old = this.joins.get(h.id);
					if (!old || old.joined !== joined)
						this.joins.set(h.id, {
							joined,
							laid: old?.laid ?? (this.fresh ? -Infinity : time),
							start: this.fresh || (!old && !joined) ? -Infinity : time,
							seen: this.serial,
						});
					else old.seen = this.serial;
				}
				const byGroup = new Map<string, number>();
				for (let i = 0; i < n.pods.length; i++) {
					if (!h && i >= 6) break;
					const pod = n.pods[i];
					const count = byGroup.get(pod.group) ?? 0;
					byGroup.set(pod.group, count + 1);
					// While editing the runtime starts anew and allocation IDs can change.
					const key = this.edit
						? n.id + '/' + pod.group + '/' + count
						: (this.ids.get(pod.id) ?? n.id + '/' + pod.group + '/#' + pod.id);
					const p = h ? mount(h, pod) : managedSlot(i);
					const size = !h ? 24 : pod.units < 3 ? 36 : pod.units < 7 ? 48 : 72;
					const delay = h && this.slabProgress(h.id) < 1 ? 280 : 0;
					this.track(key, images[pod.image], size, p, pod, delay, !h || h.joined);
					this.nextIds.set(pod.id, key);
					if (pod.sidecar) this.track(key + '+', 3, 24, { x: p.x + 10, y: p.y + (h?.joined ? 0 : 3) }, undefined, delay);
				}
			}
			for (const [id, f] of this.fixtures)
				if (f.seen !== this.serial) {
					this.release(f);
					this.fixtures.delete(id);
				}
			for (const [id, j] of this.joins) if (j.seen !== this.serial) this.joins.delete(id);
			const tmp = this.ids;
			this.ids = this.nextIds;
			this.nextIds = tmp;
			tmp.clear();
			this.site = r.id;
			this.layout = plan;
			this.previous = frame;
		} else if (this.links.moving) {
			this.links.update(this.paths.read(this.hosts, r, frame, screen(0, 0)), time, now, false, this.edit);
		}
	}
	slabProgress(id: string) {
		return Math.min(1, (this.time - (this.joins.get(id)?.laid ?? -Infinity)) / 280);
	}
	pose(pod: NodeView['pods'][number], still: boolean) {
		const f = this.fixtures.get(this.ids.get(pod.id) ?? '');
		const failed = pod.phase === 'failed';
		if (!f || still) return failed ? 12 : pod.busy ? 9 : 0;
		const lift = pod.image === 'nodejs' && !failed;
		const period = lift ? liftFrames : workFrames;
		if (f.stroke !== undefined && (this.now < f.stroke || elapsedFrames(this.now - f.stroke) >= period)) f.stroke = undefined;
		if ((pod.busy || failed) && f.stroke === undefined) f.stroke = this.now;
		if (f.stroke === undefined) return machineColumn(this.now + pod.id * 67, false);
		const t = this.now - f.stroke;
		return lift ? 18 + elapsedFrames(t) : (failed ? 12 : 6) + machineColumn(t, true);
	}
	position(id: number) {
		return this.fixtures.get(this.ids.get(id) ?? '')?.p;
	}
	private ids = new Map<number, string>();
	private nextIds = new Map<number, string>();
	join(id: string) {
		const state = this.joins.get(id);
		if (!state) return 0;
		const p = Math.min(1, Math.max(0, (this.time - state.start) / joinMs));
		return state.joined ? p : 1 - p;
	}
	progress(key: string) {
		const f = this.fixtures.get(key);
		return f ? Math.min(1, ((f.edit ? this.time : this.now) - f.start) / fixtureMs) : 1;
	}
	frame(id: number | string, sidecar = false) {
		const f = this.fixtures.get(typeof id === 'number' ? (this.ids.get(id) ?? '') + (sidecar ? '+' : '') : id);
		if (!f) return -1;
		const elapsed = Math.max(0, (f.edit ? this.time : this.now) - f.start);
		if (f.restart && elapsed < 180) return 12 + Math.floor(elapsed / 20);
		const index = Math.floor(((elapsed - (f.restart ? 180 : 0)) * 12) / (f.size === 72 && f.row >= 4 ? 800 : 500));
		return index < 12 ? index : -1;
	}
	platformFrame(id: number, life: number) {
		// A container restart leaves the Pod and its pallet in place.
		const f = this.fixtures.get(this.ids.get(id) ?? '');
		return f?.platform ? (f.restart ? -1 : life) : undefined;
	}
	paintExits(ctx: Ctx, art: Sprites) {
		let write = 0;
		for (const f of this.exits) {
			const t = ((f.edit ? this.time : this.now) - f.removed) / (f.row >= 4 ? 550 : 350);
			if (t >= 1) continue;
			const life = 12 + Math.floor(9 * t);
			machine(ctx, art, f.row, f.p, f.size, 0, life, f.platform ? life : undefined);
			this.exits[write++] = f;
		}
		this.exits.length = write;
	}
}

export function drawRegion(
	ctx: Ctx,
	art: Sprites,
	plan: Infrastructure,
	r: Region,
	frame: InfrastructureFrame,
	selected: string,
	draft?: Area,
	wire?: { from: Cell; to: Cell },
	still = false,
	except?: string,
	motion = new YardMotion(),
	time = 0,
	now = frame.now,
) {
	motion.update(plan, r, frame, still, time, now);
	motion.radio.begin(still ? undefined : now);
	ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
	ctx.imageSmoothingEnabled = false;
	const region = frame.districts.find((d) => d.id === r.id);
	art.fiber.drop(ctx, landing.x, landing.y, now, still || !region?.fiber, 0);
	for (let x = 0; x < deck.width; x++)
		for (let y = 0; y < deck.height; y++) {
			const p = screen(x, y);
			stampDeckTile(
				ctx,
				art.deck,
				x,
				y,
				Number(x === deck.width - 1) + 2 * Number(y === deck.height - 1),
				p.x,
				p.y,
			);
		}
	const control = r.control && screen(r.control.x + 1.5, r.control.y + 1.5);
	const pulse = (now % 1500) / 1500;
	const hosts = motion.hosts;
	const roof = control && { x: control.x, y: control.y - 36 };
	const feed = roof && { x: roof.x, y: roof.y - 35 };
	for (const lead of motion.links.leads.values()) {
		paintLead(ctx, art.cable, lead);
		if (still || !now || lead.closing || lead.count !== lead.parts.length) continue;
		const queue = lead.route.id.startsWith('queue>');
		if (queue && !frame.nodes.find((n) => n.id === lead.route.id.slice(6))?.dispatched) continue;
		const p = interpolatePolyline(raisedCable(lead.route.pts).pts, pulse);
		ctx.fillStyle = queue ? amber : mint;
		ctx.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, 5, 5);
	}
	art.fiber.paint(ctx, landing.x, landing.y, now, still || !region?.fiber, 0);
	ctx.fillStyle = region?.fiber ? mint : coral;
	ctx.fillRect(landing.x - 3, landing.y + 13, 6, 3);
	for (const h of hosts) {
		const n = frame.nodes.find((n) => n.id === h.id);
		if (n) stampPlatform(ctx, art, h, n, selected, motion.slabProgress(h.id));
	}
	curbSockets(ctx, art.yard, motion.links);
	motion.paintExits(ctx, art);
	const queue = queueSeat;
	if (region?.waiting !== undefined) {
		machine(ctx, art, 5, queue);
		for (let i = 0; i < Math.min(region.waiting, 10); i++)
			fill(ctx, { x: queue.x + 54, y: queue.y - i * 4 }, i % 2 ? '#9b6339' : amber);
	}
	for (const h of hosts) {
		const n = frame.nodes.find((n) => n.id === h.id);
		if (!n) continue;

		if (motion.slabProgress(h.id) < 1) continue;
		for (const pod of n.pods) {
			const p = motion.position(pod.id) ?? mount(h, pod);
			const pose = motion.pose(pod, still);
			const size = pod.units < 3 ? 36 : pod.units < 7 ? 48 : 72;
			const life = motion.frame(pod.id);
			machine(ctx, art, images[pod.image], p, size, pose, life, motion.platformFrame(pod.id, life));
			if (pod.sidecar) machine(ctx, art, 3, { x: p.x + 10, y: p.y + (h?.joined ? 0 : 3) }, 24, pose >= 18 ? 6 + Math.floor((pose - 18) / 4) : pose, motion.frame(pod.id, true));
			if (pod.image === 'postgresql' && frame.groups.some((g) => g.id === pod.group && g.volume)) {
				ctx.fillStyle = '#a4c8d5';
				ctx.fillRect(p.x + 6, p.y - 7, 8, 9);
				ctx.fillStyle = '#26415b';
				for (let j = 0; j < 3; j++) ctx.fillRect(p.x + 7, p.y - 6 + j * 3, 6, 2);
			}
			ctx.fillStyle =
				pod.phase === 'failed' ? coral : pod.phase !== 'ready' ? amber : pod.busy ? '#c5ffae' : '#579379';
			ctx.fillRect(p.x - 2, p.y + 2, 5, 2);
		}
	}
	if (control && roof) {
		machine(ctx, art, 4, control, 72, 0, motion.frame('mast'));
		const t = motion.progress('mast');
		if (t >= mastStart) mast(ctx, art, roof, now, still, (t - mastStart) / (1 - mastStart));
	}
	for (const h of hosts) {
		const n = frame.nodes.find((n) => n.id === h.id);
		if (!n) continue;
		if (motion.slabProgress(h.id) < 1) continue;
		const a = beacon(h),
			joined = !!roof && h.joined;
		const progress = motion.join(h.id);
		receiver(
			ctx,
			motion.radio,
			art,
			{ x: a.x, y: a.y + 10 },
			roof,
			still,
			progress,
			now > 0 ? now - Math.max(n.signalAt, n.acknowledgedAt) : Infinity,
			n.acknowledgedAt > n.signalAt,
			n.phase === 'offline' || n.phase === 'unavailable',
			selected === 'control' || selected === h.id,
			(joined || progress > 0) && motion.progress('mast') === 1,
			36 + curbRise,
			Math.ceil(progress * 14) / 14,
		);
	}
	if (r.managed) {
		// Provider capacity is outside the deck and never covers a buildable cell.
		const pool = frame.nodes.find((n) => n.managed && n.region === r.id);
		const site = { x: 78, y: 307 };
		if (feed) motion.radio.link(feed.x, feed.y, site.x, site.y - 24, !region?.up, selected === 'control');
		// Keep the managed pool's parking marks visible between leases.
		for (let i = 0; i < Math.min(6, r.managed); i++) {
			const p = managedSlot(i);
			standbyHatching(ctx, art.paint, p.x, p.y);
		}
		machine(ctx, art, 7, site, 72, 0, motion.frame('pool'));
		if (pool)
			for (let i = 0; i < Math.min(6, pool.pods.length); i++) {
				const pod = pool.pods[i];
				const life = motion.frame(pod.id);
				machine(ctx, art, images[pod.image], managedSlot(i), 24, motion.pose(pod, still), life, motion.platformFrame(pod.id, life));
			}
	}
	if (draft) pad(ctx, draft, free(plan, r.id, draft, except) ? mint : coral);
	if (wire) line(ctx, wire.from, wire.to, amber, true);
	if (!region?.up) {
		ctx.fillStyle = '#2e111885';
		ctx.fillRect(0, 0, sceneWidth, sceneHeight);
	}
	return motion.radio;
}
