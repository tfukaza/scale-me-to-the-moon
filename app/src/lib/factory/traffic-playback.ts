import type { PacketKind, TrafficLeg, TrafficStay, TrafficView } from '../game/traffic';
import { floorAspectRatio } from './isometric';

/**
 * Plays the simulation's traffic record back on the floor. Every streak and dot is a real packet:
 * - a leg (a cable crossing) is a short streak running along the cable, like light in a fiber;
 * - a stay (time at a machine) is a dot beside that machine for exactly as long as the packet waits and is served.
 * Cables are near-instant and machines are slow, so most of what the player sees is dots gathering at machines.
 *
 * Pure: it reads the record and the playhead and calls a painter. It never changes simulation state.
 */
export interface PlaybackRoute {
	readonly id: string;
	readonly pts: readonly { readonly x: number; readonly y: number }[];
	readonly length: number;
	readonly down: boolean;
}
export interface PlaybackNode {
	readonly id: string;
	readonly x: number;
	readonly y: number;
}
export interface PlaybackFrame {
	readonly routes: readonly PlaybackRoute[];
	readonly nodes: readonly PlaybackNode[];
	readonly traffic?: TrafficView;
	/** Simulated ms shown now. */
	readonly playhead: number;
	/** Simulated ms shown at the previous frame. Packets that came and went in between still register. */
	readonly previous: number;
	readonly scale: number;
	/** Reduced motion: dots at machines only. */
	readonly still?: boolean;
	/** Machines whose limits the floor draws as rows of slots. Their packets fill the slots instead of a dot row. */
	readonly slots?: (id: string) => readonly SlotRow[] | undefined;
}
/**
 * A machine's limit drawn as `capacity` outlines that its packets fill, such as a send buffer or a server's admission
 * slots. The first `serviceSlots` are where packets are served (the link's wire, the server's threads) and are drawn
 * brighter; the rest hold packets waiting their turn.
 */
export interface SlotRow {
	readonly label: string;
	readonly capacity: number;
	readonly serviceSlots: number;
}
export type SlotState = 'empty' | 'service' | 'waiting' | 'serving';
export type DotStyle = 'request' | 'reply' | 'waiting' | 'rejected' | 'background';
export interface StreakStyle {
	readonly reply: boolean;
	readonly lost: boolean;
	readonly kind: PacketKind;
	/** 0–1. Merged streaks of many fast packets are brighter. */
	readonly alpha: number;
}
export interface TrafficPainter {
	/** A streak through the first `count` points of `points`, tail first. The array is reused: copy to keep. */
	streak(points: readonly { x: number; y: number }[], count: number, style: StreakStyle): void;
	dot(x: number, y: number, style: DotStyle): void;
	/** More packets at a machine than its row of dots can show. */
	more(x: number, y: number, count: number): void;
	/** One slot of a machine's limit, empty or holding a packet. */
	slot?(x: number, y: number, state: SlotState): void;
}

/** How much of a cable a streak's tail covers. */
const tailShare = 0.45;
/** A rejected packet flashes red for at least this long, in simulated ms. */
const rejectFlashMs = 24;
/** Dots shown beside one machine before the rest are counted. */
export const dotsPerMachine = 8;
/** Slots drawn in one row before the rest are counted. */
export const slotsPerRow = 16;

interface Occupants {
	serving: number;
	waiting: number;
	rejected: number;
	passed: number;
	reply: boolean;
}

export class TrafficPlayback {
	private routes = new Map<string, PlaybackRoute>();
	private routeList?: readonly PlaybackRoute[];
	private nodes = new Map<string, PlaybackNode>();
	private nodeList?: readonly PlaybackNode[];
	private readonly points = Array.from({ length: 64 }, () => ({ x: 0, y: 0 }));
	private readonly crossed = new Map<string, number>();
	private readonly crossedBack = new Map<string, number>();
	private readonly occupants = new Map<string, Occupants>();
	private readonly spare: Occupants[] = [];

