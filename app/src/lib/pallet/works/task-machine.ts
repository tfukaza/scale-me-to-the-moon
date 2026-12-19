import { aperture, box, boxSeat, packet, stamp } from '../cargo';
import { atOffset, groundOffset, type WorkshopCamera, type WorldPoint } from '$lib/render/workshop-camera';
import type { StationView } from './playback';
import type { WorkerTrace } from './worker-trace';
import { paintPacketBurst } from './packet-burst';
import type { EncoderTrace } from './encoder';
import type { ReplayScale } from '../../game/pace';
import type { Mark } from './types';
import type { ScheduleTrace } from './schedule-trace';
import { gridLoad, renditionFrame } from './grid-cargo';
import tools from './local-machine.json';
import bench from './task-machine.json';
import { film } from './parts.json';
import mounts from './celery.json';
import { jobCargo, type JobCargo } from './job-cargo';
import { departure } from './replay-pace';

export const taskArt = '/machines/pallet-task.png';
export const instrumentPlate = bench.plinth[0];
export const timerCase = bench.timer[0];
export const timerHands = bench.needle;
export const timerFlag = bench.trip[0];

export function timerCard(turn: number, age: number, reduced = false) {
	// Release the waiting card with a quick pull, then wind the next
	// order up between the guides during the last third of the turn.
	const pull = reduced ? 0 : 1 - ease((age - 35) / 240);
	const feed = reduced ? Number(turn >= 0.8) : ease((turn - 0.64) / 0.3);
	return bench.orderReader[Math.round(Math.max(pull, feed) * (bench.orderReader.length - 1))];
}

const parked = { turn: -1, age: Infinity };

export function timerReader(trace: ScheduleTrace | undefined, now: number, reduced: boolean) {
	const { turn, age } = trace?.timerAt(now) ?? parked;
	return timerCard(turn, age, reduced);
}

export function drawTimer(c: CanvasRenderingContext2D, art: CanvasImageSource, x: number, y: number,
	trace: ScheduleTrace | undefined, now: number, reduced: boolean, transmitting: boolean) {
	const { turn, age } = trace?.timerAt(now) ?? parked;
	const frames = timerHands.length - 1;
	const index = turn < 0 ? 0 : reduced ? 1 : 1 + Math.min(frames - 1, Math.floor(frames * turn));
	stamp(c, art, x, y, timerCase);
	stamp(c, art, x, y, timerHands[index]);
	stamp(c, art, x, y, timerCard(turn, age, reduced));
	if (transmitting || (trace?.kind === 'controller' && age < 275)) stamp(c, art, x, y, timerFlag);
}

// Four cassettes, from the rear corner towards the operator. Their pitch
// follows the projected left wall at exactly the deck's native resolution.
const gateX = [-15, -5, 5, 15];
const gateY = [-9, -3, 3, 9];
// Two banks straddle the center fiber socket on the optical bench.
const filmX = [-18, -9, 8, 17];
const filmY = [-11, -5, 5, 10];

function ease(t: number) {
	const p = Math.max(0, Math.min(1, t));
	return p * p * (3 - 2 * p);
}

function position(screen: number, start: number, end: number) {
	return end <= start ? 1 : Math.max(0, Math.min(1, (screen - start) / (end - start)));
}

// A second slot may already be busy when the visible bed clears. Give
// its parcel a full journey during the remaining measured service.
export function taskProgress(
	load: Mark, visibleSince: number, pace: ReplayScale, screen: number,
) {
	const start = pace.screenAt(visibleSince);
	const end = pace.screenAt(load.serviceEnd ?? load.until!);
	return position(screen, start, end);
}

// All frame offsets use the feet of the machine, including the shared
// four-tile deck and the elevated press. Only the native shapes are solid.
export const pressPlate = [0, 1744, 256, 160, -128, groundOffset - 101] as const;
const pressFrames = mounts.map((_, step) => {
	const index = 36 + step;
	return [(index % 6) * 160, Math.floor(index / 6) * 160, 160, 160, -80, groundOffset - 110] as const;
});

