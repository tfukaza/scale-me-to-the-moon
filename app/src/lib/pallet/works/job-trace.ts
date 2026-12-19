import type { RequestSlip } from '../../game/resources/order';
import type { Mark } from './types';
import { DockTrace } from './dock-trace';

/** A paid call starts at pickup. The worker bed receives it at mark.at.
 * A crash ends occupancy early, without reversing the provider charge. */
export interface JobWork {
	readonly job: number;
	readonly processor: 'local' | 'worker';
	readonly phase: 'batch' | 'check' | 'tool' | 'publish' | 'support' | 'backoff';
	readonly step: number;
	readonly from: number;
	readonly until: number;
	readonly tokens: number;
	readonly mark: Mark;
	readonly queue?: Mark;
	readonly retry?: boolean;
	context?: Mark;
	interrupted?: Mark;
	storage?: Mark;
}

export interface JobEvent {
	readonly at: number;
	readonly pad: number;
	readonly text: string;
	readonly kind: 'submit' | 'issued' | 'registered' | 'send' | 'snapshot' | 'received' |
		'checkpoint' | 'stop' | 'resume' | 'saved' | 'redo' |
		'queued' | 'assigned' | 'work' | 'context' | 'finished';
	readonly observer?: number;
	readonly failed?: boolean;
	readonly mark?: Mark;
	readonly work?: JobWork;
	/** Bit positions follow the order of the job's required checks. */
	readonly stamps?: number;
}

/** The broker can give a single request many delivery IDs. Associate each
 * observation with the original submission before sampling receipts. */
export class JobLog {
	readonly events: JobEvent[] = [];
	readonly work: JobWork[] = [];
	readonly marks = new Map<Mark, number | undefined>();
	constructor(
		readonly key: number,
		readonly request: RequestSlip,
		readonly client: number,
		readonly bank?: { pad: number; durable: boolean },
		readonly provider?: { pad: number; quota: number },
	) {}
	link(mark: Mark, observer?: number) {
		this.marks.set(mark, observer);
		return mark;
	}
	record(event: JobEvent) {
		if (event.mark) this.link(event.mark, event.observer);
		this.events.push(event);
	}

	active(now: number, slot?: number) {
		let blocked: JobWork | undefined;
		for (const w of this.work) {
			if (now < w.from) break;
			if (now >= w.until || (slot !== undefined && slot !== w.mark.workerSlot)) continue;
			if (w.phase !== 'backoff') return w;
			blocked = w;
		}
		return blocked;
	}
}

export interface JobStep {
	at: number;
	previous?: number;
	next?: number;
	nextReply?: number;
	event: JobEvent;
	work?: JobWork;
	tokens: number;
	reply?: Mark;
	pending?: number;
	issued?: number;
	stamps: number;
}

export function crewStatus(step?: JobStep) {
	const reply = step?.reply;
	return reply?.op === 'drop' ? '404' : reply?.order?.actual[0]?.stamp;
}

/** One crew's view of one run. SQL can commit between a poll's read
 * and delivery. Only a received answer can change the flag on the dock. */
