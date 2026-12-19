import { corner, fibers, inlet, outlet, rim, sorterOpen, strokes, track } from './lunar-atlas.json';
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
const emergeDepth = 13;
// Release at the top of the stroke. The case clears the lip as the
// rollers retract. These poses can be sampled inside a measured hop.
const releaseFrame = 4;
const clearFrame = 8;
const tipReachMs = 176;
const tipClearMs = 300;

function pickupAge(now: number, start: number, rate: MotionRate, handoff: number, clearAt: number) {
	if (handoff <= start) return ageOf(now, start, rate);
	if (now >= handoff) return clearAt + ageOf(now, handoff, rate);
	return clearAt * (now - start) / (handoff - start);
}
const railOrder = [0, 7, 1, 6, 2, 5, 3, 4];
const bayPitch = track.reduce((pitch, p, i) => i ? Math.min(pitch, p[0] - track[i - 1][0]) : pitch, Infinity);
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
	handoff = -Infinity,
) {
	const phase = elapsedFrames(pickupAge(now, line.lastDispatch, motionRate, handoff, clearFrame * animationFrameMs));
	let mask = 0;
	if (!still && phase > 0 && phase < strokes) {
		for (let i = 0; i < line.departureCount; i++) mask |= 1 << line.departures[i].from;
	}
	for (const slot of railOrder) {
		const p = track[track.length - 1 - slot];
		stamp(ctx, p[0] < 0 ? 'left' : 'right', x + p[0], y + rim.trackY + p[1], mask & (1 << slot) ? phase : 0);
	}
	return mask ? phase : 0;
}

export type CrateMount = (id: number, x: number, y: number) => void;
// A tall load can travel farther below a gate than the tipping
// wooden crate. Report the actual travel to the same pick surface.
export type CrateStamp<Context = Surface> = (
	ctx: Context, kind: CrateKind, x: number, y: number, phase: number, sink: number,
	job: Readonly<QueueLine['places'][number]>,
) => number | void;

type Parcel = Parameters<CrateStamp>[6];
export interface RailStart {
	readonly x: number;
	readonly y: number;
	readonly sink: number;
	readonly hidden?: true;
}
const belowInlet: RailStart = { x: inlet[0], y: inlet[1], sink: emergeDepth, hidden: true };

// Acceleration and braking occupy the ends of the stroke. Preserve the
// measured interval and keep a steady pitch through the curved section.
function roll(t: number) {
	const ramp = 0.14;
	if (t < ramp) return t * t / (2 * ramp * (1 - ramp));
	if (t > 1 - ramp) return 1 - (1 - t) ** 2 / (2 * ramp * (1 - ramp));
	return (t - ramp / 2) / (1 - ramp);
}

/** The bays are numbered from the outlet. A load still on the inlet
 * run can be in front of its neighbour even though its destination is
 * farther away. Order the actual feet, then publish contacts in exactly
 * that order. A full rail and one outgoing batch fit in this buffer. */
export class RailLoads {
	private readonly poses = Array.from({ length: 2 * track.length }, () => ({
		job: undefined as Parcel | undefined, x: 0, y: 0, depth: 0, phase: 0, sink: 0,
	}));
	private count = 0;

	private place(job: Parcel, x: number, y: number, phase: number, sink: number, depth = y) {
		let i = this.count++;
		const pose = this.poses[i];
		while (i && this.poses[i - 1].depth > depth) {
			this.poses[i] = this.poses[i - 1];
			i--;
		}
		this.poses[i] = pose;
		pose.job = job;
		pose.x = Math.round(x);
		pose.y = Math.round(y);
		pose.depth = depth;
		pose.phase = phase;
		pose.sink = sink;
	}

	draw<Context>(ctx: Context, stamp: CrateStamp<Context>, line: QueueLine, x: number, y: number,
		now: number, still: boolean, motionRate: MotionRate = 1, mount?: CrateMount, handoff = -Infinity,
		starts?: ReadonlyMap<number, RailStart>) {
		this.count = 0;
		const raised = usesRim(line);
		const parked = still && !raised && handoff > line.lastDispatch && now < handoff;
		this.sampleWaiting(line, x, y, now, still, motionRate, handoff, starts, parked);
		if (!raised && (!still || parked)) this.samplePickup(line, x, y, now, motionRate, handoff, starts, parked);
		for (let i = 0; i < this.count; i++) {
			const p = this.poses[i], job = p.job!;
			const drop = stamp(ctx, nameFor(job.kind, job.delayed), p.x, p.y, p.phase, p.sink, job);
			if (p.sink < 7) mount?.(job.id, p.x, p.y + (drop ?? Math.round(p.sink)));
		}
	}

	/** Capture the waiting cartons just before the standard rail moves them off the bed. */
	capture(line: QueueLine, now: number, motionRate: MotionRate, starts: Map<number, RailStart>) {
		this.count = 0;
		this.sampleWaiting(line, 0, 0, now, false, motionRate, -Infinity, starts);
		starts.clear();
		for (let i = 0; i < Math.min(line.depth, track.length); i++)
			starts.set(line.places[i].id, belowInlet);
		for (let i = 0; i < this.count; i++) {
			const { job, x, y, sink } = this.poses[i];
			starts.set(job!.id, { x, y, sink });
		}
	}

