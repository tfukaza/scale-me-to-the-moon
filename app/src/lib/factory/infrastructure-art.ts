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
	return { x: p.x - 16, y: p.y - lift(h) - 15 };
}
const urls = { deck: '/machines/deck-tiles.png', yard: '/machines/yard.png' };
export type Sprites = Record<keyof typeof urls, HTMLImageElement>;
export async function loadSprites() {
	const images = {} as Sprites;
	await Promise.all(
		(Object.keys(urls) as (keyof Sprites)[]).map(async (k) => {
			const img = new Image();
			img.src = urls[k];
			await img.decode();
			images[k] = img;
		}),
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
function pad(ctx: Ctx, rect: Area, color: string, raise = 0) {
	const { x, y, width: w, height: h } = rect;
	const a = screen(x, y),
		b = screen(x + w, y),
		c = screen(x + w, y + h),
		d = screen(x, y + h);
	for (const p of [a, b, c, d]) p.y -= raise;
	for (let i = raise; i > 0; i--) {
		line(ctx, { x: b.x, y: b.y + i }, { x: c.x, y: c.y + i }, '#364956');
		line(ctx, { x: c.x, y: c.y + i }, { x: d.x, y: d.y + i }, '#50616b');
	}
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
export const lift = (h: HostPlan) => (h.purchase === 'owned' ? 11 : 7);
export function mount(h: HostPlan, pod: NodeView['pods'][number]) {
	const cell = packed(h, pod.offset + Math.floor(pod.units / 2));
	const p =
		pod.units === area(h) ? screen(h.x + h.width / 2, h.y + h.height / 2) : screen(cell.x + 0.5, cell.y + 0.5);
	return { x: p.x, y: p.y - lift(h) - 4 };
}
function machine(ctx: Ctx, art: Sprites, row: number, p: Cell, size = 72, pose = 0) {
	ctx.drawImage(
		art.yard,
		pose * 180 + (size === 72 ? 108 : size === 48 ? 60 : size === 36 ? 24 : 0) * (row < 4 ? 1 : 0),
		row * 72,
		size,
		size,
		p.x - size / 2,
		p.y - Math.round(size * 0.71),
		size,
		size,
	);
}
const images = { nodejs: 0, ffmpeg: 1, postgresql: 2, otel: 3 };
function radio(ctx: Ctx, art: Sprites, p: Cell, pose: number) {
	ctx.drawImage(art.yard, pose * 64, 576, 64, 64, p.x - 32, p.y - 48, 64, 64);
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
function platform(ctx: Ctx, h: HostPlan, n: NodeView, selected: string) {
	const owned = h.purchase === 'owned',
		rise = lift(h),
		ink = owned ? '#edbd62' : '#a1deff';
	const point = (x: number, y: number, z = 0) => {
		const p = screen(h.x + x, h.y + y);
		p.y -= rise + z;
		return p;
	};
	pad(ctx, h, '#131c28', rise);
	for (let i = 0; i < area(h); i++) {
		const x = i % h.width,
			y = Math.floor(i / h.width),
			p = point(x + 0.5, y + 0.5);
		fill(ctx, p, owned ? ((i + x * y) % 3 ? '#565e63' : '#616969') : '#285578');
		for (const side of [0, 1]) {
			const edge = side ? x === h.width - 1 : y === h.height - 1;
			const at = (t: number, z = 0) => (side ? point(x + 1, y + t, z) : point(x + t, y + 1, z));
			if (edge) {
				for (let j = 1; j < rise; j++)
					line(
						ctx,
						at(0, -j),
						at(1, -j),
						j === rise - 1 ? '#111a23' : owned ? (side ? '#323841' : '#484344') : side ? '#14314b' : '#225278',
					);
				for (let j = 0; j < 4; j++)
					line(
						ctx,
						at(0.1 + j * 0.2, -2),
						at(0.23 + j * 0.2, -rise + 2),
						owned ? (j % 2 ? '#191d26' : '#c89649') : '#548bb4',
					);
			}
			line(ctx, at(0), at(1), edge ? ink : '#a8b7b9', !edge);
		}
		for (const a of [0.24, 0.76])
			for (const b of [0.24, 0.76]) {
				const q = point(x + a, y + b);
				ctx.fillStyle = '#232b34';
				ctx.fillRect(q.x - 1, q.y - 1, 3, 3);
			}
	}
	for (const x of [0, h.width])
		for (const y of [0, h.height]) {
			const a = point(x, y);
			for (const z of [0, 1, 2]) {
				line(ctx, point(x, y, z), point(x + (x ? -0.46 : 0.46), y, z), ink);
				line(ctx, point(x, y, z), point(x, y + (y ? -0.46 : 0.46), z), ink);
			}
			ctx.fillStyle = '#222c36';
			ctx.fillRect(a.x - 2, a.y - 2, 5, 5);
			ctx.fillStyle = ink;
			ctx.fillRect(a.x - 1, a.y - 2, 3, 3);
		}
	const paint = h.purchase === 'spot' ? amber : ink;
	for (const side of [0, 1]) {
		const edge = (f: number, z = 0) => (side ? point(0, h.height * f, z) : point(h.width * f, 0, z));
		line(ctx, edge(0), edge(1), paint, h.purchase === 'spot');
		if (h.purchase === 'committed') line(ctx, edge(0, 3), edge(1, 3), paint);
	}
	const badge = point(h.width - 0.5, h.height, -3);
	ctx.fillStyle = '#132130';
	ctx.fillRect(badge.x - 6, badge.y - 4, 13, 9);
	ctx.fillStyle = paint;
	const symbol = {
		owned: [31, 17, 21, 17, 31],
		spot: [6, 12, 31, 6, 12],
		reserved: [31, 31, 14, 14, 4],
		committed: [0, 31, 0, 31, 0],
		'on-demand': [4, 6, 31, 6, 4],
	}[h.purchase];
	symbol.forEach((bits, y) => {
		for (let x = 0; x < 5; x++) if (bits & (1 << x)) ctx.fillRect(badge.x + 2 - x, badge.y - 2 + y, 1, 1);
	});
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
			const center = point(x + 0.5, y + 0.5, 3);
			fill(ctx, center, '#394856');
			ctx.fillStyle = '#394856';
			ctx.fillRect(center.x - 8, center.y - 8, 16, 16);
			for (const d of [0.23, 0.48, 0.73]) {
				line(ctx, point(x + 0.13, y + d, 3), point(x + 0.82, y + d, 3), '#465563');
			}
			for (const dx of [0.16, 0.77]) {
				const slot = point(x + dx, y + 0.55, 3);
				ctx.fillStyle = '#1d2933';
				ctx.fillRect(slot.x, slot.y, 3, 2);
			}
			const corners = [point(x, y, 3), point(x + 1, y, 3), point(x + 1, y + 1, 3), point(x, y + 1, 3)];
			for (let k = 0; k < 4; k++) {
				const u = x + [0, 1, 0, -1][k],
					v = y + [-1, 0, 1, 0][k];
				const index = v * h.width + (v % 2 ? h.width - 1 - u : u);
				if (
					u >= 0 &&
					v >= 0 &&
					u < h.width &&
					v < h.height &&
					index >= pod.offset &&
					index < pod.offset + pod.units
				)
					continue;
				const a = corners[k],
					b = corners[(k + 1) % 4];
				if (k === 1 || k === 2) {
					line(ctx, { ...a, y: a.y + 2 }, { ...b, y: b.y + 2 }, '#131c26');
					for (const t of [0.22, 0.68]) {
						ctx.fillStyle = '#080f1b';
						ctx.fillRect(Math.round(a.x + (b.x - a.x) * t) - 2, Math.round(a.y + (b.y - a.y) * t) + 2, 5, 3);
					}
				}
				line(ctx, a, b, edge);
				ctx.fillStyle = '#d3bb85';
				ctx.fillRect(a.x - 1, a.y - 1, 3, 3);
			}
		}
	}
	// Keep locks and paint visible even under a full pallet.
	for (const x of [0, h.width])
		for (const y of [0, h.height]) {
			const corner = point(x, y, 4);
			line(ctx, corner, point(x + (x ? -0.36 : 0.36), y, 4), paint);
			line(ctx, corner, point(x, y + (y ? -0.36 : 0.36), 4), paint);
			ctx.fillStyle = '#14202c';
			ctx.fillRect(corner.x - 3, corner.y - 2, 7, 6);
			ctx.fillStyle = h.purchase === 'reserved' ? '#fff5d1' : paint;
			ctx.fillRect(corner.x - 2, corner.y - 2, 5, 4);
			ctx.fillStyle = '#494137';
			ctx.fillRect(corner.x, corner.y - 1, 2, 2);
		}
	if (selected === h.id) {
		const corners = [point(0, 0, 3), point(h.width, 0, 3), point(h.width, h.height, 3), point(0, h.height, 3)];
		for (let i = 0; i < 4; i++) line(ctx, corners[i], corners[(i + 1) % 4], '#fff9df');
	}
	if (h.width >= 2) {
		const p = point(0.5, h.height, -4);
		ctx.fillStyle = '#232b34';
		ctx.fillRect(p.x - 9, p.y - 4, 19, 9);
		ctx.fillStyle = '#f1dfb0';
		for (const [i, c] of [...h.id.slice(0, 3)].entries()) {
			const mask = stencils[c];
			if (!mask) continue;
			for (let j = 0; j < 15; j++)
				if (mask & (1 << (14 - j))) ctx.fillRect(p.x - 6 + i * 5 + (j % 3), p.y - 2 + Math.floor(j / 3), 1, 1);
		}
	}
}
// Cache the painted deck and pallet geometry between changes to allocations.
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
) {
	ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
	ctx.imageSmoothingEnabled = false;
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
	const region = frame.districts.find((d) => d.id === r.id);
	const jack = screen(1, 4.5),
		control = r.control && screen(r.control.x + 1.5, r.control.y + 1.5);
	line(ctx, { x: 0, y: jack.y - 58 }, jack, region?.fiber ? mint : coral);
	const pulse = still ? 0 : Math.floor(frame.now / 15) % 100;
	const hosts = plan.hosts.filter((h) => h.region === r.id).sort((a, b) => a.x + a.y - b.x - b.y);
	const mast = control && { x: control.x + 6, y: control.y - 39 };
	const feed = mast && { x: mast.x, y: mast.y - 14 };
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
			const p = mount(h, pod);
			const pose = pod.phase === 'failed' ? 3 : pod.busy && !still ? 1 + (Math.floor(frame.now / 190) % 2) : 0;
			const size = pod.units < 3 ? 36 : pod.units < 7 ? 48 : 72;
			machine(ctx, art, images[pod.image], p, size, pose);
			if (pod.sidecar) machine(ctx, art, 3, { x: p.x + 10, y: p.y + 3 }, 24);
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
	machine(ctx, art, 6, jack);
	if (control && mast) {
		machine(ctx, art, 4, control);
		radio(ctx, art, mast, still ? 2 : Math.round(2 + 2 * Math.sin(frame.now / 1100)));
	}
	for (const h of hosts) {
		const n = frame.nodes.find((n) => n.id === h.id);
		if (!n) continue;
		const anchor = beacon(h),
			joined = !!feed && h.joined,
			down = n.phase === 'offline' || n.phase === 'unavailable';
		if (feed && joined) {
			line(
				ctx,
				feed,
				anchor,
				down ? '#925453' : selected === 'control' || selected === h.id ? cyan : '#6893a6a0',
				down,
			);
			const ack = n.acknowledgedAt > n.signalAt;
			const t = (frame.now - Math.max(n.signalAt, n.acknowledgedAt)) / 650;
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
		radio(ctx, art, { x: anchor.x, y: anchor.y + 10 }, joined ? 6 : 7);
		ctx.fillStyle = down ? coral : joined ? mint : amber;
		ctx.fillRect(anchor.x - 2, anchor.y - 1, 4, 3);
	}
	if (r.managed) {
		// Provider capacity is outside the deck and never covers a buildable cell.
		const pool = frame.nodes.find((n) => n.managed && n.region === r.id);
		const site = { x: 78, y: 307 };
		if (feed) line(ctx, site, feed, '#6893a6a0');
		machine(ctx, art, 7, site);
		if (pool)
			for (let i = 0; i < Math.min(6, pool.pods.length); i++)
				machine(
					ctx,
					art,
					images[pool.pods[i].image],
					{ x: 54 + (i % 3) * 24, y: 334 + Math.floor(i / 3) * 24 },
					24,
				);
	}
	if (draft) pad(ctx, draft, free(plan, r.id, draft, except) ? mint : coral);
	if (wire) line(ctx, wire.from, wire.to, amber, true);
	if (!region?.up) {
		ctx.fillStyle = '#2e111885';
		ctx.fillRect(0, 0, sceneWidth, sceneHeight);
	}
}