// The dispatch atlas projects each contact relative to the press bearing.
// Register all poses once per foundation. Pose zero is the empty machine.
export function registerCelery(camera: WorkshopCamera, base: WorldPoint) {
	const pivot = camera.anchor(atOffset(base, 0, 0, 32));
	const poses = mounts.map(([dx, dy, left, top], step) => {
		const seat = step ? { x: pivot.x + dx, y: pivot.y + dy + boxSeat, left, top } : undefined;
		return { frame: pressFrames[step], seat, step };
	});
	// Same half-tile lens mounts as the service wall. The moving
	// catches sit behind the glass, fixed to the deck even on recoil.
	const main = [0, 1, 2].map(slot => camera.anchor(atOffset(base, 1, 0.5 - slot, 7)));
	const express = camera.anchor(atOffset(base, -0.5, 1, 7));
	return { pivot, poses, main, express };
}

type Press = ReturnType<typeof registerCelery>;

// The drawing and the hit area must both restart from the first visible
// frame if overlapping jobs pass the press from one worker slot to another.
type PressMotion = number | Pick<WorkerTrace, 'travel' | 'slots' | 'progress' | 'alarms' | 'screen'>;
export function celeryProgress(station: Pick<StationView, 'worker' | 'work'>, now: number, _pace: ReplayScale): PressMotion {
	const { worker, work } = station;
	if (worker) return worker;
	return work ? Math.min(0.999, Math.max(0, (now - work.mark.at) / (work.until - work.mark.at))) : 0;
}

export function celeryPose(press: Press, job: Mark | undefined, motion: PressMotion, reduced: boolean) {
	const ratio = typeof motion === 'number' ? motion :
		job?.attempt && job.workerSlot !== undefined ? motion.progress[job.workerSlot] : motion.travel;
	const count = press.poses.length;
	// Zero is empty. An accepted pickup already has a carton at the
	// inlet, even when the four-ms arrival plays back in close-up.
	// Hold at first contact. The lowest pose covers the capsule and wrench.
	const step = job ? reduced ? 9 : Math.max(1, Math.min(count - 1, Math.floor(count * ratio))) : 0;
	return press.poses[step];
}

/** The same carton arrives at the press, goes under the die and drops
 * through the outlet. Only metal in front of that carton is restored. */
export function celeryFloor(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, press: Press,
	job: Mark | undefined, motion: PressMotion, reduced: boolean,
	trays?: HTMLImageElement, load?: JobCargo, watched = false, inlet?: JobCargo,
) {
	const { frame, seat, step: pressStep } = celeryPose(press, job, motion, reduced);
	stamp(c, sheet, press.pivot.x, press.pivot.y, frame);
	// While the first copy is on the rollers the next one can wait
	// inside the intake well. Use its actual first lift pose and lip.
	const pocket = press.poses[1].seat;
	if (inlet && trays && pocket && (!seat || seat.x - pocket.x >= 24)) {
		jobCargo(c, trays, pocket.x, pocket.y, inlet);
		c.drawImage(sheet, pocket.left, pocket.top, 44, 36, pocket.x - 22, pocket.y - 35, 44, 36);
	}
	if (seat && job) {
		if (trays && load) jobCargo(c, trays, seat.x, seat.y, load, watched);
		else box(c, seat.x, seat.y, job.stockKey ?? job.key, job.version ?? 1);
		c.drawImage(sheet, seat.left, seat.top, 44, 36, seat.x - 22, seat.y - 35, 44, 36);
	}
	if (typeof motion === 'number') return;
	for (let i = 0; i < motion.slots.length; i++) {
		const stop = motion.alarms[i];
		const blocked = motion.slots[i];
		if (!stop && blocked?.stage !== 'Blocked') continue;
		const lamp = (stop?.mark ?? blocked)?.lane === 1 ? press.express : press.main[i];
		if (!lamp) continue;
		const age = stop ? motion.screen - stop.start : 0;
		const state = !stop ? 0 : stop.mark.retryAt === undefined ? 1 : 2;
		const progress = motion.progress[i];
		const t = stop ? Math.min(age, stop.end - motion.screen) / 120 : Math.min(progress, 1 - progress) * 6;
		// The first catch shares clearance with the outlet. Retract
		// into its guides as the basket passes below the front lip.
		const clearance = lamp === press.main[0] ? Math.min(4, 24 - pressStep) : 4;
		const step = reduced ? 4 : Math.min(clearance, Math.max(1, Math.floor(5 * t)));
		c.drawImage(sheet, 528 + 32 * (step + (state === 1 ? 5 : 0)), state === 2 ? 1636 : 1600,
			32, 36, lamp.x - 16, lamp.y - 27, 32, 36);
		if (stop && state === 1) {
			// Another slot can take over the die at the instant of loss.
			// Keep its cargo clear for the entire duration of the burst.
			const die = motion.slots.length === 1 && stop.visible && press.poses[12].seat;
			paintPacketBurst(c, die ? die.x : lamp.x, die ? die.y - boxSeat : lamp.y - 12, age, reduced);
		}
	}
}

