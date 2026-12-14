import poses from './receiver.json';
import { lifeUrl, paintLife } from './life';
import { stampDeckTile } from './deck-sprites';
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
	sceneHeight = 410;
export function screen(x: number, y: number) {
	return { x: 264 + Math.round((x - y) * 24), y: 36 + Math.round((x + y) * 14) };
}
export function tile(p: Cell) {
	const x = (p.x - 264) / 48,
		y = (p.y - 36) / 28;
	return { x: Math.floor(y + x), y: Math.floor(y - x) };
}
export function beacon(h: HostPlan) {
	const p = screen(h.x + 0.5, h.y + h.height - 0.5);
	return { x: p.x - 16, y: p.y - 10 };
}
const urls = { receiver: '/machines/receiver.png', deck: '/machines/deck-tiles.png', yard: '/machines/yard.png' };
type Keys = keyof typeof urls;
export type Sprites = Record<Keys, HTMLImageElement> & { films: Record<number, HTMLImageElement>[] };
export async function loadSprites(menu = false) {
	const images = {} as Sprites;
	await Promise.all(
		(Object.keys(urls) as Keys[]).map(async (k) => {
			if (menu && k === 'deck') return;
			const img = new Image();
			img.src = urls[k];
			await img.decode();
			images[k] = img;
		}),
	);
	images.films = await Promise.all(
		['nodejs', 'ffmpeg', 'postgresql', 'otel', 'kube-service', 'rabbitmq', 'client', 'node-cloud'].map(
			async (model, row) => {
				const films: Record<number, HTMLImageElement> = {};
				await Promise.all(
					(menu ? (row === 0 ? [48] : row === 1 ? [48, 72] : []) : row < 4 ? [24, 36, 48, 72] : [72]).map(
						async (size) => {
							const img = new Image();
							img.src = lifeUrl(model, size);
							await img.decode();
							films[size] = img;
						},
					),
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
			ctx.fillRect(Math.round(a.x + ((b.x - a.x) * i) / length), Math.round(a.y + ((b.y - a.y) * i) / length), 2, 2);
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
	coral = '#ff8a80',
	cyan = '#87cfef';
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
	return screen(x / pod.units + 0.5, y / pod.units + 0.5);
}
export function machine(ctx: Ctx, art: Sprites, row: number, p: Cell, size = 72, pose = 0, life = -1) {
	const x = p.x - size / 2,
		y = p.y - Math.round(size * 0.71);
	const film = art.films[row]?.[size];
	if (life >= 0 && life < 21 && film) paintLife(ctx, film, life, x, y);
	else
		ctx.drawImage(
			art.yard,
			pose * 180 + (size === 72 ? 108 : size === 48 ? 60 : size === 36 ? 24 : 0) * (row < 4 ? 1 : 0),
			row * 72,
			size,
			size,
			x,
			y,
			size,
			size,
		);
}
const images = { nodejs: 0, ffmpeg: 1, postgresql: 2, otel: 3 };
export function mast(ctx: Ctx, art: Sprites, p: Cell, now: number, still = false, progress = 1) {
	const stage = Math.min(5, Math.floor(progress * 6));
	ctx.drawImage(art.yard, stage * 64, 576, 64, 64, p.x - 32, p.y - 48, 64, 64);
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
	art: Sprites,
	p: Cell,
	target: Cell | undefined,
	now: number,
	still = false,
	progress = 1,
	pulseAge = Infinity,
	ack = false,
	down = false,
	selected = false,
	connected = !!target,
	mastRise = 36,
) {
	const q = target ? bearing(p, target, mastRise) : { yaw: 0, elevation: 90 };
	const yaw = (Math.round(q.yaw * progress) + 360) % 360;
	const tilt = Math.round((90 - (90 - q.elevation) * progress) / 15);
	const [sx, sy, w, h, ox, oy, dx, dy] = poses[tilt === 6 ? 2160 : tilt * 360 + yaw];
	const anchor = { x: p.x + dx, y: p.y + dy };
	if (target && connected) {
		const feed = { x: target.x, y: target.y - 35 };
		line(
			ctx,
			feed,
			anchor,
			down ? (still || now % 900 < 600 ? '#925453' : '#523d41') : selected ? cyan : '#6893a6a0',
			down,
		);
		const t = pulseAge / 650;
		if (!down && !still && t >= 0 && t < 1) {
			for (let i = 0; i < 3; i++) {
				const f = ack ? 1 - t + i * 0.07 : t - i * 0.07;
				if (f < 0 || f > 1) continue;
				const x = Math.round(feed.x + (anchor.x - feed.x) * f),
					y = Math.round(feed.y + (anchor.y - feed.y) * f);
				ctx.fillStyle = ack ? mint : '#cffaff';
				ctx.fillRect(x - 1, y - 3 + i, 3, 7 - i * 2);
			}
		}
	}
	ctx.drawImage(art.receiver, sx, sy, w, h, p.x + ox, p.y + oy, w, h);
	ctx.fillStyle = down ? coral : connected ? mint : amber;
	ctx.fillRect(p.x - 2, p.y - 3, 4, 2);
}
// Paint in deck coordinates so a shared seam is always registered to its neighbour.
const stencils: Record<string, number> = {
	H: 0b101101111101101,
	0: 0b111101101101111,
	1: 0b010110010010111,
	2: 0b111001111100111,
	3: 0b111001111001111,
	4: 0b101101111001001,
	5: 0b111100111001111,
	6: 0b111100111101111,
	7: 0b111001010010010,
	8: 0b111101111101111,
	9: 0b111101111001111,
};
type Bay = Pick<HostPlan, 'id' | 'x' | 'y' | 'width' | 'height' | 'purchase'>;
const contracts = {
	owned: [31, 17, 21, 17, 31],
	spot: [6, 12, 31, 6, 12],
	reserved: [14, 17, 31, 31, 31],
	committed: [0, 31, 0, 31, 0],
	'on-demand': [4, 6, 31, 6, 4],
};
export function markings(ctx: Ctx, h: Bay) {
	const owned = h.purchase === 'owned',
		ink = owned ? '#edb95e' : '#79c6ef',
		white = owned ? '#efdcb0' : '#cbebf9';
	const at = (x: number, y: number) => screen(h.x + x, h.y + y);
	for (let x = 0; x < h.width; x++)
		for (let y = 0; y < h.height; y++) {
			const p = at(x + 0.5, y + 0.5);
			fill(ctx, p, owned ? '#efb13614' : '#46afff26');
			ctx.fillStyle = white + '80';
			ctx.fillRect(p.x - 3, p.y, 7, 1);
			ctx.fillRect(p.x, p.y - 2, 1, 5);
			for (const s of [0, 1]) {
				const a = at(x + 0.08, y + 0.08),
					b = at(x + (s ? 0.08 : 0.28), y + (s ? 0.28 : 0.08));
				line(ctx, a, b, white + '83');
			}
		}
	// Short hatches at the safety lane, solid corner brackets, worn stripe
	// through the center. Coordinates remain deck-local through every zoom.
	for (let side = 0; side < 4; side++) {
		const length = side % 2 ? h.height : h.width;
		const point = (u: number, v: number) =>
			side === 0
				? at(u, v)
				: side === 1
					? at(h.width - v, u)
					: side === 2
						? at(h.width - u, h.height - v)
						: at(v, h.height - u);
		const run = (a: number, b: number, v: number, c: string) => line(ctx, point(a, v), point(b, v), c);
		for (let i = 0; i < length; i++) {
			run(i + 0.04, i + 0.96, 0.06, ink + '54');
			for (let j = 0; j < 12; j++) {
				const t = i + j / 12;
				if (h.purchase === 'spot' && j % 6 >= 4) continue;
				const seed = (h.x * 13 + h.y * 27 + side * 7 + i * 3 + j * 5) % 17;
				run(t, t + 1 / 12, 0.06, seed === 1 ? ink + '47' : seed < 4 ? ink + 'bb' : ink);
			}
			if ((side === 2 || side === 3) && length > 1) {
				for (let j = 0; j < 5; j++) {
					const t = i + 0.29 + j * 0.115;
					line(ctx, point(t, 0.12), point(t - 0.09, 0.26), j % 2 ? white : ink);
				}
			} else {
				run(i + 0.43, i + 0.57, 0.17, white);
			}
		}
		if (h.purchase === 'committed') run(0.12, length - 0.12, 0.16, ink);
		for (const v of [0.02, 0.08, 0.13]) {
			run(0.02, 0.32, v, white);
			run(length - 0.32, length - 0.02, v, white);
		}
		if (h.purchase === 'reserved')
			for (const v of [0.22, 0.26]) {
				run(0.2, 0.46, v, ink);
				run(length - 0.46, length - 0.2, v, ink);
			}
	}
	const badge = at(h.width - 0.32, h.height - 0.32);
	ctx.fillStyle = '#172330';
	ctx.fillRect(badge.x - 4, badge.y - 4, 9, 9);
	ctx.fillStyle = h.purchase === 'spot' ? amber : white;
	contracts[h.purchase].forEach((bits, y) => {
		for (let x = 0; x < 5; x++) if (bits & (1 << x)) ctx.fillRect(badge.x + 2 - x, badge.y - 2 + y, 1, 1);
	});
	if (h.width >= 2) {
		const p = at(0.86, h.height - 0.35);
		ctx.fillStyle = '#192632bd';
		ctx.fillRect(p.x - 8, p.y - 4, 17, 9);
		ctx.fillStyle = white;
		for (const [i, c] of [...h.id.slice(0, 3)].entries()) {
			const mask = stencils[c];
			if (!mask) continue;
			for (let j = 0; j < 15; j++)
				if (mask & (1 << (14 - j))) ctx.fillRect(p.x - 6 + i * 5 + (j % 3), p.y - 2 + Math.floor(j / 3), 1, 1);
		}
	}
}
function platform(ctx: Ctx, h: HostPlan, n: NodeView, selected: string) {
	markings(ctx, h);
	for (const pod of n.pods) {
		const edge =
			pod.group === selected
				? '#fff3be'
				: pod.phase === 'failed'
					? coral
					: pod.phase === 'starting'
						? amber
						: pod.phase === 'draining'
							? '#999ba0'
							: '#92b8ad';
		for (let j = 0; j < pod.units; j++) {
			const c = packed(h, pod.offset + j),
				x = c.x - h.x,
				y = c.y - h.y;
			const q = (a: number, b: number) => screen(c.x + a, c.y + b);
			const adjacent = (u: number, v: number) => {
				const index = v * h.width + (v % 2 ? h.width - 1 - u : u);
				return u >= 0 && v >= 0 && u < h.width && v < h.height && index >= pod.offset && index < pod.offset + pod.units;
			};
			const l = adjacent(x - 1, y) ? 0 : 0.21,
				r = adjacent(x + 1, y) ? 1 : 0.79,
				t = adjacent(x, y - 1) ? 0 : 0.21,
				bottom = adjacent(x, y + 1) ? 1 : 0.79;
			const corners = [q(l, t), q(r, t), q(r, bottom), q(l, bottom)];
			for (let k = 0; k < 4; k++) {
				const u = x + [0, 1, 0, -1][k],
					v = y + [-1, 0, 1, 0][k];
				if (adjacent(u, v)) continue;
				const a = corners[k],
					b = corners[(k + 1) % 4];
				line(ctx, a, b, edge + 'b8');
				ctx.fillStyle = edge;
				ctx.fillRect(a.x - 1, a.y - 1, 3, 3);
			}
		}
	}
	if (selected === h.id) pad(ctx, h, '#fff9df');
}
// Cache the painted boundaries and stencils between changes to allocations.
const surfaces = new WeakMap<HostPlan, { layer: HTMLCanvasElement; selected: string; pods: NodeView['pods'] }>();
function stampPlatform(ctx: Ctx, h: HostPlan, n: NodeView, selected: string) {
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
				p.phase !== n.pods[i].phase ||
				p.units !== n.pods[i].units ||
				p.group !== n.pods[i].group,
		)
	) {
		const brush = layer.getContext('2d')!;
		brush.clearRect(left, top, layer.width, layer.height);
		platform(brush, h, n, key);
		cached.selected = key;
		cached.pods = n.pods;
	}
	ctx.drawImage(layer, left, top);
}
interface Fixture {
	row: number;
	size: number;
	p: Cell;
	start: number;
	restart: boolean;
	edit: boolean;
	seen: number;
	pod?: number;
}
interface Exit extends Fixture {
	removed: number;
}
// Only remembers sprites long enough to finish an edit or release. Scheduling,
// boot times and identities come from InfrastructureFrame.
export class YardMotion {
	hosts: HostPlan[] = [];
	private readonly fixtures = new Map<string, Fixture>();
	readonly exits: Exit[] = [];
	private joins = new Map<string, { joined: boolean; start: number; seen: number }>();
	private previous?: InfrastructureFrame;
	private layout?: Infrastructure;
	private serial = 0;
	private site = '';
	private time = 0;
	private now = 0;
	private edit = false;
	private fresh = true;
	private track(key: string, row: number, size: number, p: Cell, pod?: NodeView['pods'][number]) {
		const old = this.fixtures.get(key);
		const changed = !old || old.row !== row || (!this.edit && pod && old.pod !== pod.id);
		if (changed && old) this.release(old);
		if (changed) {
			this.fixtures.set(key, {
				row,
				size,
				p,
				start: this.fresh ? -Infinity : this.edit ? this.time : (pod?.createdAt ?? this.now),
				edit: this.edit,
				seen: this.serial,
				pod: pod?.id,
				restart: false,
			});
		} else if (old) {
			old.seen = this.serial;
			old.p = p;
			old.size = size;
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
					const p = h ? mount(h, pod) : { x: 54 + (i % 3) * 24, y: 334 + Math.floor(i / 3) * 24 };
					const size = !h ? 24 : pod.units < 3 ? 36 : pod.units < 7 ? 48 : 72;
					this.track(key, images[pod.image], size, p, pod);
					this.nextIds.set(pod.id, key);
					if (pod.sidecar) this.track(key + '+', 3, 24, { x: p.x + 10, y: p.y + 3 });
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
		}
	}
	position(id: number) {
		return this.fixtures.get(this.ids.get(id) ?? '')?.p;
	}
	private ids = new Map<number, string>();
	private nextIds = new Map<number, string>();
	join(id: string) {
		const state = this.joins.get(id);
		if (!state) return 0;
		const p = Math.min(1, Math.max(0, (this.time - state.start) / 450));
		return state.joined ? p : 1 - p;
	}
	progress(key: string) {
		const f = this.fixtures.get(key);
		return f ? Math.min(1, ((f.edit ? this.time : this.now) - f.start) / 800) : 1;
	}
	frame(id: number | string, sidecar = false) {
		const f = this.fixtures.get(typeof id === 'number' ? (this.ids.get(id) ?? '') + (sidecar ? '+' : '') : id);
		if (!f) return -1;
		const elapsed = Math.max(0, (f.edit ? this.time : this.now) - f.start);
		if (f.restart && elapsed < 180) return 12 + Math.floor(elapsed / 20);
		const index = Math.floor(((elapsed - (f.restart ? 180 : 0)) * 12) / (f.size === 72 && f.row >= 4 ? 800 : 500));
		return index < 12 ? index : -1;
	}
	paintExits(ctx: Ctx, art: Sprites) {
		let write = 0;
		for (const f of this.exits) {
			const t = ((f.edit ? this.time : this.now) - f.removed) / (f.row >= 4 ? 550 : 350);
			if (t >= 1) continue;
			machine(ctx, art, f.row, f.p, f.size, 0, 12 + Math.floor(9 * t));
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
	ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
	ctx.imageSmoothingEnabled = false;
	for (let x = 0; x < deck.width; x++)
		for (let y = 0; y < deck.height; y++) {
			const p = screen(x, y);
			stampDeckTile(ctx, art.deck, x, y, Number(x === deck.width - 1) + 2 * Number(y === deck.height - 1), p.x, p.y);
		}
	const region = frame.districts.find((d) => d.id === r.id);
	const jack = screen(1, 4.5),
		control = r.control && screen(r.control.x + 1.5, r.control.y + 1.5);
	line(ctx, { x: 0, y: jack.y - 58 }, jack, region?.fiber ? mint : coral);
	const pulse = still ? 0 : Math.floor(frame.now / 15) % 100;
	const hosts = motion.hosts;
	const roof = control && { x: control.x, y: control.y - 36 };
	const feed = roof && { x: roof.x, y: roof.y - 35 };
	motion.paintExits(ctx, art);
	const queue = { x: 470, y: 68 };
	if (region?.waiting !== undefined) {
		machine(ctx, art, 5, queue);
		for (let i = 0; i < Math.min(region.waiting, 10); i++)
			fill(ctx, { x: queue.x + 54, y: queue.y - i * 4 }, i % 2 ? '#9b6339' : amber);
	}
	for (const h of hosts) {
		const n = frame.nodes.find((n) => n.id === h.id);
		if (!n) continue;

		if (region?.waiting !== undefined && n.pods.some((p) => p.image === 'ffmpeg')) {
			const dest = screen(h.x + h.width / 2, h.y + h.height / 2);
			line(ctx, queue, dest, '#788899');
			if (n.dispatched) {
				ctx.fillStyle = amber;
				ctx.fillRect(
					queue.x + Math.round(((dest.x - queue.x) * pulse) / 100),
					queue.y + Math.round(((dest.y - queue.y) * pulse) / 100),
					5,
					5,
				);
			}
		}
		if (n.ingress && region?.fiber) {
			const dest = screen(h.x + h.width / 2, h.y + h.height / 2);
			line(ctx, jack, dest, '#364457');
			if (frame.now) {
				ctx.fillStyle = mint;
				ctx.fillRect(
					jack.x + Math.round(((dest.x - jack.x) * pulse) / 100) - 2,
					jack.y + Math.round(((dest.y - jack.y) * pulse) / 100) - 2,
					5,
					5,
				);
			}
		}
		stampPlatform(ctx, h, n, selected);
		for (const pod of n.pods) {
			const p = motion.position(pod.id) ?? mount(h, pod);
			const pose = pod.phase === 'failed' ? 3 : pod.busy && !still ? 1 + (Math.floor(frame.now / 190) % 2) : 0;
			const size = pod.units < 3 ? 36 : pod.units < 7 ? 48 : 72;
			machine(ctx, art, images[pod.image], p, size, pose, motion.frame(pod.id));
			if (pod.sidecar) machine(ctx, art, 3, { x: p.x + 10, y: p.y + 3 }, 24, 0, motion.frame(pod.id, true));
			if (pod.image === 'postgresql' && frame.groups.some((g) => g.id === pod.group && g.volume)) {
				ctx.fillStyle = '#a4c8d5';
				ctx.fillRect(p.x + 6, p.y - 7, 8, 9);
				ctx.fillStyle = '#26415b';
				for (let j = 0; j < 3; j++) ctx.fillRect(p.x + 7, p.y - 6 + j * 3, 6, 2);
			}
			ctx.fillStyle = pod.phase === 'failed' ? coral : pod.phase !== 'ready' ? amber : pod.busy ? '#c5ffae' : '#579379';
			ctx.fillRect(p.x - 2, p.y + 2, 5, 2);
		}
	}
	machine(ctx, art, 6, jack);

	if (control && roof) {
		machine(ctx, art, 4, control, 72, 0, motion.frame('mast'));
		const t = motion.progress('mast');
		if (t >= 0.55) mast(ctx, art, roof, now, still, (t - 0.55) / 0.45);
	}
	for (const h of hosts) {
		const n = frame.nodes.find((n) => n.id === h.id);
		if (!n) continue;
		const a = beacon(h),
			joined = !!roof && h.joined;
		const progress = motion.join(h.id);
		receiver(
			ctx,
			art,
			{ x: a.x, y: a.y + 10 },
			roof,
			now,
			still,
			progress,
			now > 0 ? now - Math.max(n.signalAt, n.acknowledgedAt) : Infinity,
			n.acknowledgedAt > n.signalAt,
			n.phase === 'offline' || n.phase === 'unavailable',
			selected === 'control' || selected === h.id,
			joined && motion.progress('mast') === 1,
		);
	}
	if (r.managed) {
		// Provider capacity is outside the deck and never covers a buildable cell.
		const pool = frame.nodes.find((n) => n.managed && n.region === r.id);
		const site = { x: 78, y: 307 };
		if (feed) line(ctx, site, feed, '#6893a6a0');
		machine(ctx, art, 7, site, 72, 0, motion.frame('pool'));
		if (pool)
			for (let i = 0; i < Math.min(6, pool.pods.length); i++)
				machine(
					ctx,
					art,
					images[pool.pods[i].image],
					{ x: 54 + (i % 3) * 24, y: 334 + Math.floor(i / 3) * 24 },
					24,
					0,
					motion.frame(pool.pods[i].id),
				);
	}
	if (draft) pad(ctx, draft, free(plan, r.id, draft, except) ? mint : coral);
	if (wire) line(ctx, wire.from, wire.to, amber, true);
	if (!region?.up) {
		ctx.fillStyle = '#2e111885';
		ctx.fillRect(0, 0, sceneWidth, sceneHeight);
	}
}
