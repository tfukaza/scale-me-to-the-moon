import { stackArt } from '../technologies';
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
	return { x: p.x, y: p.y - 22 };
}
const urls = {
	deck: '/machines/deck-tiles.png',
	queue: '/machines/stack/rabbitmq.png',
	control: '/machines/kube-service.png',
	fiber: '/machines/client.png',
	badges: '/machines/stack/badges.png',
	nodejs: '/machines/stack/nodejs.png',
	ffmpeg: '/machines/stack/ffmpeg.png',
	postgresql: '/machines/stack/postgresql.png',
	otel: '/machines/stack/otel.png',
	cloud: '/machines/node-cloud.png',
};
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
	for (let i = -12; i <= 12; i++) {
		const half = Math.round((13 - Math.abs(i)) * 1.7);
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
function sprite(ctx: Ctx, img: HTMLImageElement, p: Cell, size: number) {
	ctx.drawImage(
		img,
		p.x - Math.floor(size / 2),
		p.y - Math.round(size * 0.72),
		size,
		Math.round((size * 132) / 136),
	);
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
	const hosts = plan.hosts.filter((h) => h.region === r.id);
	const queue = { x: 470, y: 68 };
	if (region?.waiting !== undefined) {
		sprite(ctx, art.queue, queue, 86);
		for (let i = 0; i < Math.min(region.waiting, 10); i++)
			fill(ctx, { x: queue.x + 54, y: queue.y - i * 4 }, i % 2 ? '#9b6339' : amber);
	}
	for (const h of hosts) {
		const n = frame.nodes.find((n) => n.id === h.id);
		if (!n) continue;
		const anchor = beacon(h),
			color = n.phase === 'offline' ? coral : h.purchase === 'owned' ? amber : cyan;
		if (control && h.joined) line(ctx, control, anchor, cyan, true);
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
		pad(ctx, h, h.id === selected ? '#fff9df' : color, h.purchase === 'owned' ? 6 : 0);
		const lift = h.purchase === 'owned' ? 6 : 0;
		for (let j = 0; j < area(h); j++) {
			const cell = packed(h, j);
			fill(ctx, screen(cell.x + 0.5, cell.y + 0.5), h.purchase === 'owned' ? '#526577' : '#266995aa', lift);
		}
		let offset = 0;
		for (const pod of n.pods) {
			const shade =
				pod.phase === 'failed'
					? coral
					: pod.phase === 'starting'
						? amber
						: pod.phase === 'draining'
							? '#b6b6b6'
							: mint;
			for (let j = 0; j < pod.units; j++) {
				const cell = packed(h, offset + j);
				const center = screen(cell.x + 0.5, cell.y + 0.5);
				fill(ctx, center, pod.phase === 'ready' ? ['#608b7e', '#5b7990'][pod.id % 2] : '#996844', lift);
				ctx.fillStyle = shade;
				ctx.fillRect(center.x - 2, center.y + 7 - lift, 5, 2);
			}
			offset += pod.units;
		}
		offset = 0;
		for (const pod of n.pods) {
			const pos = packed(h, offset + Math.floor(pod.units / 2));
			const p = screen(pos.x + 0.5, pos.y + 0.5);
			p.y -= lift + 3;
			if (pod.units === area(h)) {
				const middle = screen(h.x + h.width / 2, h.y + h.height / 2);
				p.x = middle.x;
				p.y = middle.y - lift - 3;
			}
			if (pod.phase === 'starting') ctx.globalAlpha = 0.68;
			if (pod.units < 3)
				ctx.drawImage(art.badges, 0, 24 * stackArt.indexOf(pod.image), 24, 24, p.x - 12, p.y - 16, 24, 24);
			else sprite(ctx, art[pod.image], p, pod.units >= 7 ? 76 : 46);
			ctx.globalAlpha = 1;
			if (pod.sidecar)
				ctx.drawImage(art.badges, 0, 24 * stackArt.indexOf('otel'), 24, 24, p.x + 6, p.y - 23, 24, 24);
			if (pod.busy || pod.phase !== 'ready') {
				ctx.fillStyle = pod.phase === 'ready' ? mint : pod.phase === 'failed' ? coral : amber;
				ctx.fillRect(p.x - 3, p.y - 22 - (still ? 0 : Math.floor(pulse / 50) * 2), 6, 4);
			}
			offset += pod.units;
		}
		ctx.fillStyle = '#182533';
		ctx.fillRect(anchor.x - 4, anchor.y - 3, 9, 22);
		ctx.fillStyle = color;
		ctx.fillRect(anchor.x - 2, anchor.y, 5, 16);
		ctx.fillStyle = h.joined && control ? mint : coral;
		ctx.fillRect(anchor.x - 5, anchor.y - 4, 11, 8);
	}
	sprite(ctx, art.fiber, jack, 70);
	if (control) sprite(ctx, art.control, control, 112);
	if (r.managed) {
		// Provider capacity is outside the deck and never covers a buildable cell.
		const pool = frame.nodes.find((n) => n.managed && n.region === r.id);
		const site = { x: 78, y: 307 };
		if (control) line(ctx, site, control, cyan, true);
		sprite(ctx, art.cloud, site, 82);
		if (pool)
			for (let i = 0; i < Math.min(6, pool.pods.length); i++) {
				const image = pool.pods[i].image;
				ctx.drawImage(
					art.badges,
					0,
					24 * stackArt.indexOf(image),
					24,
					24,
					42 + (i % 3) * 24,
					317 + Math.floor(i / 3) * 24,
					24,
					24,
				);
			}
	}
	if (draft) pad(ctx, draft, free(plan, r.id, draft) ? mint : coral);
	if (wire) line(ctx, wire.from, wire.to, amber, true);
	if (!region?.up) {
		ctx.fillStyle = '#2e111885';
		ctx.fillRect(0, 0, sceneWidth, sceneHeight);
	}
}