/** Follow the two perpendicular roller beds. The cargo's bottom centre
 * is seven pixels below its contact point. At each end the same box
 * passes behind the near edges of the well, then behind the casing. */
function shuttle(c: CanvasRenderingContext2D, x: number, y: number, job: Mark, phase: number, cargo?: HTMLImageElement) {
	const frame = renditionFrame(job.inFlight);
	const leg = Math.min(phase, 1 - phase);
	const step = Math.round(24 * ease((0.42 - leg) / 0.25));
	// A reel transfers directly at the output sill. A blocked master
	// stays there. Keep the leader visible until the actual handoff.
	const depth = frame === undefined ? 27 : phase > 0.5 ? 0 : job.inFlight?.order.actual.length === 1 ? 11 : 18;
	const sink = Math.round(depth * ease(1 - leg / 0.17));
	if (sink === 27) return;
	const u = x + (phase < 0.5 ? -step : step);
	const v = y - 16 - 22 + 14 - Math.round(14 * step / 24);
	if (sink) aperture(c, u, v, 14);
	if (cargo && frame !== undefined) gridLoad(c, cargo, frame, u, v + sink);
	else box(c, u, v + 7 + sink, job.stockKey ?? job.key, job.version ?? 1);
	if (sink) c.restore();
}

const reelDepth = 31;
const intakeStroke = 0.17;

/** The platen and reel share the well's sill and move as one load. */
function filmBed(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, cargo: HTMLImageElement | undefined,
	x: number, y: number, side: number, sink: number, load?: number,
) {
	const [dx, dy] = bench.filmContacts[side];
	const u = x + dx, v = y - groundOffset + dy;
	if (sink) aperture(c, u, v, 15);
	stamp(c, sheet, x, y + sink, bench.filmLift[side]);
	if (cargo && load !== undefined) gridLoad(c, cargo, load, u, v + sink);
	if (sink) c.restore();
}

function filmShuttle(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, cargo: HTMLImageElement | undefined,
	x: number, y: number, load: Mark | undefined, feed: number, trace: EncoderTrace,
	screen: number | undefined, pace: ReplayScale | undefined, reduced: boolean,
) {
	const reel = load?.inFlight?.rendition?.media === 'film' ? renditionFrame(load.inFlight) : undefined;
	const receiving = reel !== undefined && feed >= 0 && feed < intakeStroke;
	const inlet = reel === undefined ? (load ? 0 : reelDepth)
		: Math.round(reelDepth * (1 - ease(feed / intakeStroke) + ease((feed - 0.34) / 0.13)));
	filmBed(c, sheet, cargo, x, y, 0, inlet, receiving ? reel : undefined);

	const dispatch = trace.reelDispatch;
	let leaving: number | undefined;
	let outlet = 0;
	if (dispatch && screen !== undefined && pace) {
		const release = pace.screenAt(dispatch.release);
		if (screen < release) leaving = renditionFrame(dispatch.mark.request, true);
		if (!reduced) {
			const stroke = screen < release
				? position(screen, pace.screenAt(dispatch.at), release)
				: 1 - position(screen, release, pace.screenAt(dispatch.end));
			outlet = Math.round(reelDepth * ease(stroke));
		}
	}
	const held = feed <= 0.6 ? renditionFrame(trace.held?.request, true) : undefined;
	filmBed(c, sheet, cargo, x, y, 1, outlet, leaving ?? held);

	if (!cargo || reel === undefined || receiving) return;
	const leg = Math.min(feed, 1 - feed);
	const step = Math.round(24 * ease((0.42 - leg) / 0.25));
	gridLoad(c, cargo, reel, x + (feed < 0.5 ? -step : step),
		y - groundOffset + bench.filmContacts[0][1] + 14 - Math.round(14 * step / 24));
}

