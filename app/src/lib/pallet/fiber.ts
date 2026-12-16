import { drawFiber } from './fiber-material';
import { cableJackFacing, jackSprite, jackOrigin, cableSheet } from '../factory/ethernet-jack';
import type { Point } from '../game/polyline';
import { messageHopMs } from '../game/traffic';
import { raisedCable } from '../factory/floor-cable';
import { project, unproject, rimPoint, floorAspectRatio } from '../factory/isometric';
import { machineRadius, type RimPort } from '../factory/topology';
import type { Board } from './scene';
// The exercise has fixed sockets. Route in deck space, then project like the campaign floor.
export function port(x: number, y: number, side: RimPort['side'], offset = 0) {
	return rimPoint(unproject({ x, y: y - 16 }), machineRadius, { side, offset });
}
export function cableRun(a: Point, z: Point, axis: 'x' | 'y') {
	const mid = (a[axis] + z[axis]) / 2;
	return [a, { ...a, [axis]: mid }, { ...z, [axis]: mid }, z].map(project);
}
export function wiring(b: Board, loadingBay = true) {
	const {
		gate: g,
		dock: d,
		store: p,
		mid: m,
		rows: [top, bottom],
	} = b;
	const start = port(d, m, 'right'),
		end = port(g, m, 'bottom');
	const inlet = [start, { x: end.x, y: start.y }, end].map(project);
	const lines = [
		cableRun(
			port(g, m, 'top'),
			loadingBay ? unproject({ x: p - 59, y: top - 1 }) : port(p, top, 'bottom'),
			'y',
		),
		cableRun(port(g, m, 'right'), port(p, bottom, 'left'), 'x'),
	];
	// Leave room for the copy/purge cable even on a portrait deck.
	const a = project(port(p, top, 'right', 24)),
		z = project(port(p, bottom, 'top', -24));
	const reach = (z.y - a.y) / (2 * floorAspectRatio);
	const turns = Math.max(1, Math.ceil((reach + 32) / (Math.max(1, b.w - a.x - 12) + 32)));
	const bridge = [a];
	const swing = (reach - 32 * (turns - 1)) / turns;
	for (let i = 1; i <= 2 * turns; i++) {
		const x = i === 2 * turns ? z.x : a.x + (i % 2 ? swing : -32);
		const last = bridge[bridge.length - 1];
		bridge.push({ x, y: last.y + Math.abs(x - last.x) * floorAspectRatio });
	}
	return { inlet, lines, bridge };
}
type Pen = CanvasRenderingContext2D;
// A bend and a straight run have different numbers of control points.
// Sample the actual centerline once so a parcel travels evenly through both.
export function cableSamples(curve: readonly Point[]) {
	const samples: Point[] = [];
	for (let i = 1; i < curve.length; i++) {
		const a = curve[i - 1],
			b = curve[i],
			span = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
		for (let j = 0; j < span; j++)
			samples.push({
				x: Math.round(a.x + ((b.x - a.x) * j) / span),
				y: Math.round(a.y + ((b.y - a.y) * j) / span),
			});
	}
	return samples;
}

// The jacket is five pixels wide. Resolve two opposing two-pixel beams
// inside it. Follow the local normal through elbows and hanging spans.
// These are top-left pixels. Reflect about each sample's pixel centre.
function strands(samples: readonly Point[]) {
	const forward: Point[] = [],
		back: Point[] = [];
	for (let i = 0; i < samples.length; i++) {
		const a = samples[Math.max(0, i - 4)],
			b = samples[Math.min(samples.length - 1, i + 4)];
		const dx = b.x - a.x,
			dy = b.y - a.y;
		const scale = 1.35 / (Math.hypot(dx, dy) || 1);
		const u = Math.round(dy * scale - 0.5),
			v = Math.round(-dx * scale - 0.5);
		const { x, y } = samples[i];
		forward.push({ x: x + u, y: y + v });
		back.push({ x: x - 1 - u, y: y - 1 - v });
	}
	return { forward, back };
}

/** Individual leads keep the native plugs and elbows. A loom can supply
 * a separate optical path through the common sleeves it paints once. */
export interface FiberRun {
	readonly mounts: Point[];
	readonly pts: Point[];
	readonly leads: Point[][];
}
type Path = readonly Point[] | FiberRun;
function resolved(path: Path) {
	return 'pts' in path ? path : raisedCable(path);
}

