import { stampDeckTile } from './deck-sprites';
import type { Point } from '$lib/game/polyline';
import { project, unproject, rimEdge, rimSides } from './isometric';
import { fiberMount, machineRadius, tileSize, type deckBounds } from './topology';
import { pixelLine } from './pixel-line';
import type { ViewFrame } from './pixel-camera';

type Context = CanvasRenderingContext2D;
export type Deck = ReturnType<typeof deckBounds>;
const plate = ['#374655', '#374656', '#354353', '#394858', '#374457'];
const fiber = project(fiberMount);

export function pixelPath(
	ctx: Context,
	points: readonly Point[],
	color: string,
	width: number,
	dash = 0,
) {
	ctx.fillStyle = color;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1],
			b = points[i];
		pixelLine(ctx, a.x, a.y, b.x, b.y, width, dash);
	}
}

// Fill isometric faces as horizontal runs. Neighboring plates share rounded vertices.
function face(ctx: Context, points: Point[], color: string) {
	const ys = points.map((p) => p.y);
	ctx.fillStyle = color;
	for (let y = Math.ceil(Math.min(...ys)); y <= Math.max(...ys); y++) {
		let left = Infinity,
			right = -Infinity;
		for (let i = 0; i < points.length; i++) {
			const a = points[i],
				b = points[(i + 1) % points.length];
			if (y < Math.min(a.y, b.y) || y >= Math.max(a.y, b.y)) continue;
			const x = a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y);
			left = Math.min(left, x);
			right = Math.max(right, x);
		}
		if (right >= left)
			ctx.fillRect(Math.round(left), y, Math.round(right) - Math.round(left) + 1, 1);
	}
}

// A reusable native-resolution mounting plate. Its four corners sit on tile intersections.
export function mountingPlate(radius: number, halfHeight = radius) {
	const corners = rimSides.map(side => rimEdge(radius, side, halfHeight));
	const left = Math.min(...corners.flat().map(p => p.x));
	const top = Math.min(...corners.flat().map(p => p.y));
	const canvas = document.createElement('canvas');
	canvas.width = 1 - 2 * left;
	canvas.height = 1 - 2 * top;
	const ctx = canvas.getContext('2d')!;
	ctx.translate(-left, -top);
	const [east, south] = corners[0], [west] = corners[1], [north] = corners[2];
	face(ctx, [north, east, south, west], '#43514f');
	for (let i = 0; i < corners.length; i++) {
		const [a, b] = corners[i];
		pixelPath(ctx, [a, b], i < 2 ? '#839082' : '#63736a', 1);
		const inset = rimEdge(radius - 4, rimSides[i], halfHeight - 4);
		pixelPath(ctx, inset, '#344341', 1);
		if (radius === machineRadius && halfHeight === radius) {
			for (const t of [1/6, 1/2, 5/6]) {
				const x = Math.round(a.x + (b.x - a.x) * t);
				const y = Math.round(a.y + (b.y - a.y) * t);
				ctx.fillStyle = '#a5ac96';
				ctx.fillRect(x - 1, y, 3, 1);
			}
		}
	}
	return { canvas, left, top, edges: corners };
}

export function rim(ctx: Context, a: Point, b: Point, dark: boolean, view: ViewFrame) {
	const start = Math.max(Math.round(a.x), view.left);
	const stop = Math.min(Math.round(b.x), view.left + view.width);
	for (let x = start; x <= stop; x++) {
		const y = Math.round(a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x));
		const t = (x - Math.round(a.x)) % 45;
		ctx.fillStyle = dark ? '#2e4042' : '#415151';
		ctx.fillRect(x, y, 1, 24);
		ctx.fillStyle = '#233238';
		ctx.fillRect(x, y + 20, 1, 4);
		if (t < 2) ctx.fillRect(x, y + 3, 1, 17);
		ctx.fillStyle = dark ? '#596861' : '#758173';
		ctx.fillRect(x, y + 2, 1, 2);
		ctx.fillRect(x, y + 18, 1, 1);
		if (t > 8 && t < 31) {
			ctx.fillStyle = '#27393b';
			ctx.fillRect(x, y + 8, 1, 2);
			ctx.fillRect(x, y + 12, 1, 2);
		}
		if (t === 4 || t === 5) {
			ctx.fillStyle = '#98a28e';
			ctx.fillRect(x, y + 7, 1, 2);
		}
		if (t >= 36 && t < 40) {
			ctx.fillStyle = '#c3a375';
			ctx.fillRect(x, y + 10, 1, 2);
		}
	}
}