export const renderBeds = [
	{ closed: bench.shutterL[0], bed: bench.platenL, back: bench.gripFarL, front: bench.gripNearL,
		well: bench.wellL[0], lip: bench.wellLipL[0],
		head: bench.projectorL, dial: bench.dialL, tag: bench.tagL[0] },
	{ closed: bench.shutterR[0], bed: bench.platenR, back: bench.gripFarR, front: bench.gripNearR,
		well: bench.wellR[0], lip: bench.wellLipR[0],
		head: bench.projectorR, dial: bench.dialR, tag: bench.tagR[0] },
];

export const renderLevels = (slots: number) => Math.max(1, Math.ceil(slots / renderBeds.length));
const topOfDrive = Math.min(...tools.machines.blender.map(frame => frame[5]));
export function modelHeadroom(slots: number) {
	return groundOffset + (renderLevels(slots) - 1) * bench.model.tier + bench.model.crown - topOfDrive;
}

function lensSweep(job: Mark, phase: number, pace?: ReplayScale) {
	const span = pace && job.until ? pace.screenAt(job.until) - pace.screenAt(job.at) : 0;
	return phase * Math.max(1, Math.round(span / 1100)) % 1;
}

// Keep the rotating upper casting and its click target on the same
// phase. The oldest active job carries the common drive until release.
export function modelDrive(worker: WorkerTrace | undefined, reduced: boolean, pace?: ReplayScale) {
	const poses = tools.machines.blender;
	const job = worker?.active;
	if (!worker || !job) return poses[2];
	const sweep = lensSweep(job, reduced ? 0.5 : worker.ratio, pace);
	return poses[3 + Math.floor(sweep * (poses.length - 3))];
}

export function bedLift(phase: number) {
	return Math.round(4 * ease(Math.min(phase, 1 - phase) * 7));
}

const gripLimit = bench.gripNearL.length - 1;
export function bedGrip(phase: number) {
	return Math.round(gripLimit * ease((Math.min(phase, 1 - phase) - 0.02) * 11));
}

export function scanHead(job: Mark, phase: number, pace?: ReplayScale) {
	if (bedGrip(phase) < gripLimit) return 0;
	const sweep = lensSweep(job, phase, pace);
	return (job.inFlight?.order.actual.length === 1 ? 1 : 10) + Math.round(8 * (1 - Math.abs(2 * sweep - 1)));
}

const modelWellDepth = 34;

/** Spend the start of service raising the accepted load out of the well.
 * Short scans leave the majority of their interval for the optical stroke. */
export function modelIntakeShare(job: Mark | undefined, pace?: ReplayScale) {
	if (job?.inFlight?.rendition?.media !== 'model' || job.stage === 'Blocked') return 0;
	const span = pace && job.until !== undefined ? pace.screenAt(job.until) - pace.screenAt(job.at) : 0;
	return span > 0 ? Math.min(0.32, 235 / span) : 0.16;
}

export function modelScanPhase(worker: WorkerTrace | undefined, slot: number, intake: number, reduced: boolean) {
	const job = worker?.slots[slot];
	if (!worker || !job || job.stage === 'Blocked') return 0;
	return reduced ? 0.5 : Math.max(0, (worker.progress[slot] - intake) / (1 - intake));
}

export function modelBedSink(
	worker: WorkerTrace | undefined, slot: number, intake: number, reduced: boolean, pace?: ReplayScale,
) {
	if (!worker) return modelWellDepth;
	const job = worker.slots[slot];
	if (job && job.stage !== 'Blocked')
		return intake && !reduced ? Math.round(modelWellDepth * (1 - ease(worker.progress[slot] / intake))) : 0;
	const proof = worker.finished[slot];
	if (!proof) return modelWellDepth;
	const next = worker.modelReplacement(slot);
	if (reduced || next?.from === undefined || !pace) return 0;
	const start = Math.max(proof.at, departure(next));
	return start < next.at ? Math.round(modelWellDepth * ease(position(worker.screen, pace.screenAt(start), pace.screenAt(next.at)))) : 0;
}

