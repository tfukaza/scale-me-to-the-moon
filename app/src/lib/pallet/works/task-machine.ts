import { aperture, box, boxSeat, stamp } from '../cargo';
import { atOffset, groundOffset, type WorkshopCamera, type WorldPoint } from './workshop-camera';
import type { StationView } from './playback';
import type { WorkerTrace } from './worker-trace';
import { paintPacketBurst } from './packet-burst';
import type { EncoderTrace } from './encoder';
import type { ReplayScale } from '../../game/pace';
import type { Mark } from './types';
import tools from './local-machine.json';
import bench from './task-machine.json';
import { film } from './parts.json';
import mounts from './celery.json';

export const taskArt = '/machines/pallet-task.png';

// Four cassettes, from the rear corner towards the operator. Their pitch
// follows the projected left wall at exactly the deck's native resolution.
const gateX = [-15, -5, 5, 15];
const gateY = [-9, -3, 3, 9];

function ease(t: number) {
	const p = Math.max(0, Math.min(1, t));
	return p * p * (3 - 2 * p);
}

// A second slot may already be busy when the visible bed clears. Give
// its parcel a full journey during the remaining measured service.
export function taskProgress(
	load: Mark, visibleSince: number, pace: ReplayScale, screen: number,
) {
	const start = pace.screenAt(visibleSince);
	const end = pace.screenAt(load.serviceEnd ?? load.until!);
	return end <= start ? 1 : Math.max(0, Math.min(1, (screen - start) / (end - start)));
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
	const ratio = typeof motion === 'number' ? motion : motion.travel;
	const count = press.poses.length;
	const step = job ? Math.min(count - 1, Math.floor(count * (reduced ? 0.5 : ratio))) : 0;
	return press.poses[step];
}

/** The same carton arrives at the press, goes under the die and drops
 * through the outlet. Only metal in front of that carton is restored. */
export function celeryFloor(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, press: Press,
	job: Mark | undefined, motion: PressMotion, reduced: boolean,
) {
	const { frame, seat, step: pressStep } = celeryPose(press, job, motion, reduced);
	stamp(c, sheet, press.pivot.x, press.pivot.y, frame);
	if (seat && job) {
		box(c, seat.x, seat.y, job.stockKey ?? job.key, job.version ?? 1);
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
			// A hidden parallel job breaks at its own socket. Never eject
			// the unrelated load passing through the visible press.
			const die = stop.visible && press.poses[12].seat;
			paintPacketBurst(c, die ? die.x : lamp.x, die ? die.y - boxSeat : lamp.y - 12, age, reduced);
		}
	}
}

/** Follow the two perpendicular roller beds. The cargo's bottom centre
 * is seven pixels below its contact point. At each end the same box
 * passes behind the near edges of the well, then behind the casing. */
function shuttle(c: CanvasRenderingContext2D, x: number, y: number, job: Mark, phase: number) {
	const leg = Math.min(phase, 1 - phase);
	const step = Math.round(24 * ease((0.42 - leg) / 0.25));
	const sink = Math.round(27 * ease(1 - leg / 0.17));
	if (sink === 27) return;
	const u = x + (phase < 0.5 ? -step : step);
	const v = y - 16 - 22 + 14 - Math.round(14 * step / 24);
	if (sink) aperture(c, u, v, 14);
	box(c, u, v + 7 + sink, job.stockKey ?? job.key, job.version ?? 1);
	if (sink) c.restore();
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
) {
	const slots = encoder?.fitting.slots ?? capacity;
	const poses = tools.machines[machine];
	const observed = activityMark?.op === 'work' && !activityMark.completesService ? activityMark : undefined;
	const load = encoder ? encoder.active : worker ? worker.active : observed;
	const visibleSince = encoder?.visibleSince ?? worker?.visibleSince;
	let phase = load && slots ? worker?.ratio ?? activity : -1;
	if (load && visibleSince !== undefined && pace && screen !== undefined)
		phase = taskProgress(load, visibleSince, pace, screen);
	if (phase >= 0 && reduced) phase = 0.5;
	stamp(c, sheet, x, y, bench.body[0]);
	if (slots && load && phase >= 0) shuttle(c, x, y, load, phase);
	// The output well keeps the five-pixel foot below its rim so the
	// film clears the hood. Any pickup owns the bed immediately.
	else if (slots && print && !load) stamp(c, print, x + 24, y - 22, film[0], 5);
	const contact = Math.round(4 * ease((0.15 - Math.abs(phase - 0.5)) / 0.08));
	stamp(c, sheet, x, y, bench.collar[contact]);
	stamp(c, sheet, x, y, bench.rim[0]);
	if (slots && load && phase >= 0 && !contact) stamp(c, sheet, x, y, bench.lamp[Number(phase > 0.5)]);
	stamp(c, local, x, y - 51, poses[slots ? 1 : 0]);
	if (slots) {
		const steps = poses.length - 3;
		const frame = phase < 0 ? 0 : Math.min(steps, 1 + Math.floor(steps * phase));
		stamp(c, local, x, y - 51, poses[2 + frame]);
	}
	for (let i = 0; i < gateX.length; i++) {
		const job = worker?.slots[i];
		let gate = i < slots ? bench.ready[0] : bench.empty[0];
		if (job && worker) {
			const run = job.urgent ? bench.quick : bench.final;
			gate = run[Math.floor((reduced ? 0.5 : worker.progress[i]) * run.length)];
		} else if (encoder && (encoder.lights & (1 << i))) {
			// A lamp only indicates occupancy. Do not borrow a different
			// slot's progress while multiple files are being encoded.
			gate = bench.final[6];
		}
		stamp(c, sheet, x + gateX[i], y + gateY[i], gate);
	}
	if (encoder) stamp(c, sheet, x, y, bench.film[Number(!!encoder.stored)]);
}