// Keep the descent on the world Z axis; clipping changes only the visible length.
// Native offsets come from the handoff anchor in tools/art/earth_fiber.py.
export function earthFiber(
	ctx: Context,
	view: ViewFrame,
	head: HTMLImageElement,
	tail: HTMLImageElement,
	anchor = fiber,
) {
	const x = Math.round(anchor.x) - 160,
		y = Math.round(anchor.y) - 84;
	ctx.drawImage(head, x, y);
	const start = y + head.height;
	const first = Math.max(0, Math.floor((view.top - start) / tail.height));
	for (let top = start + first * tail.height; top < view.top + view.height; top += tail.height) {
		ctx.drawImage(tail, x + 12, top);
	}
}

export function drawDeck(ctx: Context, deck: Deck, view: ViewFrame, tiles?: HTMLImageElement) {
	const yEnd = deck.y + deck.height;
	const front = project({ x: deck.x+deck.width, y: yEnd });
	rim(ctx, project({ x: deck.x, y: yEnd }), front, false, view);
	rim(ctx, front, project({ x: deck.x+deck.width, y: deck.y }), true, view);
	// A continuous opaque slab also covers the Earth tether at overview zoom, where native
	// pixel runs are smaller than one display pixel and individually anti-aliased.
	const top=project(deck), east=project({x:deck.x+deck.width,y:deck.y}), west=project({x:deck.x,y:yEnd});
	ctx.beginPath();ctx.moveTo(top.x,top.y);ctx.lineTo(east.x,east.y);ctx.lineTo(front.x,front.y);ctx.lineTo(west.x,west.y);
	ctx.closePath();ctx.fillStyle=plate[0];ctx.fill();
	const first = unproject({ x: view.left, y: view.top }).x;
	const last = unproject({ x: view.left + view.width, y: view.top + view.height }).x;
	for (
		let x = Math.max(deck.x, deck.x + Math.floor((first - deck.x) / tileSize) * tileSize - tileSize);
		x < Math.min(deck.x+deck.width, last + tileSize);
		x += tileSize
	) {
		for (let y = deck.y; y < yEnd; y += tileSize) {
			const u = Math.min(x + tileSize, deck.x+deck.width),
				v = Math.min(y + tileSize, yEnd);
			const a = project({ x, y }),
				b = project({ x: u, y }),
				c = project({ x: u, y: v }),
				d = project({ x, y: v });
			if (tiles && u-x === tileSize && v-y === tileSize) {
				const edge = Number(u === deck.x+deck.width) + 2 * Number(v === yEnd);
				stampDeckTile(ctx, tiles, (x - deck.x) / tileSize, (y - deck.y) / tileSize, edge, a.x, a.y);
				continue;
			}
			const seed = Math.floor(x / tileSize) * 7 + Math.round((y - deck.y) / tileSize) * 3;
			face(ctx, [a, b, c, d], plate[((seed % plate.length) + plate.length) % plate.length]);
			pixelPath(ctx, [b, c, d], '#424f4d', 1);
			if (v - y < 8 || u - x < 8) continue;
			const bolt = project({ x: x + 4, y: y + 4 });
			ctx.fillStyle = '#384846';
			ctx.fillRect(Math.round(bolt.x), Math.round(bolt.y) + 1, 2, 2);
			ctx.fillStyle = '#879183';
			ctx.fillRect(Math.round(bolt.x), Math.round(bolt.y), 2, 1);
			for (let i = 8; i < u - x - 2; i += 4) {
				const lip = project({ x: x + i, y: y + 2 });
				ctx.fillStyle = '#68766b';
				ctx.fillRect(Math.round(lip.x), Math.round(lip.y), 2, 1);
			}
		}
	}
}