	private sampleWaiting(line: QueueLine, x: number, y: number, now: number, still: boolean, motionRate: MotionRate, handoff: number,
		starts?: ReadonlyMap<number, RailStart>, parked = false) {
		const raised = usesRim(line);
		if (raised) y += rim.trackY;
		const ageSincePickup = pickupAge(now, line.lastDispatch, motionRate, handoff,
			raised ? clearFrame * animationFrameMs : tipClearMs);
		const frame = elapsedFrames(ageSincePickup);
		const picking = raised && !still && line.departureCount > 0 && frame >= 0 && frame < strokes;
		let ahead = Infinity;
		for (let slot = 0; slot < track.length; slot++) {
			// Keep the original bay assignment while the rollers retract.
			// Every pickup before this slot shifts the survivor's new index by one.
			let i = slot;
			if (picking || parked) {
				let departing;
				for (let j = 0; j < line.departureCount; j++) {
					const d = line.departures[j];
					if (d.from < slot) i--;
					else if (d.from === slot) departing = d;
				}
				if (departing) {
					if (parked || frame >= clearFrame) continue;
					// Ride the rollers until they withdraw, then fall behind the lip.
					const p = track[track.length - 1 - slot];
					const lift = rim.gate.lift[Math.min(releaseFrame, frame)];
					const t = clamp((ageSincePickup / animationFrameMs - releaseFrame) / (clearFrame - releaseFrame));
					// Only the load moves below the bed. Keep the clipping
					// aperture at the roller plane, even on fractional seeks.
					const travel = lift + (26 - lift) * t * t;
					const dy = Math.min(0, Math.round(travel));
					const sink = Math.max(0, travel / 2);
					this.place(departing, x + p[0], y + p[1] + dy, 0, sink, y + p[1]);
					continue;
				}
			}
			if (i >= line.depth) continue;
			const job = line.places[i];
			const target = track[track.length - 1 - (parked ? slot : i)];
			const start = !raised && job.from >= 0 && job.movedAt <= line.lastDispatch ? starts?.get(job.id) : undefined;
			const fresh = job.from < 0 || start?.hidden;
			const origin = fresh ? inlet : track[track.length - 1 - job.from];
			const ox = start?.x ?? origin[0], oy = start?.y ?? origin[1];
			const age = ageOf(now, start ? line.lastDispatch : job.movedAt, motionRate);
			// Wait for the supports to re-engage before sliding into vacated bays.
			const hold = raised && line.departureCount && job.movedAt === line.lastDispatch ? strokes * animationFrameMs : 0;
			const elapsed = age - (fresh ? (hold || signalMs) + pitchMs * job.order : hold || 65);
			if (!still && fresh && elapsed < 0) {
				ahead = inlet[0];
				continue;
			}
			const distance = target[0] - ox;
			// Leave time for the second arrival to settle before the next pickup.
			const duration = fresh ? Math.abs(distance) * (hold ? 4 : 5.1) : Math.max(170, Math.abs(distance) * 7);
			const t = still ? 1 : clamp((elapsed - (fresh ? emergeMs : 0)) / duration);
			// Never let the next carrier overtake the one ahead while it
			// brakes at its bay. Hide a blocked lift below the intake lip.
			const position = ox + distance * (fresh ? roll(t) : smooth(t));
			const px = fresh ? Math.max(inlet[0], Math.min(position, ahead - bayPitch)) : position;
			const py = px === target[0] ? target[1] : px === ox ? oy : corner[1] - Math.abs(px) * 14 / 24;
			const space = (ahead - inlet[0]) / bayPitch;
			const sink = still ? 0 : fresh ? emergeDepth * (1 - smooth(clamp(Math.min(space, elapsed / emergeMs))))
				: (start?.sink ?? 0) * (1 - smooth(t));
			ahead = px;
			if (sink === emergeDepth) continue;
			this.place(job, x + px, y + py, 0, sink);
		}
	}

	private samplePickup(line: QueueLine, x: number, y: number, now: number, motionRate: MotionRate, handoff: number,
		starts: ReadonlyMap<number, RailStart> | undefined, parked: boolean) {
		const ageSincePickup = pickupAge(now, line.lastDispatch, motionRate, handoff, tipClearMs);
		for (let i = 0; i < line.departureCount; i++) {
			const job = line.departures[i];
			const p = track[track.length - 1 - job.from];
			const start = starts?.get(job.id);
			if (starts && (!start || start.hidden)) continue;
			if (parked) {
				this.place(job, x + p[0], y + p[1], 0, 0);
				continue;
			}
			const elapsed = ageSincePickup - (handoff > line.lastDispatch ? 0 : i * 80);
			if (elapsed >= tipClearMs) continue;
			const t = clamp(elapsed / tipReachMs);
			const fromX = start?.x ?? p[0], fromY = start?.y ?? p[1];
			const distance = outlet[0] - fromX;
			const px = fromX + distance * t;
			const depth = fromY + (outlet[1] - fromY) * t;
			const py = depth - 4 * t * (1 - t) * (8 + Math.abs(distance) * 0.15);
			const fall = clamp((elapsed - tipReachMs) / (tipClearMs - tipReachMs));
			const sink = (start?.sink ?? 0) * (1 - clamp(elapsed / 100)) + 15 * fall ** 1.65;
			this.place(job, x + px, y + py, Math.round(strokes * clamp(elapsed / 320)), sink,
				y + depth);
		}
	}
}

// A stroke plays once per handoff, including simultaneous arrivals and departures.
export function sorterPose(now: number, admitted: number, dispatched: number, still: boolean, motionRate: MotionRate = 1,
	handoff = -Infinity) {
	const at = Math.max(admitted, dispatched);
	// Open the fitted shutter by the handoff, then close it at its ordinary mechanical pace.
	const age = at === dispatched ? pickupAge(now, at, motionRate, handoff, (sorterOpen - 1) * animationFrameMs)
		: ageOf(now, at, motionRate);
	const frame = elapsedFrames(age);
	return still || age < 0 || frame >= strokes ? 0 : 1 + frame;
}
