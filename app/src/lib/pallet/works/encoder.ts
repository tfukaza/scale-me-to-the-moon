import type { Fitted, Mark } from './types';

interface Exposure {
	readonly job: Mark;
	readonly end: number;
	readonly port: number;
	readonly visibleSince: number;
}

/** Replay the recorded examples. The drive and the storage lift move independently.
 * A measured slot is busy from pickup until it releases the encoder. The client
 * response, storage commit, and accounting observation cannot start a motor. */
export class EncoderTrace {
	private readonly work: Exposure[] = [];
	private readonly outputs: Mark[] = [];
	private readonly reads: Mark[] = [];
	private readonly faults: Mark[] = [];
	private readonly writes: Mark[] = [];
	active?: Mark;
	visibleSince?: number;
	stored?: Mark;
	read?: Mark;
	rejected?: Mark;
	saving?: Mark;
	lights = 0;
	constructor(
		readonly fitting: NonNullable<Fitted['encoder']>,
		pad: number,
		marks: readonly Mark[],
		duration: number,
	) {
		const free = new Array<number>(fitting.slots).fill(0);
		const pending = new Set<number>();
		let release = -Infinity;
		for (const m of marks) {
			if (m.pad === pad && m.at === duration && m.stage === 'Processing' && m.completesService)
				pending.add(m.key);
		}
		for (const m of marks) {
			if (m.pad !== pad) continue;
			if (m.op === 'work' && m.until !== undefined && m.from !== undefined) {
				const port = free.findIndex((end) => end <= m.at);
				if (port < 0) continue;
				free[port] = m.until;
				// A batch can close during service. Keep the unfinished parcel
				// in the machine until the player rewinds, even at the last tick.
				const end = m.until === duration && pending.has(m.key) ? Infinity : m.until;
				// A second slot can start while the first owns the shared
				// window. Hold the window's intake until that carton leaves.
				this.work.push({ job: m, port, end, visibleSince: Math.max(release, m.at) });
				release = Math.max(release, end);
			} else if (m.op === 'read') this.reads.push(m);
			else if (m.op === 'drop') this.faults.push(m);
			else if (m.op === 'wait' && m.until !== undefined && m.waitingFor === 'write') this.writes.push(m);
			else if (fitting.archive ? m.op === 'write' : m.stage === 'Encoded' && m.slip?.complete)
				this.outputs.push(m);
		}
	}
	seek(now: number) {
		this.lights = 0;
		this.active = undefined;
		this.visibleSince = undefined;
		// Display one full-sized carton on the open carriage. The port row
		// remains independent, so a second pickup cannot erase the first.
		for (const { job, port, end, visibleSince } of this.work) {
			if (job.at > now) break;
			if (now >= end) continue;
			this.lights |= 1 << port;
			if (this.active) continue;
			this.active = job;
			this.visibleSince = visibleSince;
		}
		this.stored = latest(this.outputs, now);
		this.read = latest(this.reads, now);
		this.rejected = latest(this.faults, now);
		const pending = latest(this.writes, now);
		this.saving = pending && pending.until! > now ? pending : undefined;
	}
}

function latest(events: readonly Mark[], now: number) {
	let last = events.length;
	while (last && events[last - 1].at > now) last--;
	return events[last - 1];
}
