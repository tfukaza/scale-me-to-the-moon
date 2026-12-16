import { stampDeckTile } from '../../factory/deck-sprites';
import { alignedSpan } from '../../factory/pixel-density';
import type { Point } from '../../game/polyline';
import type { Pad } from './types';
import type { Board } from '../scene';

import { deckOrigin, groundOffset, halfTile, WorkshopCamera } from './workshop-camera';
export { deckOrigin, groundOffset };
/** Four native tiles per side. The center is four half-tile steps from each wall. */
export const nodeFootprint = { tiles: 4, halfWidth: 96, halfHeight: 56 } as const;
export const taskFootprint = { tiles: 2, halfWidth: 48, halfHeight: 28 } as const;

/** This is art selection only. Work and throughput always come from the
 * fitted machine, never the name, pose, or length of its fiber. */
export function buildingTiles(pad: Pad) {
	if (pad.templateDeck) return nodeFootprint.tiles;
	if (/^(Node\.js|Celery)( |$)/.test(pad.name)) return nodeFootprint.tiles;
	if (/^(Blender|FFmpeg)( |$)/.test(pad.name) && !pad.name.includes('+')) return taskFootprint.tiles;
	return 3;
}
// The two half-tile axes are (12, 7) and (-12, 7). Equal parity in
// projected space is what keeps a jack from landing a quarter tile off.
// Snap the whole footprint once, including its artwork and hit targets.
export function registerPads(board: Board, targets: readonly Point[], inset: number, bottom: number) {
	const { cx, cy } = deckOrigin(board);
	const baseline = cy + groundOffset;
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
		return { x: cx + halfTile.x * col, y: baseline + halfTile.y * row };
	});
}

// The live floor keeps its original crop and input coordinates. Only the
// static structure extends into the free space above and below the machines.
export function workshopDeck(
	surface: HTMLCanvasElement,
	tiles: HTMLImageElement,
	board: Board,
	anchors: readonly Point[],
	platforms: { has(i: number): boolean },
	runs: readonly Point[][],
	port?: {
		west: number;
		drop(ctx: CanvasRenderingContext2D, side: number, skirt: number, limit: number): void;
	},
	tasks?: ReadonlySet<number>,
) {
	const { w, h, compact } = board;
	const camera = new WorkshopCamera(board);
	const unit = Number(surface.dataset.unit);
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
	const ctx = surface.getContext('2d')!;
	ctx.imageSmoothingEnabled = false;
	const { cx, cy } = deckOrigin(board);
	let u0 = Infinity,
		v0 = Infinity,
		u1 = -Infinity,
		v1 = -Infinity;
	function include(x: number, y: number, reach: number) {
		const { u, v } = camera.onPlane({ x, y }, 0);
		u0 = Math.min(u0, Math.floor(u - reach));
		u1 = Math.max(u1, Math.ceil(u + reach));
		v0 = Math.min(v0, Math.floor(v - reach));
		v1 = Math.max(v1, Math.ceil(v + reach));
	}
	let opening = Infinity;
	for (let i = 0; i < anchors.length; i++) {
		const { x, y } = anchors[i];
		// Keep the launch plinth against the north-west edge, leaving
		// its two beams and turntable outboard of the last full tile.
		include(x, y - groundOffset, platforms.has(i) ? 2.75 : tasks?.has(i) ? 1.75 : port && i === 0 ? 1.5 : 2.5);
		if (port && y > anchors[0].y && x - (platforms.has(i) ? nodeFootprint.halfWidth : tasks?.has(i) ? taskFootprint.halfWidth : 72) < port.west) {
			// A nearer bank also needs a floor. End the drop in shadow
			// before reaching its first tile, even after moving the dock.
			opening = Math.min(opening, y - groundOffset - (platforms.has(i) ? nodeFootprint.halfHeight : tasks?.has(i) ? taskFootprint.halfHeight : 42) - 14);
		}
	}
	port?.drop(ctx, side, skirt, opening);
	for (const path of runs) for (const p of path) include(p.x, p.y, 1.1);

	// Stamp back to front. Only the exposed edges get a plated wall.
	const top = Math.ceil((-cy - skirt) / 14) - u0 - v0;
	const bottom = u1 + v1 - Math.floor((h + skirt - cy - 14) / 14);
	const west = compact ? 0 : v1 - u0 - Math.floor(cx / 24);
	const east = compact ? 0 : u1 - v0 - Math.floor((w - cx) / 24);
	// Truncate a wide diamond in whole groups of tiles. Two staggered
	// corners keep the wall on the tile axes at a constrained camera edge.
	function corner(x: number, y: number, depth: number) {
		// A long floor can lose whole rows to a two-step corner. When
		// cropping deeply, follow the screen edge one tile at a time.
		if (depth > 8) return x + y >= depth;
		return x >= depth || y >= depth || (x >= Math.ceil(depth / 2) && y >= Math.floor(depth / 2));
	}
	function contains(u: number, v: number) {
		// Leave a stepped opening for the suspended modem strands. Cut only
		// the exposed corner, never a tile under the next row of machines.
		if (port && cx + 24 * (u - v) - 24 < port.west && cy + 14 * (u + v) < opening) return false;
		const left = u - u0,
			right = u1 - u - 1,
			back = v - v0,
			front = v1 - v - 1;
		return (
			right >= 0 &&
			front >= 0 &&
			corner(left, back, top) &&
			corner(right, front, bottom) &&
			corner(left, front, west) &&
			corner(right, back, east)
		);
	}
	for (let u = u0; u < u1; u++) {
		for (let v = v0; v < v1; v++) {
			if (!contains(u, v)) continue;
			const x = cx + side + 24 * (u - v);
			if (x < -24 || x > surface.width + 24) continue;
			const y = cy + skirt + 14 * (u + v);
			const edge = Number(!contains(u + 1, v)) + 2 * Number(!contains(u, v + 1));
			stampDeckTile(ctx, tiles, u, v, edge, x, y);
		}
	}
}
