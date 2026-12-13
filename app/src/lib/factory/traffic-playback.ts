import type { PacketKind, TrafficLeg, TrafficStay, TrafficView } from '../game/traffic';
import { floorAspectRatio } from './isometric';

/**
 * Plays the simulation's traffic record back on the floor. Every dot is a real packet:
 * - a leg (a cable crossing) is a dot travelling along the cable from the sending end to the receiving end;
 * - a stay (time at a machine) is a dot beside that machine for exactly as long as the packet waits and is served.
 * A crossing too quick to see is stretched to a visible minimum, and the packet's dot at the machine appears when
 * the travelling dot lands. A cable too busy to show every packet thins its dots and glows dimly instead.
 *
 * It reads the record and the playhead and calls a painter. It never changes simulation state. The only thing it
 * remembers between frames is how fast simulated time is playing, which sets the stretch and the glow.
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
	/** Real time of this frame in ms. Defaults to `performance.now()`; tests pass their own. */
	readonly realNow?: number;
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
	/** 0–1. A busier cable glows a little brighter, but never brightly. */
	readonly alpha: number;
}
export interface TrafficPainter {
	/** A busy cable's glow through the first `count` points of `points`. The array is reused: copy to keep. */
	streak(points: readonly { x: number; y: number }[], count: number, style: StreakStyle): void;
	dot(x: number, y: number, style: DotStyle): void;
	/** More packets at a machine than its row of dots can show. */
	more(x: number, y: number, count: number): void;
	/** One slot of a machine's limit, empty or holding a packet. */
	slot?(x: number, y: number, state: SlotState): void;
}

