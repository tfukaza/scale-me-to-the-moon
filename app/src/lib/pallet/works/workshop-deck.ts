import { stampDeckTile } from '../../factory/deck-sprites';
import { alignedSpan } from '../../factory/pixel-density';
import type { Point } from '../../game/polyline';
import type { Board } from '../scene';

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
		drop(ctx: CanvasRenderingContext2D, side: number, skirt: number): void;
	},
) {
	const { w, h, compact } = board;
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
	port?.drop(ctx, side, skirt);
	const cx = Math.round(w / 2);
	const cy = Math.round(h / 2);
	let u0 = Infinity,
		v0 = Infinity,
		u1 = -Infinity,
		v1 = -Infinity;
	function include(x: number, y: number, reach: number) {
		const u = (x - cx) / 48 + (y - cy) / 28;
		const v = (cx - x) / 48 + (y - cy) / 28;
		u0 = Math.min(u0, Math.floor(u - reach));
		u1 = Math.max(u1, Math.ceil(u + reach));
		v0 = Math.min(v0, Math.floor(v - reach));
		v1 = Math.max(v1, Math.ceil(v + reach));
	}
	for (let i = 0; i < anchors.length; i++) {
		const { x, y } = anchors[i];
		include(x, y - 8, platforms.has(i) ? 3.25 : 2.5);
	}
	for (const path of runs) for (const p of path) include(p.x, p.y, 1.1);

	// Stamp back to front. Only the exposed edges get a plated wall.
	const top = Math.ceil((-cy - skirt) / 14) - u0 - v0;
	const bottom = u1 + v1 - Math.floor((h + skirt - cy - 14) / 14);
	const west = compact ? 0 : v1 - u0 - Math.floor(cx / 24);
	const east = compact ? 0 : u1 - v0 - Math.floor((w - cx) / 24);
	// Truncate a wide diamond in whole groups of tiles. Two staggered
	// corners keep the wall on the tile axes at a constrained camera edge.
	function corner(x: number, y: number, depth: number) {
		return x >= depth || y >= depth || (x >= Math.ceil(depth / 2) && y >= Math.floor(depth / 2));
	}
	function contains(u: number, v: number) {
		// Leave a stepped opening for the suspended modem strands. Cut only
		// the exposed corner, never a tile under the next row of machines.
		if (port && cx + 24 * (u - v) - 24 < port.west && cy + 14 * (u + v) < anchors[0].y + 98) return false;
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
