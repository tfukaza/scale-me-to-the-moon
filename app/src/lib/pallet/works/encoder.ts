import type { Fitted, Mark } from './types';
import { arrival, departure } from './replay-pace';

// The outlet lift and the fiber share one measured departure.
export const reelRelease = 0.55;

interface Exposure {
	readonly job: Mark;
	readonly end: number;
	readonly port: number;
	readonly visibleSince: number;
}

interface ReelDeparture {
	readonly mark: Mark;
	readonly at: number;
	readonly release: number;
	readonly end: number;
}

/** Replay the recorded examples. The drive and the storage lift move independently.
 * A measured slot is busy from pickup until it releases the encoder. The client
 * response, storage commit, and accounting observation cannot start a motor. */
export class EncoderTrace {
	private readonly work: Exposure[] = [];
	private readonly outputs: Mark[] = [];
	private readonly masters = new Map<number, Mark>();
	private readonly reads: Mark[] = [];
	private readonly faults: Mark[] = [];
	private readonly writes: Mark[] = [];
	private readonly reelDepartures: ReelDeparture[] = [];
	private readonly reelLeads = new Set<Mark>();
	active?: Mark;
	visibleSince?: number;
	stored?: Mark;
	/** A completed local master whose onward transfer was refused. */
	held?: Mark;
	reelDispatch?: ReelDeparture;
	read?: Mark;
	rejected?: Mark;
	saving?: Mark;
	/** The encoder's own carton rolls to the archive after its last
	 * press stroke. Direct uploads enter from the external port instead. */
	transfer?: Mark;
	readonly slots: (Mark | undefined)[];
	readonly progress: number[];
	lights = 0;
	constructor(
		readonly fitting: NonNullable<Fitted['encoder']>,
		pad: number,
		marks: readonly Mark[],
		duration: number,
		traffic: readonly Mark[] = [],
	) {
		const free = new Array<number>(fitting.slots).fill(0);
		this.slots = new Array(fitting.slots);
		this.progress = new Array(fitting.slots).fill(0);
		const pending = new Set<number | NonNullable<Mark['request']>>();
		let release = -Infinity;
		for (const m of marks) {
			if (m.pad === pad && m.at === duration && m.stage === 'Processing' && m.completesService)
				pending.add(m.request ?? m.key);
		}
		for (const m of marks) {
			if (m.pad !== pad) continue;
			if (m.op === 'work' && m.until !== undefined && m.from !== undefined) {
				const port = m.workerSlot ?? free.findIndex((end) => end <= m.at);
				if (port < 0 || port >= free.length) continue;
				free[port] = m.until;
				// A batch can close during service. Keep the unfinished parcel
				// in the machine until the player rewinds, even at the last tick.
				const end = m.until === duration && (m.serviceEnd !== undefined && m.serviceEnd > duration ||
					pending.has(m.inFlight ?? m.key)) ? Infinity : m.until;
				// A second slot can start while the first owns the shared
				// window. Hold the window's intake until that carton leaves.
				this.work.push({ job: m, port, end, visibleSince: Math.max(release, m.at) });
				release = Math.max(release, end);
			} else if (m.op === 'read') this.reads.push(m);
			else if (m.op === 'drop') this.faults.push(m);
			else if (m.op === 'wait' && m.until !== undefined && m.waitingFor === 'write') this.writes.push(m);
			else if (fitting.archive ? m.op === 'write' : m.stage === 'Encoded' && m.slip?.complete) {
				this.outputs.push(m);
				if (fitting.archive && m.deliveryId !== undefined) this.masters.set(m.deliveryId, m);
			}
		}
		for (const m of traffic) {
			if (m.from !== pad || m.pad === pad || m.loss || m.op !== 'write' ||
				m.product !== 'encoded' || m.request?.rendition?.media !== 'film') continue;
			const at = departure(m), arrived = arrival(m);
			if (arrived <= at) continue;
			this.reelDepartures.push({ mark: m, at, release: at + reelRelease * (arrived - at), end: arrived });
			this.reelLeads.add(m);
		}
		this.reelDepartures.sort((a, b) => a.at - b.at);
	}
	hasReelLead(mark: Mark) { return this.reelLeads.has(mark); }
	/** The proof bed can recall an earlier upload. A pending or refused
	 * upload has no master, even if the same model was saved before. */
	proof(upload?: number) {
		if (upload === undefined || !this.stored || !this.fitting.archive) return this.stored;
		const master = this.masters.get(upload);
		return master && master.at <= this.stored.at ? master : undefined;
	}
	seek(now: number) {
		this.lights = 0;
		this.slots.fill(undefined);
		this.progress.fill(0);
		this.active = undefined;
		this.visibleSince = undefined;
		// Display one full-sized carton on the open carriage. The port row
		// remains independent, so a second pickup cannot erase the first.
		for (const { job, port, end, visibleSince } of this.work) {
			if (job.at > now) break;
			if (now >= end) continue;
			this.lights |= 1 << port;
			this.slots[port] = job;
			this.progress[port] = (now - job.at) / ((job.serviceEnd ?? job.until!) - job.at);
			if (this.active) continue;
			this.active = job;
			this.visibleSince = visibleSince;
		}
		this.stored = latest(this.outputs, now);
		this.read = latest(this.reads, now);
		this.rejected = latest(this.faults, now);
		const result = this.stored;
		// A refused input never produces an output. A key alone cannot
		// distinguish the preview from the full render of the same film.
		this.held = result?.product === 'encoded' && result.request &&
			this.rejected?.stage === 'Blocked' && this.rejected.at === result.at &&
			this.rejected.request === result.request ? result : undefined;
		const reel = this.reelDepartures[through(this.reelDepartures, now) - 1];
		this.reelDispatch = reel && now < reel.end ? reel : undefined;
		const next = through(this.writes, now);
		const pending = this.writes[next - 1];
		this.saving = pending && pending.until! > now ? pending : undefined;
		// The current write owns the mouth until its release. Only then
		// can the next carton in transit advance to the first roller.
		const incoming = this.saving ?? this.writes[next];
		this.transfer = incoming?.departed !== undefined && incoming.departed <= now ? incoming : undefined;
	}
}

function latest(events: readonly Mark[], now: number) {
	return events[through(events, now) - 1];
}

function through(events: readonly { readonly at: number }[], now: number) {
	let low = 0;
	let high = events.length;
	while (low < high) {
		const mid = (low + high) >>> 1;
		if (events[mid].at <= now) low = mid + 1;
		else high = mid;
	}
	return low;
}
