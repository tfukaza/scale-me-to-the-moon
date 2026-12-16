import { corner, fibers, inlet, outlet, rim, strokes, track } from './lunar-atlas.json';
import type { ReplayScale } from '../game/pace';
import type { QueueLine } from '../game/resources/broker';
import type { DotStyle, PlaybackRoute } from './traffic-playback';
import type { CrateKind } from './lunar-crates';
import { animationFrameMs, elapsedFrames } from '../ui/animation-frames';

export type MotionRate = number | ReplayScale;
function ageOf(now: number, start: number, rate: MotionRate) {
	return typeof rate === 'number' ? (now - start) * rate : rate.screenAt(now) - rate.screenAt(start);
}

type Surface = CanvasRenderingContext2D;
export type Stamp<Context = Surface, Key = string> = (
	ctx: Context,
	name: Key,
	x: number,
	y: number,
	phase?: number,
	sink?: number,
) => void;
export const pitchMs = 72;
export const signalMs = 180;
const emergeMs = 70;
const releaseFrame = 5;
const clearFrame = 10;
const railOrder = [0, 7, 1, 6, 2, 5, 3, 4];
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => t * t * (3 - 2 * t);
const nameFor = (kind: string, delayed: boolean): CrateKind =>
	delayed ? 'delayed' : kind === 'urgent' ? 'urgent' : 'waiting';

/** Each profile is a physical run from the preview deck, including its terminal glands. */
export function fiberRun(route: PlaybackRoute) {
	const a = route.pts[0],
		b = route.pts[route.pts.length - 1];
	const art = fibers.find((f) => Math.abs(f.dx - (b.x - a.x)) < 0.01 && Math.abs(f.dy - (b.y - a.y)) < 0.01);
	if (!art) throw new Error('Missing baked cable for ' + route.id);
	return { art, x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) };
}

// The sample positions come directly from the 3D glass strip. A pulse is
// just a short moving highlight. The underlying cable is always solid.
export function shine(ctx: Surface, run: ReturnType<typeof fiberRun>, progress: number, style: DotStyle) {
	if (progress < 0 || progress > 1) return;
	const path = run.art.path;
	const blue = style === 'reply';
	const head = Math.round(progress * (path.length / 2 - 1));
	const direction = blue ? -1 : 1;
	const color = style === 'rejected' ? '#ff624a' : blue ? '#51baff' : '#58ffbf';
	const alpha = ctx.globalAlpha;
	ctx.fillStyle = color;
	for (let i = 16; i >= 0; i--) {
		const index = (head - direction * i) * 2;
		if (index < 0 || index >= path.length) continue;
		const x = run.x + path[index],
			y = run.y + path[index + 1];
		ctx.globalAlpha = (alpha * (17 - i)) / 110;
		ctx.fillRect(x - 3, y - 3, 7, 7);
		ctx.globalAlpha = (alpha * (17 - i)) / 17;
		ctx.fillRect(x - 1, y - 1, 3, 3);
		if (i <= 6) {
			ctx.fillStyle = '#f2fffd';
			ctx.fillRect(x, y, 1, 1);
			ctx.fillStyle = color;
		}
	}
	ctx.globalAlpha = alpha;
}

// Admission has no timed network leg in Dispatch. Confirmed offers trigger
// an intake light, staggered at the same interval as the crate elevator.
export function intakeLight(ctx: Surface, run: ReturnType<typeof fiberRun>, line: QueueLine, now: number) {
	const elapsed = now - line.lastAdmission;
	for (let i = 0; i < Math.min(track.length, line.admissions); i++)
		shine(ctx, run, (elapsed - i * pitchMs) / signalMs, 'request');
}

export function usesRim(line: QueueLine) {
	return line.sharedHead || line.parallelPickup || line.policy.discipline !== 'fifo' || line.policy.ordering === 'keyed';
}

// The worker may take several jobs in the same round. Index each gate by
// the previous waiting position, even while the new line has a lower depth.
export function gates<Context>(
	ctx: Context,
	stamp: Stamp<Context, 'left' | 'right'>,
	line: QueueLine,
	x: number,
	y: number,
	now: number,
	still: boolean,
	motionRate: MotionRate = 1,
) {
	const phase = elapsedFrames(ageOf(now, line.lastDispatch, motionRate));
	let mask = 0;
	if (!still && phase > 0 && phase < strokes) {
		for (let i = 0; i < line.departureCount; i++) mask |= 1 << line.departures[i].from;
	}
	for (const slot of railOrder) {
		const p = track[track.length - 1 - slot];
		stamp(ctx, p[0] < 0 ? 'left' : 'right', x + p[0], y + rim.trackY + p[1], mask & (1 << slot) ? phase : 0);
	}
}

