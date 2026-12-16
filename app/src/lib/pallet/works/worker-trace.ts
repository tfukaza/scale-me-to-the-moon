import type { ReplayScale } from '../../game/pace';
import type { Mark } from './types';

type Service = Mark & { until: number };

function timed(job: Mark): job is Service {
	return job.until !== undefined && job.until > job.at;
}

/** A press can show one parcel at a time. Keep the oldest unfinished one
 * in view while every overlapping pickup still lights its own intake. */
export class WorkerTrace {
	private readonly services: Service[] = [];
	private readonly overlaps = new Map<Service, number>();
	private readonly running: Service[];
	private next = 0;
	private time = -Infinity;
	readonly pickup = [-Infinity, -Infinity];
	readonly slots: (Mark | undefined)[];
	readonly progress: number[];
	busy = 0;
	ratio = 0;

	constructor(
		pad: number,
		marks: readonly Mark[],
		private readonly pace?: ReplayScale,
	) {
		let count = 0;
		let release = -Infinity;
		for (const m of marks) {
			if (m.pad !== pad || m.op !== 'work' || m.completesService) continue;
			// A journal cut off mid-service ends before the motor does. Park
			// the unfinished parcel at its actual phase without editing the slip.
			const job =
				m.serviceEnd !== undefined && (m.until === undefined || m.serviceEnd > m.until)
					? { ...m, until: m.serviceEnd }
					: m;
			if (!timed(job)) continue;
			// The first unfinished service owns the single cutaway. Other
			// jobs already have their own cassette and real service progress.
			if (job.at < release && job.until > release) this.overlaps.set(job, release);
			release = Math.max(release, job.until);
			this.services.push(job);
			if (job.workerSlot !== undefined) count = Math.max(count, job.workerSlot + 1);
		}
		this.running = new Array<Service>(this.services.length);
		this.slots = new Array<Mark | undefined>(count).fill(undefined);
		this.progress = new Array<number>(count).fill(0);
	}

	/** Observation-only machines still use their ordinary activity strokes. */
	get measured() {
		return this.services.length > 0;
	}

	get active(): Service | undefined {
		return this.busy ? this.running[0] : undefined;
	}

	get visibleSince() {
		const job = this.active;
		return job && (this.overlaps.get(job) ?? job.at);
	}

	seek(now: number) {
		if (now < this.time) {
			this.next = this.busy = 0;
			this.pickup.fill(-Infinity);
		}
		this.time = now;
		let keep = 0;
		for (let i = 0; i < this.busy; i++) {
			const job = this.running[i];
			if (now < job.until) this.running[keep++] = job;
		}
		this.busy = keep;
		while (this.next < this.services.length && this.services[this.next].at <= now) {
			const job = this.services[this.next++];
			if (job.lane !== undefined) this.pickup[job.lane] = job.at;
			if (now < job.until) this.running[this.busy++] = job;
		}

		// A close look at a nearby fiber hop can stretch a few milliseconds
		// over many frames. Space the poses evenly inside the measured run.
		this.slots.fill(undefined);
		this.progress.fill(0);
		this.ratio = 0;
		if (!this.busy) return;
		const current = this.pace?.screenAt(now) ?? now;
		for (let i = 0; i < this.busy; i++) {
			const job = this.running[i];
			const slot = job.workerSlot;
			if (i && slot === undefined) continue;
			const start = this.pace?.screenAt(job.at) ?? job.at;
			const end = this.pace?.screenAt(job.until) ?? job.until;
			const ratio = end > start ? Math.min(1 - Number.EPSILON, (current - start) / (end - start)) : 0;
			if (!i) this.ratio = ratio;
			if (slot !== undefined) {
				this.slots[slot] = job;
				this.progress[slot] = ratio;
			}
		}
	}
}
