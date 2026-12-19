import type { HostPhase } from '../../game/infrastructure/capacity';
import type { Instance } from '../../game/infrastructure/controller';
import type { ScalePolicy } from './scale-run';

interface Counts {
	sent: number;
	served: number;
	missed: number;
}

/** The first unsuccessful read can be refused before entering a CPU
 * queue, or miss its deadline after admission. Keep its own stop time. */
export interface ScaleMiss {
	ordinal: number;
	dispatched: number;
	at: number;
	source: string;
	reason: string;
	refused: boolean;
}

export interface ScaleHost extends Counts {
	phase: HostPhase | 'off';
	zone: string;
	since: number;
	until?: number;
	pod: Instance['phase'] | 'none';
	podSince: number;
	podUntil?: number;
	warm: boolean;
	reserved: boolean;
	billed: boolean;
}

/** Evidence about available slots. A pending Pod has no assigned host. */
export interface CapacityWait {
	kind: 'boot' | 'limit' | 'sold' | 'power';
	count: number;
	/** A physical socket illustrating this constraint, in controller lease order. */
	host: number;
}

const reason = { boot: 'booting', limit: 'over limit', sold: 'rentals sold out', power: 'hosts offline' };
export function capacityLabel(wait: CapacityWait) {
	if (wait.count === 1 && wait.kind === 'sold') return '1 rental sold out';
	if (wait.count === 1 && wait.kind === 'power') return '1 host offline';
	return wait.count + ' ' + reason[wait.kind];
}

export interface ScaleFrame extends Counts {
	from: number;
	until: number;
	active: number;
	desired: number;
	loadTarget?: number;
	waiting: number;
	constraints: readonly CapacityWait[];
	warming: number;
	ready: number;
	/** Online hosts with no installed Pod, excluding machines still booting. */
	vacant: number;
	starting: number;
	billed: number;
	throughput: number;
	returned: number;
	lost: number;
	down: readonly string[];
	cost: number;
	hosts: readonly ScaleHost[];
	/** Only the live sample at an exact boundary references the just-closed second. */
	closed?: ScaleFrame;
}

/** The activity lamp and the tap readout share one window. A new physical
 * state or an outcome at the boundary takes precedence over the last load. */
export function activityWindow(sample: ScaleFrame, index: number) {
	const host = sample.hosts[index];
	if (sample.closed && host.phase === 'ready' && host.pod === 'ready' &&
		host.since < sample.from && host.podSince < sample.from && !host.served && !host.missed) {
		return sample.closed;
	}
	return sample;
}

const signals = ['sent', 'served', 'missed'] as const;

/** Fourteen bytes per event. A dispatch ordinal survives rebuilding the
 * cluster, unlike a packet id allocated alongside Pods and other work. */
export class ScaleEvents {
	private times: number[] | Float64Array = [];
	private hosts: number[] | Int8Array = [];
	private kinds: number[] | Uint8Array = [];
	private ordinals: number[] | Uint32Array = [];

	record(at: number, host: number, kind: keyof Counts, ordinal: number) {
		const i = this.times.length;
		this.times[i] = at;
		this.hosts[i] = host;
		this.kinds[i] = signals.indexOf(kind);
		this.ordinals[i] = ordinal;
	}

	close() {
		this.times = new Float64Array(this.times);
		this.hosts = new Int8Array(this.hosts);
		this.kinds = new Uint8Array(this.kinds);
		this.ordinals = new Uint32Array(this.ordinals);
	}

	event(ordinal: number, dispatch: boolean) {
		for (let i = 0; i < this.times.length; i++) {
			if (this.ordinals[i] !== ordinal) continue;
			const kind = signals[this.kinds[i]];
			if ((kind === 'sent') === dispatch)
				return { at: this.times[i], host: this.hosts[i], kind };
		}
	}

	firstReturn(host: number) {
		for (let i = 0; i < this.times.length; i++) {
			if (this.hosts[i] === host && signals[this.kinds[i]] === 'served') return this.times[i];
		}
	}

	read(frame: ScaleFrame, at: number) {
		for (let i = 0; i < this.times.length && this.times[i] <= at; i++) {
			const kind = signals[this.kinds[i]], host = frame.hosts[this.hosts[i]];
			frame[kind]++;
			// An address lookup or an empty Service can fail before routing.
			if (host) host[kind]++;
		}
	}
}