/** A crossing too quick to see is drawn over at least this much real time, in ms. */
export const minCrossMs = 170;
/** Travelling dots drawn on one cable in one direction. A busier cable draws only a share of its packets. */
export const dotsPerCable = 6;
/** Past this many packets in flight per dot drawn, single packets are no longer drawn: the glow carries the flow. */
const thinnestStride = 8;
/** The glow follows the crossing rate over this much real time, in ms, so it rises and falls without flashing. */
const glowWindowMs = 130;
/** Crossings per real second at which a cable starts to glow, and at which the glow is fully lit. */
const glowFrom = 15, glowFull = 120;
/** A fully lit glow is still dim: a bright, flashing cable is hard on the eyes. */
export const glowAlpha = 0.35;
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
	private readonly flying = new Map<string, number>();
	private readonly flyingBack = new Map<string, number>();
	/** Packets drawn travelling this frame whose crossing was stretched, and when each lands. */
	private readonly landing = new Map<number, number>();
	/** Simulated ms played per real ms, eased over about a third of a second. */
	private rate = 0;
	private lastNow = NaN;
	private lastReal = NaN;
	private readonly occupants = new Map<string, Occupants>();
	private readonly spare: Occupants[] = [];

	paint(f: PlaybackFrame, painter: TrafficPainter) {
		const view = f.traffic;
		if (!view) return;
		this.index(f);
		const now = f.playhead, previous = Math.min(f.previous, now);
		this.track(now, f.realNow ?? performance.now());
		this.landing.clear();
		if (!f.still) this.paintLegs(view, now, f.scale, painter);
		this.paintStays(view, now, previous, f.scale, painter, f.slots);
	}

	/** Machines with a packet on them or arriving or leaving at `at`. For the floor's busy animation. */
	static busy(view: TrafficView | undefined, at: number, windowMs: number, into: Set<string>) {
		into.clear();
		if (!view) return into;
		TrafficPlayback.addBusy(view, at, windowMs, into);
		if (view.mounted) for (const mounted of view.mounted) TrafficPlayback.addBusy(mounted, at, windowMs, into);
		return into;
	}

	private static addBusy(view: TrafficView, at: number, windowMs: number, into: Set<string>) {
		for (const stay of view.stays) if (stay.arrive <= at && stay.end >= at - windowMs) into.add(stay.node);
		for (const leg of view.legs) if (leg.t0 <= at && leg.t1 >= at - windowMs) {
			into.add(leg.from);
			into.add(leg.to);
		}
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

	/** Measures how fast simulated time is playing. A paused or rewound playhead keeps the last rate. */
	private track(now: number, real: number) {
		if (now === this.lastNow) return;
		const elapsed = real - this.lastReal;
		if (now > this.lastNow && elapsed > 0 && elapsed < 1000) {
			const rate = (now - this.lastNow) / elapsed;
			this.rate = this.rate ? this.rate + (rate - this.rate) * Math.min(1, elapsed / 300) : rate;
		}
		this.lastNow = now;
		this.lastReal = real;
	}

	/** The legs of the floor and of every floor mounted on it. */
	private paintLegs(view: TrafficView, now: number, scale: number, painter: TrafficPainter) {
		const stretch = minCrossMs * this.rate, window = glowWindowMs * this.rate;
		this.crossed.clear();
		this.crossedBack.clear();
		this.flying.clear();
		this.flyingBack.clear();
		this.countLegs(view.legs, now, stretch, window);
		if (view.mounted) for (const mounted of view.mounted) this.countLegs(mounted.legs, now, stretch, window);
		// The glow goes down first so the travelling dots sit on top of it.
		this.glow(this.crossed, false, scale, painter);
		this.glow(this.crossedBack, true, scale, painter);
		this.drawLegs(view.legs, now, stretch, scale, painter);
		if (view.mounted) for (const mounted of view.mounted) this.drawLegs(mounted.legs, now, stretch, scale, painter);
	}

	/** Counts, per cable and direction, the legs in flight and those that crossed lately. */
	private countLegs(legs: readonly TrafficLeg[], now: number, stretch: number, window: number) {
		const crossed = this.crossed, back = this.crossedBack, flying = this.flying, flyingBack = this.flyingBack;
		for (const leg of legs) {
			if (leg.t0 > now || !this.open(leg.cable)) continue;
			if (now < leg.t0 + Math.max(leg.t1 - leg.t0, stretch)) bump(leg.reply ? flyingBack : flying, leg.cable);
			if (leg.t1 <= now && leg.t1 > now - window) bump(leg.reply ? back : crossed, leg.cable);
		}
	}

	private drawLegs(legs: readonly TrafficLeg[], now: number, stretch: number, scale: number, painter: TrafficPainter) {
		const flying = this.flying, flyingBack = this.flyingBack;
		for (const leg of legs) {
			if (leg.t0 > now) continue;
			const crossing = leg.t1 - leg.t0, shown = Math.max(crossing, stretch);
			if (now >= leg.t0 + shown) continue;
			const route = this.open(leg.cable);
			if (!route) continue;
			// A busy cable draws a steady share of its packets, picked by id so the same ones stay drawn.
			const stride = strideFor((leg.reply ? flyingBack : flying).get(leg.cable) ?? 0);
			if (stride > thinnestStride || (Math.imul(leg.id, 0x9e3779b1) >>> 16) & (stride - 1)) continue;
			const share = (now - leg.t0) / shown;
			const at = route.length * (leg.reply ? 1 - share : share);
			if (!this.trace(route, at, at, lane(scale, leg.reply))) continue;
			painter.dot(this.points[0].x, this.points[0].y,
				leg.lost ? 'rejected' : leg.kind === 'background' ? 'background' : leg.reply ? 'reply' : 'request');
			if (shown > crossing) this.landing.set(leg.id, leg.t0 + shown);
		}
	}

	/** The cable's route when traffic can be drawn on it. */
	private open(cable: string) {
		const route = this.routes.get(cable);
		return route && !route.down && route.length > 0 ? route : undefined;
	}

	/** Lights each cable by how many packets crossed it lately, per real second. */
	private glow(counts: Map<string, number>, reply: boolean, scale: number, painter: TrafficPainter) {
		for (const [cable, count] of counts) {
			const perSecond = count * 1000 / glowWindowMs;
			const alpha = glowAlpha * Math.min(1, (perSecond - glowFrom) / (glowFull - glowFrom));
			if (alpha < 0.02) continue;
			const route = this.routes.get(cable)!;
			const points = this.trace(route, 0, route.length, lane(scale, reply));
			if (points >= 2) painter.streak(this.points, points, { reply, lost: false, kind: 'read', alpha });
		}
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

	/** The packets at the machines of the floor and of every floor mounted on it. */
	private paintStays(view: TrafficView, now: number, previous: number, scale: number, painter: TrafficPainter,
		slots?: PlaybackFrame['slots']) {
		const occupants = this.occupants;
		for (const o of occupants.values()) this.spare.push(o);
		occupants.clear();
		this.occupy(view.stays, now, previous);
		if (view.mounted) for (const mounted of view.mounted) this.occupy(mounted.stays, now, previous);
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

	/** Counts the packets at each machine at `now`: served, waiting, just refused or just passed through. */
	private occupy(stays: readonly TrafficStay[], now: number, previous: number) {
		for (const stay of stays) {
			if (stay.arrive > now) continue;
			// A packet still drawn travelling toward this machine has not landed on it yet.
			if (stay.end > now && (this.landing.get(stay.id) ?? -Infinity) > now) continue;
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

function bump(counts: Map<string, number>, key: string) {
	counts.set(key, (counts.get(key) ?? 0) + 1);
}

/** Requests keep to one side of the cable and replies to the other. */
function lane(scale: number, reply: boolean) {
	return Math.max(3, 3.6 / scale) * (reply ? 1 : -1);
}

/** One packet in every `stride` is drawn so a cable shows about `dotsPerCable` dots. Always a power of two. */
function strideFor(inFlight: number) {
	let stride = 1;
	while (stride * dotsPerCable < inFlight) stride *= 2;
	return stride;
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
/** Glow colours, by direction. Darker than the packet dots so the dots stand out on a lit cable. */
export const streakColors = { request: 0x4f9a3a, reply: 0x2f7fa6, lost: 0xb8483c, background: 0x5f7186 } as const;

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
