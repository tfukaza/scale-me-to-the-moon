import { mastY } from './yard-atlas';
import { cableSheet } from './ethernet-jack';
import { RadioLayer } from './radio-layer';
import poses from './receiver.json';
import { lifeUrl } from './life';
import { concreteSheet, paintSheet, paintRows, paintCell, glyphs, glyphY, hatch } from './yard-paint';
import { deckTileSheet, deckVariant } from './deck-sprites';
import { deskModem, modemArt } from './desk-modem';
import {
	type Cell,
	type HostPlan
} from '../game/infrastructure/plan';
const sceneWidth = 624,
	sceneHeight = 436;
// Leave the full crane sweep above the landing. This is the same origin
// for hit testing, radio masts, equipment, cables and the deck.
const deckLeft = 278, deckTop = 80;
export function screen(x: number, y: number) {
	return { x: deckLeft + Math.round((x - y) * 24), y: deckTop + Math.round((x + y) * 14) };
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
const amber = '#f6bf6a',
	mint = '#99e2ac',
	coral = '#ff8a80';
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
function bearing(p: Cell, target: Cell, mastRise = 36) {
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

// Cache the painted boundaries and stencils between changes to allocations.
// Only remembers sprites long enough to finish an edit or release. Scheduling,
// boot times and identities come from InfrastructureFrame.
