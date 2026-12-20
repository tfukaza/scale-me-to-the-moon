import { planDeck } from './deck-plan';
import { stampDeckTile } from '../../factory/deck-sprites';
import { alignedSpan } from '../../factory/pixel-density';
import type { Point } from '../../game/polyline';
import type { Pad } from './types';
import { padDef, padType } from './pad-type';
import type { Board } from '../scene';

import { deckOrigin, groundOffset, halfTile, placedAt, WorkshopCamera } from '$lib/render/workshop-camera';
export { groundOffset };
const stepX = 2 * halfTile.x;
const stepY = 2 * halfTile.y;
const origin = { u: 0, v: 0, z: 0 };

/** Contact shadow of a square or circular foot on the deck plane. A drum
 * inscribed in the square spans 1/√2 of its projected diagonal. */
export function contactShadow(c: CanvasRenderingContext2D, x: number, y: number, tiles = 1, round = false) {
	for (let edge = 3; edge >= 0; edge--) {
		c.fillStyle = edge === 0 ? '#09121dcc' : '#080f1b32';
		const h = Math.round(stepY * tiles * (round ? Math.SQRT1_2 : 1)) + edge;
		for (let j = -h; j <= h; j++) {
			const span = round ? Math.sqrt(h * h - j * j) : h - Math.abs(j);
			const w = Math.round(span * stepX / stepY);
			c.fillRect(x - w, y + j + 2, w * 2 + 1, 1);
		}
	}
}
/** Four native tiles per side. The center is four half-tile steps from each wall. */
export const nodeFootprint = { tiles: 4, halfWidth: 4 * stepX, halfHeight: 4 * stepY } as const;
export const taskFootprint = { tiles: 2, halfWidth: 2 * stepX, halfHeight: 2 * stepY } as const;

/** The one public ingress needs the west edge, even when a job source
 * or a workbench was placed first. Local-only layouts have no modem. */
export function modemPad(pads: readonly Pad[]) {
	return pads.findIndex(p => p.kind === 'client');
}

// A single instrument fits the same two-tile plinth as a task head.

/** This is art selection only. Work and throughput always come from the
 * fitted machine, never the name, pose, or length of its fiber. */
export function buildingTiles(pad: Pad) {
	const type = padType(pad);
	return platformDesks.has(type) ? nodeFootprint.tiles : plinths.has(type) ? padDef(pad).footprint.tiles : 3;
}
// This floor seats machines on the factory's desks, wider than the art's own base (the catalog footprint, which the
// live floor uses): a platform's desk is four tiles, a machine's three, and the modem, instruments and task heads keep
// their own plinth.
const platformDesks = new Set<string>(['nodejs', 'api-host', 'pod-template']);
const plinths = new Set<string>(['modem', 'cron', 'volume-bay', 'ffmpeg', 'blender', 'sqlite', 'terminal', 'otel']);
// The two half-tile axes are (12, 7) and (-12, 7). Equal parity in
// projected space is what keeps a jack from landing a quarter tile off.
// Snap the whole footprint once, including its artwork and hit targets.
export function registerPads(board: Board, targets: readonly Point[], inset: number, bottom: number) {
	const camera = new WorkshopCamera(board);
	const { x: cx, y: baseline } = camera.anchor(origin);
	return targets.map(({ x, y }) => {
		const margin = Math.min(inset, x, board.w - x);
		const left = Math.ceil((margin - cx) / halfTile.x);
		const right = Math.floor((board.w - margin - cx) / halfTile.x);
		const across = (x - cx) / halfTile.x;
		const down = (y - baseline) / halfTile.y;
		const limit = Math.floor((bottom - baseline) / halfTile.y);
		// A bank sharing one row must stay level. On a solitary mount
		// preserve the column instead, particularly on a narrow screen.
		const shared = targets.some((p) => p.y === y && p.x !== x);
		const parity = shared ? Math.abs(Math.min(limit, Math.round(down)) % 2) : 0;
		const step = shared ? 2 : 1;
		const lo = Math.ceil((left - parity) / step);
		const hi = Math.floor((right - parity) / step);
		const col = parity + step * Math.max(lo, Math.min(hi, Math.round((across - parity) / step)));
		const row = col % 2 + 2 * Math.min(Math.floor((limit - col % 2) / 2), Math.round((down - col % 2) / 2));
		return camera.anchor(placedAt(origin, { x: col, y: row }));
	});
}

// The live floor keeps its original crop and input coordinates. Only the
// static structure extends into the free space above and below the machines.
export function workshopDeck(
	surface: HTMLCanvasElement,
	tiles: HTMLImageElement,
	board: Board,
	{ camera, bases }: ReturnType<WorkshopCamera['register']>,
	runs: readonly Point[][],
	port?: {
		pad: number;
		west: number;
		limitDrop(limit: number): void;
	},
) {
	const { w, h, compact } = board;
	const { unit } = camera;
	// The stage is centred in a scroll area. Leave enough space for the
	// goal card and controls, then round down to the shared grid so the
	// extra rows of decoration cannot create a scrollbar of their own.
	const main = surface.closest('main')!;
	const available = (main.clientHeight - surface.parentElement!.offsetTop - 4) / unit - h;
	const room = (innerHeight - (compact ? 206 : 168)) / unit;
	const stride = alignedSpan(1, unit);
	const skirt = Math.max(0, Math.floor(Math.min((room - h) / 2, available) / stride)) * stride;
	const side = compact ? alignedSpan(22, unit) : 0;
	surface.width = w + 2 * side;
	surface.height = h + 2 * skirt;
	surface.style.width = surface.width * unit + 'px';
	surface.style.left = -side * unit + 'px';
	surface.style.height = surface.height * unit + 'px';
	surface.style.top = -skirt * unit + 'px';
	surface.style.maxHeight = '';
	paintDeck(surface.getContext('2d')!, tiles, board, { camera, bases }, runs, port, side, skirt);
}

export function paintDeck(
	ctx: CanvasRenderingContext2D, tiles: HTMLImageElement, board: Pick<Board, 'w' | 'h'>,
	{ camera, bases }: Pick<ReturnType<WorkshopCamera['register']>, 'camera' | 'bases'>,
	runs: readonly Point[][], port?: Parameters<typeof workshopDeck>[5], side = 0, skirt = 0,
) {
	ctx.imageSmoothingEnabled = false;
	const rows = planDeck(camera, bases, runs, board.w, port?.pad);
	// Resolve the drop against the first actual tile underneath the crane.
	// There is no screen-space cut into the floor behind the bearing.
	if (port) {
		let limit = Infinity;
		for (const [u, tiles] of rows) {
			const west = Math.ceil(u + (deckOrigin(board).cx - port.west) / stepX);
			for (const v of tiles) if (v >= west) limit = Math.min(limit, camera.pixel({ u, v, z: 0 }).y);
		}
		port.limitDrop(limit);
	}
	// Stamp back to front. Only an exposed outside face gets a wall.
	for (const u of [...rows.keys()].sort((a, b) => a - b)) {
		const tilesInRow = rows.get(u)!;
		const next = rows.get(u + 1);
		for (const v of [...tilesInRow].sort((a, b) => a - b)) {
			const { x, y } = camera.pixel({ u, v, z: 0 });
			const edge = Number(!next?.has(v)) + 2 * Number(!tilesInRow.has(v + 1));
			stampDeckTile(ctx, tiles, u, v, edge, x + side, y + skirt);
		}
	}
}
