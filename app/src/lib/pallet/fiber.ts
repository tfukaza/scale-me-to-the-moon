import { drawFiber } from './fiber-material';
import { cableJackFacing, jackSprite, jackOrigin, cableSheet, lightContact } from '../factory/ethernet-jack';
import type { Point } from '../game/polyline';
import { messageHopMs } from '../game/traffic';
import { raisedCable } from '../factory/floor-cable';
import { cablePulse, type LightSample } from '../factory/cable-pulse';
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
// Sample the actual centerline once so light travels evenly through both.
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
// inside it. Follow the local normal through elbows and straight spans.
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

/** A packed route moves elbows and glass together, retaining both plugs. */
export interface FiberRun {
	readonly mounts: Point[];
	readonly pts: Point[];
}
type Path = readonly Point[] | FiberRun;
function resolved(path: Path) {
	return 'pts' in path ? path : raisedCable(path);
}

function afterglow(elapsed: number) {
	return elapsed > messageHopMs ? Math.max(0, 1 - (elapsed - messageHopMs) / 6) : 1;
}

/** The geometry only determines where to draw the optical core. */
export function fiber(
	c: Pen,
	images: Record<string, HTMLImageElement>,
	jacket: string,
	path: Path,
	duplex = false,
	trunk?: { path: Path; first: boolean },
	publicEnd?: { first: boolean; strand: (plug: Point, pose: number, incoming: boolean) => LightSample[] },
) {
	const { mounts: points, pts: curve } = resolved(path);
	// The branch owns the physical plugs and cut handle. Light traverses
	// both sections of the original fiber during the same measured hop.
	const lead = trunk && resolved(trunk.path).pts;
	const samples = cableSamples(lead
		? trunk.first ? [...lead, ...curve] : [...curve, ...lead.slice().reverse()]
		: curve);
	const branch = trunk ? cableSamples(curve) : samples;
	const innerLead = lead?.[lead.length - 1];
	const innerBranch = curve[trunk?.first ? 0 : curve.length - 1];
	const span = innerLead ? Math.ceil(Math.hypot(innerLead.x - innerBranch.x, innerLead.y - innerBranch.y)) : 0;
	const seam = trunk?.first ? samples.length - branch.length - span : branch.length;
	const pair = duplex ? strands(samples) : undefined;
	// Assemble the two directions once per pose. The floor pass and
	// the raised glass pass sample the same head, tail and interruption.
	const lanes: LightSample[][] = [];
	let pose = 0;
	function strand(reply: boolean) {
		const base = pair ? (reply ? pair.back : pair.forward) : samples;
		if (!publicEnd) return base;
		const index = 2 * pose + Number(reply);
		if (lanes[index]) return lanes[index];
		const { first } = publicEnd;
		const extra = publicEnd.strand(base[first ? 0 : base.length - 1], pose, first !== reply);
		return lanes[index] = first ? extra.reverse().concat(base) : base.concat(extra);
	}
	const middle = Math.floor(samples.length / 2);
	const tips = [middle - 11, middle + 11];
	const facingStart = cableJackFacing(points, false), facingEnd = cableJackFacing(points, true);
	function contact(ctx: Pen, end: boolean, color: string, alpha: number) {
		lightContact(ctx, end ? facingEnd : facingStart, points[end ? points.length - 1 : 0], color, alpha);
	}
	function plug(end: boolean, ctx = c, frontOnly = false) {
		const p = points[end ? points.length - 1 : 0];
		const facing = end ? facingEnd : facingStart;
		if (frontOnly && facing !== 'right' && facing !== 'bottom') return;
		ctx.drawImage(images[jackSprite(facing, false)], p.x - jackOrigin.x, p.y - jackOrigin.y);
		return true;
	}
	function install(ctx = c, color = jacket, profile: 'fiber' | 'fabric' = 'fiber', focus?: 'ready' | 'cut') {
		drawFiber(ctx, images[cableSheet], points, color, profile, focus);
		plug(false, ctx);
		plug(true, ctx);
	}
	return {
		setPose(value: number) { pose = value; },
		/** Position through the hardware covered by the panel housing. */
		panelDistance(elapsed: number, reverse: boolean) {
			if (!trunk) return Infinity;
			const length = strand(reverse).length;
			const front = Math.min(length - 1, Math.round(elapsed * length / messageHopMs));
			const index = reverse ? length - 1 - front : front;
			const origin = publicEnd?.first ? length - samples.length : 0;
			return Math.abs(index - origin - seam - span / 2) / (span / 2 + 13);
		},
		midpoint: samples[middle],
		branch,
		// Wide platforms cover the rear jacks, but a jack on the apron
		// belongs in front of the base, like the plug on a rackmount.
		frontPlug(ctx: Pen, end: boolean, color?: string, elapsed = 0) {
			if (plug(end, ctx, true) && color && elapsed >= messageHopMs)
				contact(ctx, end, color, afterglow(elapsed));
		},
		install,
		/** A broken jacket exposes its sending tip. If power failed in
		 * transit on intact glass, use the last position of that pulse. */
		impact(reverse: boolean, progress?: number) {
			if (progress === undefined) return samples[samples.length >= 32 ? tips[Number(reverse)] : middle];
			const lane = strand(reverse);
			const head = Math.min(lane.length - 1, Math.max(0, Math.round(progress * lane.length)));
			return lane[reverse ? lane.length - 1 - head : head];
		},
		/** Only a fiber with a measured fault needs a replaceable jacket.
		 * Cut its own plane so the deck and crossing fibers stay intact. */
		switchable() {
			const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
			const x = Math.min(...xs) - 32, y = Math.min(...ys) - 32;
			function layer(broken: boolean, focus?: 'ready' | 'cut') {
				const plane = document.createElement('canvas');
				plane.width = Math.max(...xs) - x + 32;
				plane.height = Math.max(...ys) - y + 32;
				const pen = plane.getContext('2d')!;
				pen.imageSmoothingEnabled = false;
				pen.translate(-x, -y);
				install(pen, broken ? '#dc5e52' : jacket, 'fiber', focus);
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
			let focusedCut: HTMLCanvasElement | undefined;
			return (ctx: Pen, cut: boolean, focused = false) => {
				if (!focused) ctx.drawImage(cut ? severed : intact, x, y);
				else if (cut) ctx.drawImage(focusedCut ??= layer(true, 'cut'), x, y);
				else install(ctx, jacket, 'fiber', 'ready');
			};
		},
		pulse(
			ctx: Pen,
			elapsed: number,
			reply = false,
			color = reply ? '#7ecbff' : '#fff5dc',
			trailFraction = 0,
			replyTail?: string,
			following = false,
			raised = false,
		) {
			if (elapsed < 0 || elapsed > messageHopMs + 6) return;
			const lane = strand(reply);
			const front = Math.min(lane.length - 1, Math.round((elapsed / messageHopMs) * lane.length));
			const alpha = afterglow(elapsed);
			// The orbital glass and the hidden side of a split run have
			// their own receiving end beyond this physical branch.
			if (!raised && elapsed >= messageHopMs && publicEnd?.first !== reply && trunk?.first !== reply)
				contact(ctx, !reply, color, alpha);
			// Following a request enlarges the beam on its own strand. Both
			// views keep the head at the exact sample used for a broken lead.
			const size = raised ? 'orbital' : following ? 'follow' : pair ? 'duplex' : 'single';
			cablePulse(ctx, lane, front, reply, color, size, alpha, elapsed >= messageHopMs ? trailFraction : 0, replyTail);
		},
	};
}