	paint(f: PlaybackFrame, painter: TrafficPainter) {
		const view = f.traffic;
		if (!view) return;
		this.index(f);
		const now = f.playhead, previous = Math.min(f.previous, now);
		if (!f.still) this.paintLegs(view.legs, now, previous, f.scale, painter);
		this.paintStays(view.stays, now, previous, f.scale, painter, f.slots);
	}

	/** Machines with a packet on them or arriving or leaving at `at`. For the floor's busy animation. */
	static busy(view: TrafficView | undefined, at: number, windowMs: number, into: Set<string>) {
		into.clear();
		if (!view) return into;
		for (const stay of view.stays) if (stay.arrive <= at && stay.end >= at - windowMs) into.add(stay.node);
		for (const leg of view.legs) if (leg.t0 <= at && leg.t1 >= at - windowMs) {
			into.add(leg.from);
			into.add(leg.to);
		}
		return into;
	}

	private index(f: PlaybackFrame) {
		if (this.routeList !== f.routes) {
			this.routeList = f.routes;
			this.routes.clear();
			for (const route of f.routes) this.routes.set(route.id, route);
		}
		if (this.nodeList !== f.nodes) {
			this.nodeList = f.nodes;
			this.nodes.clear();
			for (const node of f.nodes) this.nodes.set(node.id, node);
		}
	}

	private paintLegs(legs: readonly TrafficLeg[], now: number, previous: number, scale: number, painter: TrafficPainter) {
		const crossed = this.crossed, back = this.crossedBack;
		crossed.clear();
		back.clear();
		for (const leg of legs) {
			if (leg.t0 > now) continue;
			const route = this.routes.get(leg.cable);
			if (!route || route.down || route.length <= 0) continue;
			const length = route.length;
			const tail = Math.max(16, Math.min(120, length * tailShare));
			const duration = leg.t1 - leg.t0;
			// The tail keeps running after the head arrives, until it too reaches the far end.
			const fade = duration > 0 ? duration * tail / length : 0;
			if (duration > 0 && now <= leg.t1 + fade) {
				const head = length * (now - leg.t0) / duration;
				this.streak(route, Math.max(0, head - tail), Math.min(length, head), leg, 1, scale, painter);
			} else if (leg.t1 + fade > previous && leg.t1 <= now) {
				// Crossed entirely between two frames, as at high speed: merge into one streak per cable.
				const counts = leg.reply ? back : crossed;
				counts.set(leg.cable, (counts.get(leg.cable) ?? 0) + 1);
			}
		}
		for (const [counts, reply] of [[crossed, false], [back, true]] as const)
			for (const [cable, count] of counts) {
				const route = this.routes.get(cable)!;
				this.streak(route, 0, route.length, { reply, lost: false, kind: 'read' }, Math.min(0.9, 0.25 + count * 0.08), scale, painter);
			}
	}

	private streak(route: PlaybackRoute, from: number, to: number, leg: Pick<TrafficLeg, 'reply' | 'lost' | 'kind'>,
		alpha: number, scale: number, painter: TrafficPainter) {
		if (to <= from) return;
		const length = route.length;
		// Replies run from the cable's far end back to its start.
		const start = leg.reply ? length - to : from, end = leg.reply ? length - from : to;
		const count = this.trace(route, start, end, Math.max(3, 3.6 / scale) * (leg.reply ? 1 : -1));
		if (count < 2) return;
		if (leg.reply) this.points.length >= count && reverse(this.points, count);
		painter.streak(this.points, count, { reply: leg.reply, lost: leg.lost, kind: leg.kind, alpha });
	}