export type CrateMount = (id: number, x: number, y: number) => void;
export type CrateStamp<Context = Surface> = (
	ctx: Context, kind: CrateKind, x: number, y: number, phase: number, sink: number,
	job: Readonly<QueueLine['places'][number]>,
) => void;

/** Place on the two roller runs, turning on the corner plate. No pose history
 * lives in the painter. Pause, replay and redraw all sample the same clock. */
export function crates<Context>(
	ctx: Context,
	stamp: CrateStamp<Context>,
	line: QueueLine,
	x: number,
	y: number,
	now: number,
	still: boolean,
	motionRate: MotionRate = 1,
	mount?: CrateMount,
) {
	const raised = usesRim(line);
	if (raised) y += rim.trackY;
	const frame = elapsedFrames(ageOf(now, line.lastDispatch, motionRate));
	const picking = raised && !still && line.departureCount > 0 && frame >= 0 && frame < strokes;
	for (const slot of railOrder) {
		// Paint in the old slots' depth order until the gates have closed.
		// Every pickup before this slot shifts the survivor's new index by one.
		let i = slot;
		if (picking) {
			let departing;
			for (let j = 0; j < line.departureCount; j++) {
				const d = line.departures[j];
				if (d.from < slot) i--;
				else if (d.from === slot) departing = d;
			}
			if (departing) {
				if (frame >= clearFrame) continue;
				// Ride the rollers until they withdraw, then fall behind the lip.
				const p = track[track.length - 1 - slot];
				const lift = rim.gate.lift[Math.min(releaseFrame, Math.floor(frame))];
				const fall = 26 * clamp((frame - releaseFrame) / (clearFrame - releaseFrame)) ** 2;
				const dy = lift + Math.round(fall);
				stamp(
					ctx,
					nameFor(departing.kind, departing.delayed),
					x + p[0],
					y + p[1] + Math.min(6, dy),
					0,
					Math.max(0, dy - 6),
					departing,
				);
				if (dy < 7) mount?.(departing.id, x + p[0], y + p[1] + dy);
				continue;
			}
		}
		if (i >= line.depth) continue;
		const job = line.places[i];
		const target = track[track.length - 1 - i];
		const fresh = job.from < 0;
		const origin = fresh ? inlet : track[track.length - 1 - job.from];
		const age = ageOf(now, job.movedAt, motionRate);
		// Wait for the supports to re-engage before sliding into vacated bays.
		const hold = raised && line.departureCount && job.movedAt === line.lastDispatch ? strokes * animationFrameMs : 0;
		const elapsed = age - (fresh ? (hold || signalMs) + pitchMs * job.order : hold || 65);
		if (!still && fresh && elapsed < 0) continue;
		const distance = target[0] - origin[0];
		// Leave time for the second arrival to settle before the next pickup.
		const duration = fresh ? Math.abs(distance) * (hold ? 4 : 5.1) : Math.max(170, Math.abs(distance) * 7);
		const t = still ? 1 : clamp((elapsed - (fresh ? emergeMs : 0)) / duration);
		const px = origin[0] + distance * (fresh ? t : smooth(t));
		const py = t === 1 ? target[1] : t === 0 ? origin[1] : corner[1] - (Math.abs(px) * 14) / 24;
		const sink = !still && fresh ? 13 * (1 - clamp(elapsed / emergeMs)) : 0;
		stamp(ctx, nameFor(job.kind, job.delayed), x + px, y + py, 0, sink, job);
		if (sink < 7) mount?.(job.id, x + px, y + py + sink);
	}
	if (still || raised) return;
	for (let i = 0; i < line.departureCount; i++) {
		const job = line.departures[i];
		const p = track[track.length - 1 - job.from];
		const elapsed = ageOf(now, job.movedAt, motionRate) - i * 80;
		if (elapsed >= 330) continue;
		const t = clamp(elapsed / 232);
		const px = p[0] + (outlet[0] - p[0]) * t;
		const py = p[1] + (outlet[1] - p[1]) * t - 4 * t * (1 - t) * (12 + Math.abs(outlet[0] - p[0]) * 0.15);
		const sink = 15 * clamp((elapsed - 232) / 98) ** 2;
		stamp(ctx, nameFor(job.kind, job.delayed), x + px, y + py, Math.round(strokes * clamp(elapsed / 320)), sink, job);
		if (sink < 7) mount?.(job.id, x + px, y + py + sink);
	}
}

// A stroke plays once per handoff, including simultaneous arrivals and departures.
export function sorterPose(now: number, admitted: number, dispatched: number, still: boolean, motionRate: MotionRate = 1) {
	const at = Math.max(admitted, dispatched);
	const age = ageOf(now, at, motionRate);
	const frame = elapsedFrames(age);
	return still || age < 0 || frame >= strokes ? 0 : 1 + frame;
}