/** Each frame holds the controller state for [from,until) and totals on
 * close. The live sample exposes only signals visible at the playhead. */
export class ScaleTrace {
	readonly peak: ScaleFrame;
	readonly worst: ScaleFrame;
	readonly surge: ScaleFrame;
	readonly outage?: { from: number; until: number };
	readonly total: number;
	readonly served: number;
	readonly bill: number;
	private readonly current: ScaleFrame;
	private sampled = NaN;

	constructor(
		readonly policy: ScalePolicy,
		readonly frames: readonly ScaleFrame[],
		private readonly log: readonly ScaleEvents[],
		readonly failure?: ScaleMiss,
	) {
		this.peak = frames.reduce((a, b) => b.served > a.served ? b : a);
		this.worst = frames.reduce((a, b) => b.missed > a.missed ? b : a);
		this.surge = frames.reduce((a, b) => b.sent > a.sent ? b : a);
		const cut = frames.find(f => f.down.length);
		if (cut) this.outage = {
			from: cut.from,
			until: frames.find(f => f.from > cut.from && !f.down.length)?.from ?? frames[frames.length - 1].until,
		};
		this.total = frames.reduce((sum, f) => sum + f.sent, 0);
		this.served = frames.reduce((sum, f) => sum + f.served, 0);
		this.bill = frames[frames.length - 1].cost;
		this.current = { ...frames[0], hosts: frames[0].hosts.map(h => ({ ...h })) };
	}

	get firstMiss() {
		return this.failure?.at;
	}

	/** Look up the same offered read after a refit, even if a different
	 * host answers it or another crew fails first. */
	recheck(miss: ScaleMiss) {
		const second = Math.floor(miss.dispatched / 1000);
		const start = this.log[second]?.event(miss.ordinal, true);
		if (!start || start.at !== miss.dispatched) return;
		for (let i = second; i < this.log.length; i++) {
			const end = this.log[i].event(miss.ordinal, false);
			if (end) return { ...end, ordinal: miss.ordinal, elapsed: end.at - start.at };
		}
	}

	hostWindow(now: number, index: number) {
		return activityWindow(this.at(now), index);
	}

	/** Seek the recorded transition. A scheduled boot can be interrupted,
	 * or a Pod may eventually start on a different machine. */
	nextHostChange(now: number, index: number) {
		const second = Math.floor(now / 1000);
		const current = this.frames[second]?.hosts[index];
		if (!current) return;
		for (let i = second + 1; i < this.frames.length; i++) {
			const next = this.frames[i].hosts[index];
			if (next.phase !== current.phase || next.pod !== current.pod) return this.frames[i].from;
		}
	}

	/** Readiness is a placement event. The first delivery belongs to the
	 * response log, and may never happen during this ready interval. */
	firstReturnAfterStart(now: number, index: number) {
		for (let i = Math.floor(now / 1000); i < this.frames.length; i++) {
			const host = this.frames[i].hosts[index];
			if (host?.pod !== 'ready' || host.podSince !== now) return;
			if (host.served) return this.log[i].firstReturn(index);
		}
	}

	/** Reuses a single sample per trace, including its host array. */
	at(now: number) {
		if (now === this.sampled) return this.current;
		const index = Math.max(0, Math.floor(now / 1000));
		const frame = this.frames[index], sample = this.current;
		if (!frame) return this.frames[this.frames.length - 1];
		this.sampled = now;
		const hosts = sample.hosts;
		Object.assign(sample, frame);
		sample.hosts = hosts;
		sample.closed = now === frame.from ? this.frames[index - 1] : undefined;
		sample.served = sample.sent = sample.missed = 0;
		sample.throughput = this.frames[index - 1]?.served ?? 0;
		sample.cost = this.frames[index - 1]?.cost ?? 0;
		for (let i = 0; i < hosts.length; i++) {
			const host = Object.assign(hosts[i], frame.hosts[i]);
			host.served = host.sent = host.missed = 0;
		}
		this.log[index].read(sample, now);
		sample.returned = (this.frames[index - 1]?.returned ?? 0) + sample.served;
		sample.lost = (this.frames[index - 1]?.lost ?? 0) + sample.missed;
		return sample;
	}
}
