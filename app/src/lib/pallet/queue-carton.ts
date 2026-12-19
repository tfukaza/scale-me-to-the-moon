import type { ProductionTrace } from './works/production-trace';
import type { AssemblyTrace } from './works/assembly-trace';
import type { CrateStamp } from '../factory/lunar-transit';
import type { CrateKind } from '../factory/lunar-crates';
import { aperture, apertureEdge, box } from './cargo';
import { fullModel, fullReel, gridLoad, renditionFrame } from './works/grid-cargo';
import type { ProgramReplay } from './works/roof-program';
import type { Playback } from './works/playback';
import { jobCargo, type JobCargo } from './works/job-cargo';
import { jobLoad } from './works/job-load';
import type { Mark } from './works/types';

/** Broker delivery IDs survive a retry and are distinct for each check
 * in a review. Leave an unclaimed parcel on the same registered rail. */
export function jobRail(play: Playback, sheet: HTMLImageElement): CrateStamp | undefined {
	const jobs = play.jobs;
	if (!jobs) return;
	const tickets = new Map<number, Mark>();
	for (const track of jobs.tracks) for (const m of track.marks)
		if (m.op === 'wait' && m.deliveryId !== undefined) tickets.set(m.deliveryId, m);
	return (c, kind, x, y, phase, sink, job) => {
		const mark = tickets.get(job.id);
		return paintCarton(c, kind, x, y, phase, sink, job, sheet, undefined, play.jobFocus?.owns(mark), jobLoad(jobs, mark));
	};
}

// Follow the delivery ID, including on a priority pickup from the middle
// of the rail. Two renditions with the same business key can coexist.
export function productionRail(sheet: HTMLImageElement, program?: ProgramReplay, production?: ProductionTrace): CrateStamp | undefined {
	if (!program?.options?.broker) return;
	const loads = new Map<number, number>();
	for (const host of program.hosts) for (const trace of host.traces) {
		const frame = renditionFrame(trace.submission);
		if (frame !== undefined) loads.set(trace.id, frame);
	}
	if (!loads.size) return;
	return (c, kind, x, y, phase, sink, job) =>
		paintCarton(c, kind, x, y, phase, sink, job, sheet, loads.get(job.id), production?.following?.trace.id === job.id);
}

/** Follow the same delivery on the physical belt and in the open host.
 * A selector changes only the small brass tab, never the sorting order. */
export function assemblyRail(line?: AssemblyTrace, reels?: HTMLImageElement): CrateStamp | undefined {
	if (!line) return;
	return (c, kind, x, y, phase, sink, job) => {
		const visit = line.job(job.id);
		const frame = reels && visit?.product === 'rendered' ? renditionFrame(visit.request) ?? fullReel : undefined;
		return paintCarton(c, kind, x, y, phase, sink, job, reels, frame, line.current.queued.deliveryId === job.id);
	};
}

/** A brass index tab rides on the selected case, both on the queue
 * rollers and on the receiving saddle. v is the centre of the bed. */
export function cartonTab(c: CanvasRenderingContext2D, u: number, v: number) {
	c.fillStyle = '#422b26';
	c.fillRect(u - 5, v - 20, 10, 5);
	c.fillStyle = '#ffc55d';
	c.fillRect(u - 4, v - 19, 8, 3);
	c.fillStyle = '#fff0b9';
	c.fillRect(u - 2, v - 19, 4, 2);
}

// The rail position is the centre of the rollers. The foot of the
// shared 24-pixel case is seven pixels nearer the player. Lower it
// behind the stationary rim rather than shrinking it to fit a slot.
function paintCarton(c: CanvasRenderingContext2D, kind: CrateKind, x: number, y: number,
	_phase: number, sink: number, job: Parameters<CrateStamp>[6], sheet?: HTMLImageElement, frame?: number, watching = false, load?: JobCargo) {
	const u = Math.round(x), v = Math.round(y);
	// A tall wireframe or priority tab needs to clear the front lip
	// before its first or last gate frame. Keep the same gate clock.
	const depth = frame === fullModel ? 34 : frame === fullReel ? 32 : 26;
	const drop = Math.round(sink * depth / 13);
	if (drop >= depth) return;
	if (drop) aperture(c, u, v, 12);
	if (sheet && load) jobCargo(c, sheet, u, v + 7 + drop, load, watching);
	else if (sheet && frame !== undefined) gridLoad(c, sheet, frame, u, v + drop, watching);
	else box(c, u, v + 7 + drop, job.stockKey, job.version);
	if (watching && !load && frame === undefined) cartonTab(c, u, v + drop);
	if (watching && frame === fullReel && kind === 'waiting') cartonTab(c, u, v + drop - 6);
	// Seat the service tab on the lid so the near lip covers it with the carton.
	if (kind !== 'waiting') {
		const tab = v - (frame === fullModel ? 23 : frame === fullReel ? 21 : 14) + drop;
		c.fillStyle = '#142735';
		c.fillRect(u - 4, tab, 8, 5);
		c.fillStyle = kind === 'urgent' ? '#ffb061' : '#d9adff';
		c.fillRect(u - 3, tab + 1, kind === 'delayed' ? 2 : 6, 3);
		if (kind === 'delayed') c.fillRect(u + 1, tab + 1, 2, 3);
	}
	if (drop) {
		// The shadow of the near steel edge crosses the case as it
		// passes through the opening. Follow the same half-tile diamond.
		c.fillStyle = '#0a1621cc';
		for (let dx = -12; dx < 12; dx++) {
			const edge = apertureEdge(12, dx);
			c.fillRect(u + dx, v + edge - 2, 1, 2);
		}
		c.restore();
	}
	return drop;
}
export const queueCarton: CrateStamp = paintCarton;