export class JobTrack {
	readonly steps: JobStep[] = [];
	readonly marks: Mark[] = [];
	private readonly waits: Mark[] = [];
	private readonly charged: JobWork[] = [];
	private readonly backoffs: JobWork[] = [];
	private readonly stampChanges: [number[], number[], number[]] = [[], [], []];
	private readonly choices = new Map<Mark, JobStep>();
	private readonly pickups = new Map<Mark, JobStep>();
	readonly dock: DockTrace;
	readonly hasPolls: boolean;
	constructor(readonly log: JobLog, readonly observer: number) {
		const replies: Mark[] = [];
		let reply: Mark | undefined, pending: number | undefined;
		let issued: number | undefined;
		let stamps = 0, repeats = 0, tokens = 0;
		for (const [mark, who] of log.marks)
			if (who === undefined || who === observer) this.marks.push(mark);
		this.marks.sort((a, b) => a.at - b.at);
		for (const m of this.marks)
			if (m.op === 'wait' && m.until !== undefined && m.until > m.at) this.waits.push(m);
		for (const w of log.work) {
			if (w.tokens > 0) this.charged.push(w);
			if (w.phase === 'backoff') this.backoffs.push(w);
		}
		for (const e of log.events) {
			if (e.observer !== undefined && e.observer !== observer) continue;
			if (e.stamps !== undefined) stamps = e.stamps;
			if (e.kind === 'assigned' || (e.kind === 'work' && e.work?.processor === 'local'))
				tokens += e.work!.tokens;
			if (e.kind === 'send') pending = e.at;
			if (e.kind === 'issued') issued = e.at;
			if (e.kind === 'issued' || e.kind === 'received') {
				pending = undefined;
				reply = e.mark;
				if (reply) replies.push(reply);
			}
			const last = this.steps.at(-1);
			if (last?.at === e.at) {
				// The first poll can depart at the exact instant the ID arrives.
				// Keep the receipt visible while the relay closes beside it.
				if (e.kind === 'redo' && last.event.kind === 'redo') {
					// One redelivery can invalidate several checks at once.
					last.event = { ...e, text: 'Redo ' + ++repeats + ' checks' };
				} else if (e.failed || e.kind === last.event.kind || weight(e) > weight(last.event)) {
					last.event = e;
				}
				Object.assign(last, { reply, pending, issued, stamps, tokens, work: last.event.work ?? e.work ?? last.work });
			} else {
				if (last) last.next = e.at;
				repeats = 1;
				this.steps.push({ at: e.at, event: e, previous: last?.at, reply, pending, issued, stamps, work: e.work, tokens });
			}
		}
		let previousStamps = 0;
		for (const step of this.steps) {
			const changed = step.stamps ^ previousStamps;
			for (let pin = 0; pin < this.stampChanges.length; pin++)
				if (changed & (1 << pin)) this.stampChanges[pin].push(step.at);
			previousStamps = step.stamps;
		}
		let nextReply: number | undefined;
		for (let i = this.steps.length - 1; i >= 0; i--) {
			const step = this.steps[i];
			step.nextReply = nextReply;
			if (step.reply?.at === step.at && step.reply.request?.operation === 'Read') nextReply = step.at;
		}
		this.hasPolls = nextReply !== undefined;
		this.dock = new DockTrace(replies, log.client);
		// Several workers can start together. Selecting a particular receipt
		// resolves the tie without moving the playhead or hiding another cost.
		for (const e of log.events) {
			if (!e.mark || !this.owns(e.mark)) continue;
			const pickup = e.kind === 'assigned';
			if (!pickup && e.mark.at !== e.at) continue;
			const step = this.at(e.at)!;
			if (step.event !== e) (pickup ? this.pickups : this.choices).set(e.mark, { ...step, event: e, work: e.work });
		}
	}

	owns(mark?: Mark) {
		if (!mark || !this.log.marks.has(mark)) return false;
		const owner = this.log.marks.get(mark);
		return owner === undefined || owner === this.observer;
	}

	active(now: number, slot?: number) {
		return this.log.active(now, slot);
	}

	/** The bill stays on the paying machine after a crash or a save.
	 * A later unpaid step cannot move it to another worker. */
	charge(now: number, work?: JobWork) {
		for (let i = this.charged.length - 1; i >= 0; i--) {
			const last = this.charged[i];
			if (last.from <= now) return work?.tokens && work.from === last.from ? work : last;
		}
	}

	/** A poll or another successful check can occur while this slot waits. */
	backoff(now: number) {
		for (const w of this.backoffs) {
			if (w.from > now) break;
			if (now < w.until) return w;
		}
	}

	stampChangedAt(pin: number, now: number): number | undefined {
		const times = this.stampChanges[pin];
		let lo = 0, hi = times.length;
		while (lo < hi) {
			const mid = (lo + hi) >>> 1;
			if (times[mid] <= now) lo = mid + 1;
			else hi = mid;
		}
		return times[lo - 1];
	}

	/** Count only elapsed time. A newer wait can overlap an older
	 * dispatch when several checks for one request share a line. */
	waitAt(pad: number, now: number) {
		let recent: Mark | undefined;
		for (const m of this.waits) {
			if (m.at > now) break;
			if (m.pad !== pad) continue;
			if (m.until! > now) return m;
			if (!recent || m.until! > recent.until!) recent = m;
		}
		return recent;
	}

	at(now: number, chosen?: Mark): JobStep | undefined {
		// Dispatch can coincide with a sibling's checkpoint. Its receipt
		// arrives one cable hop later, but the tokens were spent at pickup.
		const pickup = chosen && this.pickups.get(chosen);
		if (pickup?.at === now) return pickup;
		const choice = chosen?.at === now ? this.choices.get(chosen) : undefined;
		if (choice) return choice;
		let lo = 0, hi = this.steps.length;
		while (lo < hi) {
			const mid = (lo + hi) >>> 1;
			if (this.steps[mid].at <= now) lo = mid + 1;
			else hi = mid;
		}
		return this.steps[lo - 1];
	}
}

