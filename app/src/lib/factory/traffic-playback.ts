import { raisedCable } from './floor-cable';
import type { PacketKind, TrafficLeg, TrafficStay, TrafficView } from '../game/traffic';
import type { QueueLine } from '../game/resources/broker';
import { pitchMs, signalMs } from './lunar-transit';
import { track } from './lunar-atlas.json';
import { floorAspectRatio } from './isometric';

/**
 * Plays back the simulation's traffic record on the shared playhead.
 * Legs trace the optical core. Stays fill machine slots or the conveyor.
 * Stretch short crossings to a visible minimum and thin very busy cables
 * into a glow. These presentation choices leave simulation time untouched.
 */
export interface PlaybackRoute {
	readonly id: string;
	readonly pts: readonly { readonly x: number; readonly y: number }[];
	readonly length: number;
	readonly down: boolean;
}
export interface PlaybackNode {
	readonly id: string;
	readonly line?: QueueLine;
	readonly sprite?: { readonly lift?: string };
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
	/** A custom floor can embed occupancy within the machine and use the cable's baked optical path. */
	readonly integrated?: boolean;
	readonly pulseDuration?: number;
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
	/** Carries cargo on the equipment itself and follows the raised optical core. */
	mounted?: boolean;
	/** A short stretch of the glass core, including any bend the flash straddles. */
	flash?(points: readonly { x: number; y: number }[], count: number, style: DotStyle): void;
	pulse?(route: PlaybackRoute, progress: number, style: DotStyle): void;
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
const glowWindowMs = 350;
/** Crossings per real second at which a cable starts to glow, and at which the glow is fully lit. */
const glowFull = 120;
/** A fully lit glow is still dim: a bright, flashing cable is hard on the eyes. */
export const glowAlpha = 0.48;
/** A rejected packet flashes red for at least this long, in simulated ms. */
const rejectFlashMs = 24;
/** Dots shown beside one machine before the rest are counted. */
export const dotsPerMachine = 8;
/** Slots drawn in one row before the rest are counted. */
export const slotsPerRow = 16;

interface Occupants {
	/** An active service interval, for mechanisms that follow the work in progress. */
	service?: Readonly<TrafficStay>;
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
	private readonly freshness = new Map<string, number>();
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
		if (!view) {
			this.clearOccupants();
			return;
		}
		this.index(f);
		const now = f.playhead, previous = Math.min(f.previous, now);
		this.track(now, f.realNow ?? performance.now());
		this.landing.clear();
		if (!f.still) {
			this.paintLegs(view, now, f.scale, painter, f.pulseDuration);
			if (!f.integrated && painter.flash) {
				for (const node of f.nodes) {
					const line = node.line;
					if (!line?.intake) continue;
					const route = this.open(line.intake.cable);
					if (!route) continue;
					// Admissions have no timed leg. Flash the installed inlet in
					// step with the elevator, without adding a packet to traffic.
					for (let i = 0; i < Math.min(line.admissions, track.length); i++) {
						const progress = (now - line.lastAdmission - i * pitchMs) / signalMs;
						if (progress > 0 && progress <= 1) this.flash(route, progress, false, 'request', painter);
					}
				}
			}
		}
		this.paintStays(view, now, previous, f.scale, painter, f.slots, f.integrated);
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
	private paintLegs(view: TrafficView, now: number, scale: number, painter: TrafficPainter, duration?: number) {
		const stretch = duration ?? minCrossMs * this.rate, window = glowWindowMs * (this.rate || 1);
		this.freshness.clear();
		this.crossed.clear();
		this.crossedBack.clear();
		this.flying.clear();
		this.flyingBack.clear();
		this.countLegs(view.legs, now, stretch, window);
		if (view.mounted) for (const mounted of view.mounted) this.countLegs(mounted.legs, now, stretch, window);
		// The glow goes down first so the travelling dots sit on top of it.
		if (!painter.pulse) {
			this.glow(this.crossed, false, scale, painter);
			this.glow(this.crossedBack, true, scale, painter);
		}
		this.drawLegs(view.legs, now, stretch, scale, painter);
		if (view.mounted) for (const mounted of view.mounted) this.drawLegs(mounted.legs, now, stretch, scale, painter);
	}

	/** Counts, per cable and direction, the legs in flight and those that crossed lately. */
	private countLegs(legs: readonly TrafficLeg[], now: number, stretch: number, window: number) {
		const crossed = this.crossed, back = this.crossedBack, flying = this.flying, flyingBack = this.flyingBack;
		for (const leg of legs) {
			if (leg.t0 > now || !this.open(leg.cable)) continue;
			if (now < leg.t0 + Math.max(leg.t1 - leg.t0, stretch)) bump(leg.reply ? flyingBack : flying, leg.cable);
			if (leg.t1 > now - window) {
				bump(leg.reply ? back : crossed, leg.cable);
				const strength = Math.min(1, (1 - (now - leg.t1) / window) * 1.4);
				if (strength > (this.freshness.get(leg.cable) ?? 0)) this.freshness.set(leg.cable, strength);
			}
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
			const progress = leg.reply ? 1 - share : share;
			const style = leg.lost ? 'rejected' : leg.kind === 'background' ? 'background' : leg.reply ? 'reply' : 'request';
			if (painter.pulse) painter.pulse(route, progress, style);
			else if (painter.flash) this.flash(route, progress, leg.reply, style, painter);
			else {
				const at = route.length * progress;
				if (!this.trace(route, at, at, lane(scale, leg.reply))) continue;
				painter.dot(this.points[0].x, this.points[0].y, style);
			}
			if (shown > crossing) this.landing.set(leg.id, leg.t0 + shown);
		}
	}

