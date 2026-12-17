import type { ReplayScale } from '../../game/pace';
import type { Mark } from './types';

type Service = Mark & { until: number };

function timed(job: Mark): job is Service {
	return job.until !== undefined && job.until > job.at;
}

interface Stop {
	readonly mark: Mark;
	readonly start: number;
	readonly visible: boolean;
	end: number;
}

const lossSignalMs = 680;

/** A press can show one parcel at a time. Keep the oldest unfinished one
 * in view while every overlapping pickup still lights its own intake. */
export class WorkerTrace {
	private readonly services: Service[] = [];
	private readonly overlaps = new Map<Service, number>();
	private readonly running: Service[];
	private next = 0;
	private owner?: Service;
	private readonly strikes = new Set<Service>();
	private readonly incidents: Stop[] = [];
	private readonly reported = new Set<Mark>();
	private firstIncident = 0;
	readonly alarms: (Stop | undefined)[];
	screen = 0;
	travel = 0;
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
		const last = new Map<number, Service>();
		const returning = new Map<number, Stop>();
		for (const m of marks) {
			if (m.pad !== pad) continue;
			// Only this exact delivery can interrupt the stroke. Other
			// slots keep moving, even at the same simulated instant.
			if (m.op === 'drop' && m.deliveryId !== undefined && m.workerSlot !== undefined) {
				const job = last.get(m.deliveryId);
				if (job && job.workerSlot === m.workerSlot && job.until === m.at) {
					const start = pace?.screenAt(m.at) ?? m.at;
					const stop = {
						mark: m, start, end: m.retryAt === undefined ? start + lossSignalMs : Infinity,
						visible: (this.overlaps.get(job) ?? job.at) < m.at,
					};
					if (m.retryAt !== undefined) returning.set(m.deliveryId, stop);
					this.strikes.add(job);
					this.incidents.push(stop);
					this.reported.add(m);
				}
			}
			if (m.op !== 'work' || m.completesService) continue;
			// A journal cut off mid-service ends before the motor does. Park
			// the unfinished parcel at its actual phase without editing the slip.
			const job =
				m.serviceEnd !== undefined && (m.until === undefined || m.serviceEnd > m.until)
					? { ...m, until: m.serviceEnd }
					: m;
			if (!timed(job)) continue;
			if (job.deliveryId !== undefined) {
				const stop = returning.get(job.deliveryId);
				if (stop) {
					const at = job.departed ?? job.at;
					// The hook on the failed socket lets go at broker
					// departure, even when another slot takes the retry.
					stop.end = pace?.screenAt(at) ?? at;
					returning.delete(job.deliveryId);
				}
			}
			// A provider refusal occupies a socket during backoff. It
			// never owns the die or defers an overlapping productive job.
			if (job.stage !== 'Blocked') {
				if (job.at < release) this.overlaps.set(job, release);
				release = Math.max(release, job.until);
				if (job.deliveryId !== undefined) last.set(job.deliveryId, job);
			}
			this.services.push(job);
			if (job.workerSlot !== undefined) count = Math.max(count, job.workerSlot + 1);
		}
		this.running = new Array<Service>(this.services.length);
		this.slots = new Array<Mark | undefined>(count).fill(undefined);
		this.progress = new Array<number>(count).fill(0);
		this.alarms = new Array<Stop | undefined>(count).fill(undefined);
	}

	/** Observation-only machines still use their ordinary activity strokes. */
	get measured() {
		return this.services.length > 0;
	}

	get active(): Service | undefined {
		return this.owner;
	}

	reports(mark: Mark) {
		return this.reported.has(mark);
	}

	get visibleSince() {
		const job = this.active;
		return job && (this.overlaps.get(job) ?? job.at);
	}

	seek(now: number) {
		if (now < this.time) {
			this.next = this.busy = this.firstIncident = 0;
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
		this.ratio = this.travel = 0;
		this.owner = undefined;
		const current = this.screen = this.pace?.screenAt(now) ?? now;
		if (this.incidents.length) {
			this.alarms.fill(undefined);
			while (this.firstIncident < this.incidents.length &&
				this.incidents[this.firstIncident].end <= current) this.firstIncident++;
			for (let i = this.firstIncident; i < this.incidents.length && this.incidents[i].start <= current; i++) {
				const stop = this.incidents[i];
				if (current < stop.end) this.alarms[stop.mark.workerSlot!] = stop;
			}
		}
		for (let i = 0; i < this.busy; i++) {
			const job = this.running[i];
			const slot = job.workerSlot;
			if (this.owner && slot === undefined) continue;
			const start = this.pace?.screenAt(job.at) ?? job.at;
			const end = this.pace?.screenAt(job.until) ?? job.until;
			const ratio = end > start ? Math.min(1 - Number.EPSILON, (current - start) / (end - start)) : 0;
			if (!this.owner && job.stage !== 'Blocked') {
				this.owner = job;
				this.ratio = ratio;
				const visible = this.overlaps.get(job);
				const from = visible !== undefined ? (this.pace?.screenAt(visible) ?? visible) : start;
				const run = end > from ? Math.max(0, Math.min(1, (current - from) / (end - from))) : 1;
				// A failed stroke ends under the die. It never reaches the outlet.
				this.travel = this.strikes.has(job) ? run * 0.5 : run;
			}
			if (slot !== undefined) {
				this.slots[slot] = job;
				this.progress[slot] = ratio;
			}
		}
	}
}
