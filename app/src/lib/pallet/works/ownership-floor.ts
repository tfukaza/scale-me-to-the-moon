import { position } from '../../game/resources/ownership';
import type { Point } from '../../game/polyline';
import castings from './owner-map.json';
import { WorkshopCamera, atOffset, type WorldPoint } from '$lib/render/workshop-camera';
import type { OwnershipReplay } from './ownership-board';
import type { Playback } from './playback';
import type { Socket } from './types';

export const markerArt = '/machines/owner-map.png';
export interface Move { slot: number; pin: number }
export interface RingFocus { drag?: Move; key?: string }

export function ownerStations(play: Playback) {
	if (!play.migration) return;
	const { sockets } = play.shift.card;
	const arcs: number[] = [];
	const commands: Partial<Record<Exclude<Socket['ownerControl'], number | undefined>, number>> = {};
	for (const [index, socket] of sockets.entries()) {
		const control = socket.ownerControl;
		if (typeof control === 'number') arcs[control] = index;
		else if (control) commands[control] = index;
	}
	return {
		arcs, commands, router: sockets[arcs[0]].pad,
		source: play.stations.findIndex(s => s.diskBank && !s.diskBank.destination),
		destination: play.stations.findIndex(s => s.diskBank?.destination),
	};
}
export type OwnerStations = NonNullable<ReturnType<typeof ownerStations>>;

// Register the existing address rail locally, then bolt it to the router's
// actual foundation. The offscreen buffer contains only the fixed track.
const mapSize = { w: 336, h: 224 };
const camera = new WorkshopCamera(mapSize);
const center = { u: 0, v: 0, z: 0 };
const corners = [
	{ u: -3, v: -3 }, { u: 3, v: -3 }, { u: 3, v: 3 }, { u: -3, v: 3 },
];

/** One turn is a clockwise circuit. The projected rail, pointer drag and
 * position of each blueprint all use this same address on the deck. */
function point(turn: number) {
	const side = turn * 4;
	const index = Math.floor(side);
	const a = corners[index % 4], b = corners[(index + 1) % 4];
	return {
		u: a.u + (b.u - a.u) * (side - index),
		v: a.v + (b.v - a.v) * (side - index),
		z: center.z,
	};
}

function placeOnRing(turn: number) {
	return camera.pixel(point(turn));
}

export function ringContact(camera: WorkshopCamera, base: WorldPoint, turn: number) {
	const p = point(turn);
	return camera.pixel(atOffset(base, p.u, p.v, 0));
}

export function markerPin(unit: number, e: PointerEvent, i: number, board: OwnershipReplay, held: Point) {
	const contact = placeOnRing((i + board.fractions[i]) / board.fractions.length);
	const { u, v } = camera.onPlane({
		x: contact.x + (e.clientX - held.x) / unit,
		y: contact.y + (e.clientY - held.y) / unit,
	}, center.z);
	let best = 0, distance = Infinity;
	board.stops.forEach((cut, pin) => {
		const p = point((i + cut) / board.fractions.length);
		const d = Math.hypot(u - p.u, v - p.v);
		if (d < distance) {
			best = pin;
			distance = d;
		}
	});
	return best;
}

type Pen = CanvasRenderingContext2D;
function mounted(ctx: Pen, posts: HTMLImageElement, frame: readonly number[], x: number, y: number) {
	const [u, v, w, h, dx, dy] = frame;
	ctx.drawImage(posts, u, v, w, h, x + dx, y + dy, w, h);
}

function rail(ctx: Pen, start: number, end: number, width: number, color: string) {
	const a = placeOnRing(start), b = placeOnRing(end);
	const dx = b.x - a.x, dy = b.y - a.y;
	const size = Math.max(1, Math.abs(dx), Math.abs(dy));
	ctx.fillStyle = color;
	for (let i = 0; i <= size; i++)
		ctx.fillRect(Math.round(a.x + i * dx / size) - width, Math.round(a.y + i * dy / size) - width, width * 2 + 1, width * 2 + 1);
}