	/** Writes the points of the cable between distances `from` and `to`, shifted into its lane. */
	private trace(route: PlaybackRoute, from: number, to: number, offset: number) {
		const pts = route.pts;
		let walked = 0, count = 0;
		for (let i = 1; i < pts.length && count < this.points.length; i++) {
			const a = pts[i - 1], b = pts[i];
			const dx = b.x - a.x, dy = b.y - a.y;
			const segment = Math.abs(dx) + Math.abs(dy);
			if (!segment) continue;
			const next = walked + segment;
			if (next >= from && walked <= to) {
				const lane = offset / Math.hypot(dx, dy);
				const s0 = Math.max(0, from - walked) / segment, s1 = Math.min(segment, to - walked) / segment;
				if (!count) this.point(count++, a.x + dx * s0 - dy * lane, a.y + dy * s0 + dx * lane);
				this.point(count++, a.x + dx * s1 - dy * lane, a.y + dy * s1 + dx * lane);
			}
			walked = next;
			if (walked > to) break;
		}
		return count;
	}

	private point(i: number, x: number, y: number) {
		const p = this.points[i];
		p.x = x;
		p.y = y;
	}

	private paintStays(stays: readonly TrafficStay[], now: number, previous: number, scale: number, painter: TrafficPainter,
		slots?: PlaybackFrame['slots']) {
		const occupants = this.occupants;
		for (const o of occupants.values()) this.spare.push(o);
		occupants.clear();
		for (const stay of stays) {
			if (stay.arrive > now) continue;
			if (stay.rejected) {
				if (stay.arrive > previous - rejectFlashMs) this.occupant(stay.node).rejected++;
				continue;
			}
			if (stay.end > now) {
				const waiting = stay.start > now;
				const o = this.occupant(waiting && stay.waitsAt ? stay.waitsAt : stay.node);
				if (waiting) o.waiting++;
				else o.serving++;
			} else if (stay.end > previous) this.occupant(stay.node).passed++;
		}
		const size = dotSize(scale), step = size + Math.max(1, Math.round(2 / scale));
		if (slots && painter.slot) this.paintSlots(slots, step, painter);
		for (const [id, o] of occupants) {
			const node = this.nodes.get(id);
			if (!node || (painter.slot && slots?.(id)?.length)) continue;
			// A packet that came and went between frames still blinks once at its machine.
			const serving = o.serving || (o.waiting || o.rejected ? 0 : Math.min(1, o.passed));
			const total = serving + o.waiting + o.rejected;
			const shown = Math.min(total, dotsPerMachine);
			const left = node.x - ((shown - 1) * step) / 2, y = node.y + 34;
			let i = 0;
			for (let n = 0; n < o.rejected && i < shown; n++) painter.dot(left + step * i++, y, 'rejected');
			for (let n = 0; n < serving && i < shown; n++) painter.dot(left + step * i++, y, 'request');
			for (let n = 0; n < o.waiting && i < shown; n++) painter.dot(left + step * i++, y, 'waiting');
			if (total > shown) painter.more(left + step * shown, y, total - shown);
		}
	}

	/**
	 * Rows of slot outlines under each machine that reports limits. Served packets fill the service slots at the left,
	 * waiting packets the slots after them. A packet refused because the row is full flashes red just past its end.
	 */
	private paintSlots(slots: NonNullable<PlaybackFrame['slots']>, step: number, painter: TrafficPainter) {
		const slot = painter.slot!;
		for (const node of this.nodes.values()) {
			const rows = slots(node.id);
			if (!rows?.length) continue;
			const o = this.occupants.get(node.id);
			const serving = o?.serving ?? 0, waiting = o?.waiting ?? 0;
			rows.forEach((row, r) => {
				const shown = Math.min(row.capacity, slotsPerRow);
				const left = node.x - ((shown - 1) * step) / 2, y = node.y + 34 + r * (step + 2);
				const service = Math.min(row.capacity, row.serviceSlots), busy = Math.min(service, serving);
				const queued = Math.min(row.capacity - service, waiting);
				for (let i = 0; i < shown; i++)
					slot(left + step * i, y, i < busy ? 'serving' : i < service ? 'service' : i < service + queued ? 'waiting' : 'empty');
				if (row.capacity > shown) painter.more(left + step * shown, y, row.capacity - shown);
				else if (!r && o?.rejected) painter.dot(left + step * shown, y, 'rejected');
			});
		}
	}