// A live slot owns its pallet from pickup to reply. Nothing has to wait
// for the neighbouring worker to finish before it can use its chamber.
function modelFloor(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, local: HTMLImageElement,
	x: number, y: number, slots: number, worker: WorkerTrace | undefined,
	reduced: boolean, cargo?: HTMLImageElement, pace?: ReplayScale,
) {
	stamp(c, sheet, x, y, bench.modelBase[0]);
	const levels = renderLevels(slots);
	const poses = tools.machines.blender;
	for (let level = 0; level < levels; level++) {
		const cy = y - level * bench.model.tier;
		stamp(c, sheet, x, cy, bench.modelTier[0]);
		for (let side = 0; side < renderBeds.length; side++) {
			const mount = renderBeds[side];
			const slot = level * renderBeds.length + side;
			if (slot >= slots) {
				stamp(c, sheet, x, cy, mount.closed);
				continue;
			}
			const active = worker?.slots[slot];
			const job = active?.stage === 'Blocked' ? undefined : active;
			const proof = worker?.finished[slot];
			const request = job?.inFlight ?? proof?.request;
			const intake = modelIntakeShare(job, pace);
			const sink = modelBedSink(worker, slot, intake, reduced, pace);
			let lift = 0, grip = 0, head = 0, dial = proof ? 1 : 0;
			if (job && worker) {
				// The motion is eased across the worker's own interval. The
				// moving scale below it reads actual elapsed service instead.
				const phase = modelScanPhase(worker, slot, intake, reduced);
				const single = request?.order.actual.length === 1;
				lift = bedLift(phase);
				grip = bedGrip(phase);
				head = scanHead(job, phase, pace);
				dial = (single ? 2 : 12) + Math.min(9, Math.floor(10 * worker.fraction(slot)));
			}
			stamp(c, sheet, x, cy, mount.well);
			const [dx, dy] = bench.model.contacts[lift][side];
			const px = x + dx, py = cy - groundOffset + dy;
			if (sink) aperture(c, px, py, 18);
			stamp(c, sheet, x, cy + sink, mount.bed[lift]);
			stamp(c, sheet, x, cy - lift + sink, mount.back[grip]);
			const frame = renditionFrame(request, !!proof);
			if (frame !== undefined && cargo) gridLoad(c, cargo, frame, px, py + sink);
			else if (job) packet(c, px, py + 5 + sink, job.stockKey ?? job.key, true);
			stamp(c, sheet, x, cy - lift + sink, mount.front[grip]);
			if (sink) c.restore();
			stamp(c, sheet, x, cy, mount.lip);
			stamp(c, sheet, x, cy, mount.head[head]);
			stamp(c, sheet, x, cy, mount.dial[dial]);
			if (request && request === worker?.following) stamp(c, sheet, x, cy, mount.tag);
		}
	}
	const top = y - (levels - 1) * bench.model.tier;
	stamp(c, sheet, x, top, bench.modelCap[0]);
	stamp(c, local, x, top - bench.model.crown, poses[slots ? 1 : 0]);
	if (slots) stamp(c, local, x, top - bench.model.crown, modelDrive(worker, reduced, pace));
}

/** The host's removable tool, now bolted onto its own two-tile chassis.
 * The right side stays open for the queue lenses or the local film bin. */