/** The geometry only determines where to draw the optical core. */
export function fiber(
	c: Pen,
	images: Record<string, HTMLImageElement>,
	jacket: string,
	path: Path,
	duplex = false,
	trunk?: { path: Path; first: boolean },
) {
	const { mounts: points, pts: curve } = resolved(path);
	// The branch owns the physical plugs and cut handle. Light traverses
	// both sections of the original fiber during the same measured hop.
	const lead = trunk && resolved(trunk.path).pts;
	const samples = cableSamples(lead
		? trunk.first ? [...lead, ...curve] : [...curve, ...lead.slice().reverse()]
		: curve);
	const branch = trunk ? cableSamples(curve) : samples;
	const pair = duplex ? strands(samples) : undefined;
	const middle = Math.floor(samples.length / 2);
	const tips = [middle - 11, middle + 11];
	function plug(end: boolean, ctx = c, frontOnly = false) {
		const p = points[end ? points.length - 1 : 0];
		const facing = cableJackFacing(points, end);
		if (frontOnly && facing !== 'right' && facing !== 'bottom') return;
		ctx.drawImage(images[jackSprite(facing, false)], p.x - jackOrigin.x, p.y - jackOrigin.y);
	}
	function install(ctx = c, color = jacket) {
		if ('leads' in path && color === jacket) {
			for (const part of path.leads) drawFiber(ctx, images[cableSheet], part, color);
		} else drawFiber(ctx, images[cableSheet], points, color);
		plug(false, ctx);
		plug(true, ctx);
	}
	return {
		midpoint: samples[middle],
		branch,
		// Wide platforms cover the rear jacks, but a jack on the apron
		// belongs in front of the base, like the plug on a rackmount.
		frontPlug(ctx: Pen, end: boolean) {
			plug(end, ctx, true);
		},
		install,
		/** A broken jacket exposes its sending tip. If power failed in
		 * transit on intact glass, use the last position of that pulse. */
		impact(reverse: boolean, progress?: number) {
			if (progress === undefined) return samples[samples.length >= 32 ? tips[Number(reverse)] : middle];
			const lane = pair ? (reverse ? pair.back : pair.forward) : samples;
			const head = Math.min(lane.length - 1, Math.max(0, Math.round(progress * lane.length)));
			return lane[reverse ? lane.length - 1 - head : head];
		},
		/** Only a fiber with a measured fault needs a replaceable jacket.
		 * Cut its own plane so the deck and crossing fibers stay intact. */
		switchable() {
			const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
			const x = Math.min(...xs) - 32, y = Math.min(...ys) - 32;
			function layer(broken: boolean) {
				const plane = document.createElement('canvas');
				plane.width = Math.max(...xs) - x + 32;
				plane.height = Math.max(...ys) - y + 32;
				const pen = plane.getContext('2d')!;
				pen.imageSmoothingEnabled = false;
				pen.translate(-x, -y);
				install(pen, broken ? '#dc5e52' : jacket);
				if (broken && samples.length >= 32) {
					// Remove a short sleeve along the same curve used by the pulses.
					for (let i = middle - 5; i <= middle + 5; i++)
						pen.clearRect(samples[i].x - 5, samples[i].y - 5, 11, 11);
					for (const i of tips) {
						const tip = samples[i];
						pen.fillStyle = '#242932';
						pen.fillRect(tip.x - 3, tip.y - 3, 7, 7);
						pen.fillStyle = '#ff695e';
						pen.fillRect(tip.x - 2, tip.y - 2, 5, 5);
						pen.fillStyle = '#ffe9c4';
						pen.fillRect(tip.x - 1, tip.y - 1, 3, 3);
					}
				}
				return plane;
			}
			const intact = layer(false), severed = layer(true);
			return (ctx: Pen, cut: boolean) => ctx.drawImage(cut ? severed : intact, x, y);
		},
		pulse(
			ctx: Pen,
			elapsed: number,
			reply = false,
			color = reply ? '#7ecbff' : '#6bffd5',
			trailFraction = 0,
			replyTail?: string,
		) {
			if (elapsed < 0 || elapsed > messageHopMs + 6) return;
			const front = Math.min(samples.length - 1, Math.round((elapsed / messageHopMs) * samples.length));
			const alpha = elapsed > messageHopMs ? 1 - (elapsed - messageHopMs) / 6 : 1;
			if (pair) {
				const lane = reply ? pair.back : pair.forward;
				// In a burst, repeated white tips or full-width afterglows
				// wash out the opposing signal. Keep the colour to the tip.
				const tail = elapsed >= messageHopMs ? Math.round(front * Math.min(1, trailFraction)) : 0;
				ctx.fillStyle = color;
				for (let i = tail; i > 16; i -= 2) {
					const p = lane[reply ? lane.length - 1 - front + i : front - i];
					ctx.globalAlpha = alpha * (0.04 + 0.15 * (1 - i / tail));
					ctx.fillRect(p.x, p.y, 2, 2);
				}
				for (let i = Math.min(front, 16); i >= 0; i--) {
					const p = lane[reply ? lane.length - 1 - front + i : front - i];
					if (replyTail) ctx.fillStyle = i < 6 ? color : replyTail;
					ctx.globalAlpha = alpha * (1 - i / 17);
					ctx.fillRect(p.x, p.y, 2, 2);
				}
				ctx.globalAlpha = 1;
				return;
			}
			// A compressed hop may fit between frames. Leave a dim trace back from the receiving
			// socket on the same optical core, without extending the flight or moving its tip.
			if (elapsed >= messageHopMs && trailFraction > 0 && alpha > 0) {
				const tail = Math.round(front * Math.min(1, trailFraction));
				ctx.fillStyle = replyTail ?? color;
				for (let i = 25; i <= tail; i += 2) {
					const p = samples[reply ? i : front - i];
					ctx.globalAlpha = alpha * (0.07 + 0.32 * (1 - i / tail));
					ctx.fillRect(p.x - 1, p.y - 1, 3, 3);
				}
			}
			for (let i = Math.min(front, 24); i >= 0; i--) {
				const p = samples[reply ? samples.length - 1 - front + i : front - i];
				// Keep the fault at the head and the simultaneous reply
				// visible behind it without delaying either arrival.
				ctx.fillStyle = replyTail && i >= 10 ? replyTail : color;
				ctx.globalAlpha = (1 - i / 25) * alpha;
				ctx.fillRect(p.x - 2, p.y - 2, 5, 5);
				if (i < 7) {
					ctx.fillStyle = '#fffce6';
					ctx.fillRect(p.x - 1, p.y - 1, 3, 3);
				}
			}
			ctx.globalAlpha = 1;
		},
	};
}