function weight(event: JobEvent) {
	if (event.failed) return 4;
	switch (event.kind) {
		case 'send': return 0;
		case 'queued': case 'assigned': case 'finished': return 1;
		case 'work': case 'context': return 2;
		default: return 3;
	}
}

interface ProviderSample {
	quota: number;
	active: number;
	release?: number;
	blocked: boolean;
	slot?: number;
	until?: number;
	retry?: number;
}

/** A slot holds at most one call or backoff. Index pickup intervals rather
 * than bed arrivals, which are one hop later and may hide a refusal. */
class ProviderTrace {
	readonly slots: JobWork[][] = [];
	readonly sample: ProviderSample;
	constructor(quota: number) {
		this.sample = { quota, active: 0, blocked: false };
	}

	at(now: number) {
		const meter = this.sample;
		meter.active = 0;
		meter.release = undefined;
		let refusal: JobWork | undefined;
		for (const calls of this.slots) {
			if (!calls) continue;
			let lo = 0, hi = calls.length;
			while (lo < hi) {
				const mid = (lo + hi) >>> 1;
				if (calls[mid].from <= now) lo = mid + 1;
				else hi = mid;
			}
			const w = calls[lo - 1];
			if (!w || now >= w.until) continue;
			if (w.phase !== 'backoff') {
				meter.active++;
				if (meter.release === undefined || w.until < meter.release) meter.release = w.until;
			} else if (!refusal || refusal.from < w.from) refusal = w;
		}
		meter.blocked = !!refusal;
		meter.slot = refusal?.mark.workerSlot;
		meter.until = refusal?.until;
		meter.retry = refusal && (refusal.until - now) / (refusal.until - refusal.from);
		return meter;
	}
}

export class JobTrace {
	readonly tracks: JobTrack[] = [];
	private readonly viewers = new Map<number, Map<number, JobTrack>>();
	private readonly marks = new Map<Mark, JobTrack>();
	private readonly intervals = new Map<Mark, JobWork>();
	private readonly submissions = new Map<RequestSlip, JobTrack>();
	private readonly providers = new Map<number, ProviderTrace>();
	constructor(logs: readonly JobLog[]) {
		for (const log of logs) {
			const primary = new JobTrack(log, 0);
			this.tracks.push(primary);
			this.submissions.set(log.request, primary);
			const viewers = new Map<number, JobTrack>([[0, primary]]);
			this.viewers.set(log.key, viewers);
			for (const [mark, observer] of log.marks) {
				const who = observer ?? 0;
				let track = viewers.get(who);
				if (!track) viewers.set(who, track = new JobTrack(log, who));
				this.marks.set(mark, track);
			}
			const { provider } = log;
			if (provider && !this.providers.has(provider.pad))
				this.providers.set(provider.pad, new ProviderTrace(provider.quota));
			for (const w of log.work) {
				const slot = w.mark.workerSlot;
				if (slot !== undefined && (w.phase === 'check' || w.phase === 'support' || w.phase === 'backoff')) {
					const meter = this.providers.get(w.mark.pad);
					if (meter) (meter.slots[slot] ??= []).push(w);
				}
				for (const m of [w.mark, w.queue, w.context, w.interrupted, w.storage])
					if (m) this.intervals.set(m, w);
			}
			for (const e of log.events) if (e.mark && e.work) this.intervals.set(e.mark, e.work);
		}
		for (const meter of this.providers.values())
			for (const calls of meter.slots) calls?.sort((a, b) => a.from - b.from);
	}

	/** Reused for each seek on this pad. */
	provider(pad: number, now: number) {
		return this.providers.get(pad)?.at(now);
	}

	/** A busy provider may release a call before this worker can try
	 * again. Step through both events, even when another slot takes it. */
	nextRetryEvent(work: JobWork, now: number) {
		const release = this.provider(work.mark.pad, now)?.release;
		return Math.min(release ?? Infinity, work.until);
	}

	/** Remeasure an edited machine at the same cursor without carrying old answers. */
	refocus(track: JobTrack) {
		return this.viewers.get(track.log.key)?.get(track.observer);
	}

	owner(mark?: Mark) {
		if (!mark) return;
		return this.marks.get(mark) ?? (mark.request && this.submissions.get(mark.request));
	}

	workFor(mark?: Mark) {
		return mark && this.intervals.get(mark);
	}
}