	private flash(route: PlaybackRoute, progress: number, reply: boolean, style: DotStyle, painter: TrafficPainter) {
		const core = painter.mounted ? raisedCable(route.pts) : route;
		const at = core.length * progress;
		const count = this.trace(core, Math.max(0, at - (reply ? 0 : 16)), Math.min(core.length, at + (reply ? 16 : 0)), 0);
		if (count > 1) painter.flash?.(this.points, count, style);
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
			const alpha = (0.23 + (glowAlpha - 0.23) * Math.min(1, perSecond / glowFull)) * (this.freshness.get(cable) ?? 0);
			if (alpha < 0.02) continue;
			const route = this.routes.get(cable)!;
			if (painter.flash) {
				const pts = painter.mounted ? raisedCable(route.pts).pts : route.pts;
				painter.streak(pts, pts.length, { reply, lost: false, kind: 'read', alpha });
				continue;
			}
			const points = this.trace(route, 0, route.length, lane(scale, reply));
			if (points >= 2) painter.streak(this.points, points, { reply, lost: false, kind: 'read', alpha });
		}
	}

	/** Writes the points of the cable between distances `from` and `to`, shifted into its lane. */
	private trace(route: Pick<PlaybackRoute, 'pts'>, from: number, to: number, offset: number) {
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
	occupancy(id: string) { return this.occupants.get(id); }

	private clearOccupants() {
		for (const o of this.occupants.values()) this.spare.push(o);
		this.occupants.clear();
	}

	private paintStays(view: TrafficView, now: number, previous: number, scale: number, painter: TrafficPainter,
		slots?: PlaybackFrame['slots'], integrated = false) {
		const occupants = this.occupants;
		this.clearOccupants();
		this.occupy(view.stays, now, previous);
		if (view.mounted) for (const mounted of view.mounted) this.occupy(mounted.stays, now, previous);
		if (integrated) return;
		if (slots) this.paintIndicators(slots, scale, painter);
		if (painter.mounted) return;
		const step = dotSize(scale) + Math.max(1, Math.round(2 / scale));
		for (const [id, o] of occupants) {
			const node = this.nodes.get(id);
			if (!node || node.line || (painter.slot && slots?.(id)?.length)) continue;
			// A packet that came and went between frames still blinks once at its machine.
			const working = o.serving || (o.waiting || o.rejected ? 0 : Math.min(1, o.passed));
			// A lift or carousel already carries the first parcel. Keep every
			// other occupied slot and every rejected packet visible.
			const serving = node.sprite?.lift ? Math.max(0, working - 1) : working;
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
				else {
					o.serving++;
					o.service ??= stay;
				}
			} else if (stay.end > previous) {
				const o = this.occupant(stay.node);
				o.passed++;
				o.reply ||= stay.kind === 'read';
			}
		}
	}

	/**
	 * Rows of slot outlines under each machine that reports limits. Served packets fill the service slots at the left,
	 * waiting packets the slots after them. A packet refused because the row is full flashes red just past its end.
	 */
	paintIndicators(slots: NonNullable<PlaybackFrame['slots']>, scale: number, painter: TrafficPainter) {
		if (!painter.slot) return;
		const step = dotSize(scale) + Math.max(1, Math.round(2 / scale));
		const slot = painter.slot;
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
			o.service = undefined;
			o.reply = false;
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

/** Glow colours, by direction. Darker than the packet dots so the dots stand out on a lit cable. */
export const streakColors = { request: 0x4f9a3a, reply: 0x2f7fa6, lost: 0xb8483c, background: 0x5f7186 } as const;

export const dotStyles: readonly DotStyle[] = ['request', 'reply', 'waiting', 'rejected', 'background'];

/** 3×5 pixel digits for the count chip beside a crowded machine. */
const digits = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
	'111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
/** Paints `+count` in pixel digits starting at (`x`, `y`), each pixel `size` world units. Returns its width. */
export function pixelCount(sink: Pick<CanvasRenderingContext2D, 'fillRect'>, count: number, x: number, y: number, size: number) {
	const text = String(Math.min(count, 999));
	sink.fillRect(x, y + 2 * size, 3 * size, size);
	sink.fillRect(x + size, y + size, size, 3 * size);
	return 4 * size + pixelDigits(sink, text, x + 4 * size, y, size);
}

/** Print a numeric identifier without the count chip's plus sign or cap. */
export function pixelDigits(sink: Pick<CanvasRenderingContext2D, 'fillRect'>, text: string, x: number, y: number, size: number) {
	let left = x;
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
