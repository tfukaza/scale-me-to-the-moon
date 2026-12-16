import { aperture, box, stamp } from '../cargo';
import type { WorkerTrace } from './worker-trace';
import type { EncoderTrace } from './encoder';
import type { ReplayScale } from '../../game/pace';
import type { Mark } from './types';
import tools from './local-machine.json';
import bench from './task-machine.json';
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

/** The same carton arrives at the press, goes under the die and drops
 * through the outlet. Only metal in front of that carton is restored. */
export function celeryFloor(
	c: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number,
	job: Mark | undefined, ratio: number, reduced: boolean,
) {
	const step = job ? (reduced ? 12 : Math.min(23, Math.floor(24 * ratio))) : 0;
	const index = 36 + step;
	c.drawImage(sheet, (index % 6) * 160, Math.floor(index / 6) * 160, 160, 160, x - 80, y - 110, 160, 160);
	if (!step || !job) return;
	const [dx, dy, left, top] = mounts[step];
	box(c, x + dx, y + dy + 7, job.stockKey ?? job.key, job.version ?? 1);
	c.drawImage(sheet, left, top, 44, 36, x + dx - 22, y + dy - 28, 44, 36);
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
