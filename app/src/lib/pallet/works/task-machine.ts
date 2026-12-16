import { stamp } from '../cargo';
import type { WorkerTrace } from './worker-trace';
import type { EncoderTrace } from './encoder';
import type { ReplayPace } from './replay-pace';
import tools from './local-machine.json';
import bench from './task-machine.json';

export const taskArt = '/machines/pallet-task.png';

// Four cassettes, from the rear corner towards the operator. Their pitch
// follows the projected left wall at exactly the deck's native resolution.
const gateX = [-15, -5, 5, 15];
const gateY = [-9, -3, 3, 9];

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
	pace?: ReplayPace,
) {
	const slots = encoder?.fitting.slots ?? capacity;
	const poses = tools.machines[machine];
	let phase = worker ? worker.busy ? worker.ratio : -1 : activity;
	if (encoder) {
		phase = -1;
		const job = encoder.active;
		if (job && pace && screen !== undefined) {
			const start = pace.screenAt(job.at);
			const end = pace.screenAt(job.serviceEnd ?? job.until!);
			phase = end <= start ? 1 : Math.max(0, Math.min(1, (screen - start) / (end - start)));
		}
	}
	if (phase >= 0 && reduced) phase = 0.5;
	stamp(c, sheet, x, y, bench.body[0]);
	stamp(c, local, x, y - 20, poses[slots ? 1 : 0]);
	if (slots) {
		const steps = poses.length - 3;
		const frame = phase < 0 ? 0 : Math.min(steps, 1 + Math.floor(steps * phase));
		stamp(c, local, x, y - 20, poses[2 + frame]);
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
