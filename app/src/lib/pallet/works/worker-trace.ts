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
	private readonly strikes = new Set<Mark>();
	private readonly incidents: Stop[] = [];
	private readonly reported = new Set<Mark>();
	private readonly proofs = new Map<Service, Mark>();
	private readonly socketReplacements = new Map<Service, Service>();
	private readonly lastPickup: (Service | undefined)[];
	private firstIncident = 0;
	following?: Mark['request'];
	readonly alarms: (Stop | undefined)[];
	screen = 0;
	travel = 0;
	private time = -Infinity;
	readonly pickup = [-Infinity, -Infinity];
	readonly slots: (Mark | undefined)[];
	readonly finished: (Mark | undefined)[];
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
		const mounted = new Map<NonNullable<Mark['request']>, Service>();
		const previousSlots: (Service | undefined)[] = [];
		const returning = new Map<number, Stop>();
		for (const m of marks) {
			// A worker can release a result locally or send it to another
			// desk. Keep the proof on the bed that finished this delivery.
			if ((m.from ?? m.pad) === pad && m.op === 'reply' && m.slip?.complete && m.request && m.deliveryId !== undefined) {
				const job = last.get(m.deliveryId);
				if (job?.request === m.request && job.until === m.at) this.proofs.set(job, m);
			}
			if (m.pad !== pad) continue;
			// An accepted reply exposes a proof in the original bed. Finishing
			// a timer, or acknowledging the producer, cannot supply a model.
			if (m.op === 'reply' && m.request && m.slip?.complete) {
				const job = mounted.get(m.request);
				if (job && job.until === m.at) this.proofs.set(job, m);
			}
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
				if (job.inFlight?.rendition?.media === 'model') mounted.set(job.inFlight, job);
				if (job.at < release) this.overlaps.set(job, release);
				release = Math.max(release, job.until);
				if (job.deliveryId !== undefined) last.set(job.deliveryId, job);
			}
			this.services.push(job);
			const slot = job.workerSlot;
			if (slot !== undefined) {
				count = Math.max(count, slot + 1);
				if (job.stage === 'Blocked') continue;
				const prior = previousSlots[slot];
				if (prior && (prior.decodeAt !== undefined ||
					(prior.inFlight?.rendition?.media === 'model' && job.inFlight?.rendition?.media === 'model')))
					this.socketReplacements.set(prior, job);
				previousSlots[slot] = job;
			}
		}
		this.running = new Array<Service>(this.services.length);
		this.slots = new Array<Mark | undefined>(count).fill(undefined);
		this.lastPickup = new Array<Service | undefined>(count).fill(undefined);
		this.finished = new Array<Mark | undefined>(count).fill(undefined);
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

	interrupted(mark: Mark) {
		return this.strikes.has(mark);
	}

	/** The next accepted load on this bed can clear its parked proof
	 * while the actual incoming fiber is still carrying the request. */
	modelReplacement(slot: number) {
		const parked = this.lastPickup[slot];
		const next = parked && this.socketReplacements.get(parked);
		return next?.inFlight?.rendition?.media === 'model' ? next : undefined;
	}

	/** A GPU prompt can clear the socket after its stream finishes.
	 * An interrupted booking cannot drive the normal release stroke. */
	socketRelease(slot: number) {
		const job = this.lastPickup[slot];
		return job?.decodeAt !== undefined && this.time >= job.until && !this.strikes.has(job) ? job : undefined;
	}

	socketReplacement(job: Service) {
		return this.socketReplacements.get(job);
	}

	reports(mark: Mark) {
		return this.reported.has(mark);
	}

	get visibleSince() {
		const job = this.active;
		return job && (this.overlaps.get(job) ?? job.at);
	}

	/** Unlike the animated stroke, this scale advances in simulated time
	 * even during a close-up of a different operation. */
	fraction(slot: number) {
		const job = this.slots[slot];
		if (!job || job.until === undefined) return 0;
		const span = (job.attempt?.due ?? job.until) - job.at;
		return span > 0 ? Math.min(1, (this.time - job.at) / span) : 0;
	}

	seek(now: number) {
		if (now < this.time) {
			this.next = this.busy = this.firstIncident = 0;
			this.pickup.fill(-Infinity);
			this.lastPickup.fill(undefined);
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
			const slot = job.workerSlot;
			// Backoff has no load. An already displayed model stays
			// on the platen until this slot accepts its next job.
			if (slot !== undefined &&
				(job.stage !== 'Blocked' || this.lastPickup[slot]?.inFlight?.rendition?.media !== 'model'))
				this.lastPickup[slot] = job;
			if (now < job.until) this.running[this.busy++] = job;
		}

		// A close look at a nearby fiber hop can stretch a few milliseconds
		// over many frames. Space the poses evenly inside the measured run.
		this.slots.fill(undefined);
		for (let slot = 0; slot < this.lastPickup.length; slot++) {
			const job = this.lastPickup[slot];
			this.finished[slot] = job && job.until <= now ? this.proofs.get(job) : undefined;
		}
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
			// A reserved attempt advances in simulated work, even across a
			// replay slowdown. An interruption releases the slot at job.until
			// without speeding up the earlier frames to finish the job.
			const start = job.attempt ? job.at : this.pace?.screenAt(job.at) ?? job.at;
			const end = job.attempt?.due ?? this.pace?.screenAt(job.until) ?? job.until;
			const elapsed = (job.attempt ? now : current) - start;
			const ratio = end > start ? Math.min(1 - Number.EPSILON, elapsed / (end - start)) : 0;
			if (!this.owner && job.stage !== 'Blocked') {
				this.owner = job;
				this.ratio = ratio;
				if (job.attempt) this.travel = ratio;
				else {
					const visible = this.overlaps.get(job);
					const from = visible !== undefined ? (this.pace?.screenAt(visible) ?? visible) : start;
					const run = end > from ? Math.max(0, Math.min(1, (current - from) / (end - from))) : 1;
					// A failed stroke ends under the die. It never reaches the outlet.
					this.travel = this.strikes.has(job) ? run * 0.5 : run;
				}
			}
			if (slot !== undefined) {
				this.slots[slot] = job;
				this.progress[slot] = ratio;
			}
		}
	}
}