export function taskFloor(
	c: CanvasRenderingContext2D,
	sheet: HTMLImageElement,
	local: HTMLImageElement,
	x: number,
	y: number,
	machine: 'blender' | 'ffmpeg',
	capacity: number,
	worker: WorkerTrace | undefined,
	reduced: boolean,
	activity = -1,
	encoder?: EncoderTrace,
	screen?: number,
	pace?: ReplayScale,
	activityMark?: Mark,
	print?: HTMLImageElement,
	cargo?: HTMLImageElement,
) {
	if (machine === 'blender' && !encoder)
		return modelFloor(c, sheet, local, x, y, capacity, worker, reduced, cargo, pace);
	const slots = encoder?.fitting.slots ?? capacity;
	const poses = tools.machines[machine];
	const observed = activityMark?.op === 'work' && !activityMark.completesService ? activityMark : undefined;
	const load = encoder ? encoder.active : worker ? worker.active : observed;
	const optical = machine === 'ffmpeg' && !!encoder;
	const reel = load?.inFlight?.rendition?.media === 'film';
	const head = y - (optical ? 63 : 51);
	// A parallel slot can already be exposing film when the previous
	// reel clears. Keep its original phase instead of replaying intake.
	const visibleSince = reel ? load.at : encoder?.visibleSince ?? worker?.visibleSince;
	let phase = load && slots ? worker?.ratio ?? activity : -1;
	if (reduced && load && slots) phase = 0.5;
	let feed = phase;
	if (load && visibleSince !== undefined && pace && screen !== undefined && !reduced) {
		const start = pace.screenAt(visibleSince);
		const finish = load.serviceEnd ?? load.until!;
		const stop = pace.screenAt(finish);
		const span = stop - start;
		phase = feed = position(screen, start, stop);
		if (load.inFlight?.rendition && span > 0) {
			// Close-ups on the producer can consume most of an encode's
			// screen time. Keep the hub engaged until the actual work is
			// nearly done, with the take-up spindle turning above it.
			const stroke = Math.min(reel ? 440 : 580, span / 2);
			const release = reel ? Math.max(stop - stroke, pace.screenAt(finish - 0.35 * (finish - load.at))) : stop - stroke;
			feed = screen < start + stroke ? (screen - start) / stroke * 0.5
				: screen > release ? 1 - (stop - screen) / (stop - release) * 0.5 : 0.5;
			if (reel) phase = phase * Math.max(1, Math.round(span / 1200)) % 1;
		}
	}
	stamp(c, sheet, x, y, (optical ? bench.reelBody : bench.body)[0]);
	if (optical) {
		filmShuttle(c, sheet, cargo, x, y, slots ? load : undefined, feed, encoder, screen, pace, reduced);
	}
	if (slots && load && feed >= 0 && (!optical || !reel)) shuttle(c, x, y, load, feed, cargo);
	// The output well keeps the five-pixel foot below its rim so the
	// film clears the hood. Any pickup owns the bed immediately.
	else if (slots && print && !load) stamp(c, print, x + 24, y - 22, film[0], 5);
	const contact = optical ? Math.round(8 * ease((0.09 - Math.abs(feed - 0.5)) / 0.07))
		: Math.round(4 * ease((0.15 - Math.abs(feed - 0.5)) / 0.08));
	if (optical) {
		const reach = load?.inFlight?.order.actual.length === 1 ? contact : Math.round(contact / 2);
		stamp(c, sheet, x, y, bench.reader[reach]);
	} else stamp(c, sheet, x, y, bench.collar[contact]);
	stamp(c, sheet, x, y, (optical ? bench.reelRim : bench.rim)[0]);
	if (slots && load && phase >= 0 && !contact) stamp(c, sheet, x, y, bench.lamp[Number(feed > 0.5)]);
	stamp(c, local, x, head, poses[slots ? 1 : 0]);
	if (slots) {
		const steps = poses.length - 3;
		const frame = phase < 0 ? 0 : Math.min(steps, 1 + Math.floor(steps * phase));
		stamp(c, local, x, head, poses[2 + frame]);
	}
	const drive = encoder ?? worker;
	const dx = optical ? filmX : gateX, dy = optical ? filmY : gateY;
	for (let i = 0; i < dx.length; i++) {
		const job = drive?.slots[i];
		let gate = i < slots ? bench.ready[0] : bench.empty[0];
		if (job && drive) {
			const single = job.inFlight?.order.actual.length === 1;
			const run = job.inFlight?.rendition?.media === 'film'
				? (single ? bench.spool : bench.stack)
				: (encoder ? single : job.urgent) ? bench.quick : bench.final;
			const progress = reduced && !encoder ? 0.5 : drive.progress[i];
			gate = run[Math.min(run.length - 1, Math.floor(progress * run.length))];
		}
		stamp(c, sheet, x + dx[i], y + dy[i], gate);
	}
	if (encoder) stamp(c, sheet, x, y, bench.film[encoder.held ? 2 : Number(!!encoder.stored)]);
}