function registerRail(posts: HTMLImageElement, board: OwnershipReplay, drag?: Move) {
	const layer = document.createElement('canvas');
	layer.width = mapSize.w;
	layer.height = mapSize.h;
	const base = layer.getContext('2d')!;
	const count = board.fractions.length;
	const disk = camera.pixel(center);
	const hardware = document.createElement('canvas');
	hardware.width = mapSize.w;
	hardware.height = mapSize.h;
	const ctx = hardware.getContext('2d')!;
	// Original disk i is at the far end of its arc. A deployed lever
	// intercepts only the prefix between the previous corner and the cut.
	const cuts = board.fractions.map((cut, slot) => drag?.slot === slot ? board.stops[drag.pin] : cut);
	const pins = cuts.map((cut, slot) => {
		const from = slot / count, to = (slot + 1) / count, stop = (slot + cut) / count;
		const chosen = slot === drag?.slot;
		rail(base, from, to, 4, '#101b25');
		rail(base, from, to, 2, '#345261');
		rail(base, from, to, 1, chosen ? '#adf9ff' : '#73b9cb');
		if (cut) {
			rail(base, from, stop, 3, '#884324');
			rail(base, from, stop, 1, chosen ? '#fff099' : '#ffc277');
		}
		for (const f of board.stops) {
			if (!f || f === cut) continue;
			const p = placeOnRing((slot + f) / count);
			mounted(ctx, posts, castings.stop[0], p.x, p.y);
		}
		for (const f of [0.11, 0.41, 0.72]) {
			const turn = (slot + f) / count;
			const p = placeOnRing(turn);
			mounted(ctx, posts, castings.tooth[Math.floor(4 * turn)], p.x, p.y);
		}
		return { id: slot, at: point(stop), footprint: { width: 0.4, depth: 0.4 }, active: cut > 0 };
	});
	// The small punched notches represent actual addresses. Several keys
	// may share an art pixel. Delivery dots use the same registration.
	const addresses = new Map<string, Point>();
	for (const key of board.keys) {
		const p = placeOnRing(position(key));
		addresses.set(key, p);
		base.fillStyle = '#8596a3';
		base.fillRect(p.x, p.y + (p.y > disk.y ? 5 : -5), 1, 1);
	}
	for (let i = 0; i < count; i++) {
		const p = placeOnRing(i / count);
		mounted(ctx, posts, castings.marker[cuts[i] ? 0 : 2], p.x, p.y);
	}
	for (const { part, anchor } of camera.sprites(pins)) {
		if (part.active) mounted(ctx, posts, castings.marker[1], anchor.x, anchor.y);
	}
	return { layer, hardware, addresses };
}

/** This is a routing control. Only the actual storage banks contain
 * drives and only the real cables carry requests and replies. */
export function registeredRail(posts: HTMLImageElement, station: Point, board: OwnershipReplay) {
	let preview: Move | undefined;
	let track = registerRail(posts, board);
	const x = station.x - mapSize.w / 2, y = station.y - mapSize.h / 2;
	const transfers = board.live?.transfers.map(t => ({ end: t.end, p: placeOnRing(t.stamp) }));
	return (pen: Pen, now: number, focus?: RingFocus) => {
		if (preview !== focus?.drag) {
			preview = focus?.drag;
			track = registerRail(posts, board, preview);
		}
		pen.drawImage(track.layer, x, y);
		if (transfers && !preview) {
			pen.fillStyle = '#a4ffcb';
			for (const { end, p } of transfers) {
				if (end > now) break;
				pen.fillRect(x + p.x - 1, y + p.y - 1, 3, 3);
			}
		}
		pen.drawImage(track.hardware, x, y);
		const p = focus?.key && track.addresses.get(focus.key);
		if (p) locator(pen, x + p.x, y + p.y);
	};
}

// A brass sight around the request's exact hash. Leave the coloured
// track visible between the two jaws, including on a marker boundary.
function locator(ctx: Pen, centerX: number, centerY: number) {
	for (let side = -1; side <= 1; side += 2) {
		const x = centerX + 9 * side;
		ctx.fillStyle = '#18212a';
		ctx.fillRect(x - 2, centerY - 6, 5, 13);
		ctx.fillStyle = '#ffdf74';
		ctx.fillRect(x - 1, centerY - 5, 3, 11);
		for (let i = -1; i <= 1; i += 2) ctx.fillRect(x - side * 3 - 2, centerY + i * 5 - 1, 5, 2);
	}
}