	private occupant(node: string) {
		let o = this.occupants.get(node);
		if (!o) {
			o = this.spare.pop() ?? { serving: 0, waiting: 0, rejected: 0, passed: 0, reply: false };
			o.serving = o.waiting = o.rejected = o.passed = 0;
			this.occupants.set(node, o);
		}
		return o;
	}
}

function reverse(points: { x: number; y: number }[], count: number) {
	for (let i = 0, j = count - 1; i < j; i++, j--) {
		const t = points[i];
		points[i] = points[j];
		points[j] = t;
	}
}

/** A dot's world diameter: ten units, plus two screen pixels so it stays visible in the overview. */
export function dotSize(zoom: number) {
	return Math.round(10 + 2 / zoom);
}

const stampSize = 13;
const stampColors: Record<DotStyle, { fill: string; core: string }> = {
	request: { fill: '#a2ff73', core: '#edffcd' },
	reply: { fill: '#69d6ff', core: '#225773' },
	waiting: { fill: '#5f8f4a', core: '#9fc58a' },
	rejected: { fill: '#ff6b5b', core: '#ffd2c9' },
	background: { fill: '#8fa3b8', core: '#d5dee8' },
};
/** Streak colours, by direction. */
export const streakColors = { request: 0xa2ff73, reply: 0x69d6ff, lost: 0xff6b5b, background: 0x8fa3b8 } as const;

/** A crisp isometric dot for one packet style. */
export function packetStamp(style: DotStyle) {
	const stamp = document.createElement('canvas');
	stamp.width = stampSize;
	stamp.height = Math.round(stampSize * floorAspectRatio);
	const ctx = stamp.getContext('2d')!;
	const ink = '#102a31', color = stampColors[style];
	for (let y = 0; y < stamp.height; y++)
		for (let x = 0; x < stamp.width; x++) {
			const dx = x - (stamp.width - 1) / 2;
			const dy = (y - (stamp.height - 1) / 2) / floorAspectRatio;
			const r = dx * dx + dy * dy;
			if (r > 39) continue;
			ctx.fillStyle = r > 23 ? ink : color.fill;
			if (r < 4) ctx.fillStyle = color.core;
			ctx.fillRect(x, y, 1, 1);
		}
	return stamp;
}
export const dotStyles: readonly DotStyle[] = ['request', 'reply', 'waiting', 'rejected', 'background'];

/** 3×5 pixel digits for the count chip beside a crowded machine. */
const digits = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
	'111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
/** Paints `+count` in pixel digits starting at (`x`, `y`), each pixel `size` world units. Returns its width. */
export function pixelCount(sink: Pick<CanvasRenderingContext2D, 'fillRect'>, count: number, x: number, y: number, size: number) {
	const text = String(Math.min(count, 999));
	sink.fillRect(x, y + 2 * size, 3 * size, size);
	sink.fillRect(x + size, y + size, size, 3 * size);
	let left = x + 4 * size;
	for (const char of text) {
		const bits = digits[char.charCodeAt(0) - 48];
		for (let i = 0; i < 15; i++) if (bits[i] === '1') sink.fillRect(left + (i % 3) * size, y + Math.floor(i / 3) * size, size, size);
		left += 4 * size;
	}
	return left - x - size;
}

/** The ink of an empty slot: dim, so filled slots stand out. Service slots (a wire, a thread) are brighter. */
export const slotOutlineColor = 0x6f8f7a;
export const serviceSlotColor = 0xc9e8b4;
/** An empty slot: a hollow pixel ring the size of a packet dot, centred on (`x`, `y`). */
export function slotOutline(sink: Pick<CanvasRenderingContext2D, 'fillRect'>, x: number, y: number, diameter: number) {
	const w = Math.max(4, diameter - 2), h = Math.max(3, Math.round(w * floorAspectRatio));
	const left = Math.round(x - w / 2), top = Math.round(y - h / 2), line = Math.max(1, Math.round(diameter / 10));
	sink.fillRect(left, top, w, line);
	sink.fillRect(left, top + h - line, w, line);
	sink.fillRect(left, top, line, h);
	sink.fillRect(left + w - line, top, line, h);
}
