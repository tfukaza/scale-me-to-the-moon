import type { RequestSlip } from '../../game/resources/order';
import type { ProgramTrace } from './roof-program';
import type { Mark, Receipt } from './types';
import type { ReplayPace } from './replay-pace';

export interface ProductionTicket {
	readonly trace: ProgramTrace;
	readonly label: string;
	queue?: Mark;
	worker?: Mark;
	local?: Mark;
	final?: Mark;
	prior?: ProductionTicket;
}

function finished(mark?: Mark): mark is Mark {
	return (mark?.op === 'reply' || mark?.op === 'write') && !!mark.slip?.complete;
}

const ms = (x: number) => Math.round(x * 100) / 100 + ' ms';

/** A publisher receipt and the finished product are independent. Pair them
 * using the original request, even when different jobs share a film number.
 * The generic scheduler already recorded who got each slot and when. */
export class ProductionTrace {
	private readonly byInput = new Map<RequestSlip, ProductionTicket>();
	private readonly tickets: ProductionTicket[] = [];
	current?: ProductionTicket;
	/** Player selection, retained when switching between the two cameras. */
	following?: ProductionTicket;
	result?: Mark;
	resultIndex?: number;
	private readonly results = new Map<Mark, number>();
	constructor(
		traces: readonly ProgramTrace[],
		receipt: Receipt,
		private readonly pads: readonly { name: string }[],
	) {
		for (const trace of traces) {
			const request = trace.submission;
			if (!request?.rendition) continue;
			const label = (trace.jobName ?? 'Job') + ' #' + request.address;
			const ticket = { trace, label };
			this.tickets.push(ticket);
			this.byInput.set(request, ticket);
		}
		const latest = new Map<number, ProductionTicket[]>();
		for (const [index, m] of receipt.marks.entries()) {
			const ticket = this.owner(m);
			if (!ticket) continue;
			if (m.request && m.order) {
				this.results.set(m, index);
				if (m.stage === 'Encoded') ticket.local = m;
				ticket.final = m;
			} else if (m.op === 'wait' && m.deliveryId === ticket.trace.id) ticket.queue = m;
			else if (m.op === 'work' && m.workerSlot !== undefined && m.from !== undefined && m.until !== undefined) {
				ticket.worker = m;
				let bank = latest.get(m.pad);
				if (!bank) latest.set(m.pad, bank = []);
				const prior = bank[m.workerSlot];
				// A gap in this slot's history rules out a continuous wait.
				if (prior && prior.worker?.until === (m.departed ?? m.at)) ticket.prior = prior;
				bank[m.workerSlot] = ticket;
			}
		}
	}

	owner(m?: Mark) {
		const request = m?.request ?? m?.inFlight;
		return request && this.byInput.get(request);
	}

	label(request: RequestSlip) {
		return this.byInput.get(request)?.label;
	}

	forTrace(trace: ProgramTrace) {
		return trace.submission && this.byInput.get(trace.submission);
	}

	/** A ticket points to the decision on its own belt. A worker replay
	 * can then start at the preceding pickup on the same physical slot. */
	watch(ticket: ProductionTicket, target: Mark, pace: ReplayPace) {
		const { worker, queue, prior } = ticket;
		if (!worker || !queue || target.at < worker.at || target === ticket.trace.outcome) return;
		let title = 'Watch job';
		let start = worker.departed ?? worker.at;
		if (target.stage === 'Blocked' || target.stage === 'Stored') {
			title = 'Watch upload';
			start = Math.max(start, pace.simulatedAt(pace.screenAt(target.at) - 1600));
		} else if (prior?.worker && queue.at < start) {
			title = 'Watch queue';
			start = Math.max(queue.at, prior.worker.departed ?? prior.worker.at);
		}
		const from = Math.max(ticket.trace.at, pace.simulatedAt(Math.max(0, pace.screenAt(start) - 350)));
		return { title, from, until: target.at };
	}

	private visible(now: number) {
		let sending: ProductionTicket | undefined, running: ProductionTicket | undefined;
		let queued: ProductionTicket | undefined, last: ProductionTicket | undefined;
		for (const job of this.tickets) {
			const { trace, worker, final, queue } = job;
			if (now < trace.at) continue;
			if (trace.outcome?.at === now || final?.at === now || job.local?.at === now) return job;
			if (final && final.at <= now) {
				if (!last || last.final!.at <= final.at) last = job;
				continue;
			}
			if ((trace.steps[0]?.arrive ?? trace.at) <= now && now < trace.end) sending = job;
			if (worker && now >= (worker.departed ?? worker.at)) {
				if (!running || worker.at > running.worker!.at) running = job;
			} else if (queue && now >= queue.at) queued ??= job;
		}
		return sending ?? running ?? queued ?? last ?? this.tickets.find(job => job.trace.at <= now);
	}

	seek(now: number, focus?: Mark) {
		const selected = this.following;
		const job = this.current = focus ? this.owner(focus)
			: selected && selected.trace.at <= now ? selected : this.visible(now);
		// A cut can block an upload before it has a producer trace.
		const copy = job && (job.final && job.final.at <= now ? job.final : job.local);
		this.result = focus?.order ? focus : copy && copy.at <= now ? copy : undefined;
		this.resultIndex = this.result && this.results.get(this.result);
	}

	/** The three wells on the inspection bench correspond to the submitted
	 * original, the returned receipt and the requested copy, in that order. */
	renditionAt(now: number, order: boolean, local: boolean) {
		const job = this.current;
		const source = job?.trace.submission ?? this.result?.request;
		if (!source?.rendition) return;
		const outcome = job?.trace.outcome;
		const receipt = outcome && !job?.trace.stop && outcome.at <= now ? outcome : undefined;
		const result = order ? undefined : local ? job?.local : this.result;
		const copy = result && result.at <= now ? result : undefined;
		const label = job?.label ?? 'Job #' + source.address;
		const refused = !job || (!!outcome && outcome.at <= now && !!job.trace.stop);
		const status = receipt && job ? 'Receipt in ' + ms(receipt.at - job.trace.at) : refused ? 'No receipt' : 'Receipt pending';
		const ready = finished(copy);
		const stamp = ready && job ? (copy.stage ?? 'Model') + ' in ' + ms(copy.at - job.trace.at) : 'No copy';
		return { source, receipt, copy, ready, refused, caption: copy ? status + ' · ' + stamp : label + ' · ' + status };
	}

	/** A producer receipt and a worker's output are separate observations.
	 * A reel may exist locally even when the archive never receives it. */
	proof(job: ProductionTicket, now: number) {
		const { final, trace } = job;
		if (now < trace.at) return;
		if (final && final.at <= now)
			return !finished(final) ? 'Missing' : final.slip?.late ? 'Late' : 'Ready';
		if (trace.due !== undefined && now > trace.due) return 'Overdue';
	}

	printed(job: ProductionTicket, now: number) {
		const copy = job.local ?? job.final;
		return finished(copy) && copy.at <= now;
	}

	handoff(now: number) {
		const job = this.current;
		if (!job || now < job.trace.at) return;
		const { at, customer, outcome, stop, due } = job.trace;
		if (!customer) return;
		const receipt = !outcome || now < outcome.at ? 'Sending' : stop ? 'No receipt' : '✓ Ticket ' + ms(outcome.at - at);
		const proof = this.proof(job, now);
		const state = proof ?? (due === undefined ? 'Waiting' : ms(Math.ceil(due - now)) + ' left');
		return { customer, receipt, state, proof, start: at, submission: job.trace.id };
	}

	private station(job: ProductionTicket) {
		const worker = job.worker!;
		return this.pads[worker.pad].name + ' · slot ' + ((worker.workerSlot ?? 0) + 1);
	}

	/** While the roof shows the current worker, the inspector keeps the
	 * customer's acknowledgement and the broker's waiting time separate. */
	receiptNote(now: number) {
		const job = this.current, ack = job?.trace.outcome;
		if (!job?.queue || !ack || job.trace.stop || ack.at >= now || this.result) return;
		const pickup = job.worker?.departed ?? job.worker?.at;
		if (pickup !== undefined && now >= pickup) return;
		const waited = now - job.queue.at;
		const receipt = 'Receipt in ' + ms(ack.at - job.trace.at);
		return waited > 0 ? receipt + ' · ' + ms(waited) + ' queued' : job.label + ' · ' + receipt;
	}

	/** No future pickup or completion is visible in a waiting ticket. */
	note(now: number) {
		const job = this.current;
		if (!job) return;
		const { label, queue, worker, trace, prior } = job;
		const final = this.result ?? job.final;
		const prefix = label + ' · ';
		const overdue = trace.due !== undefined && now > trace.due ? ' · ' + ms(now - trace.due) + ' late' : '';
		if (trace.stop && trace.outcome && trace.outcome.at <= now && !queue) return trace.outcome.text;
		if (final && final.at <= now) {
			if (final.stage === 'Blocked' || final.slip?.complete === false) return final.deliverySummary ?? final.text;
			if (final === job.local && job.final && now < job.final.at)
				return prefix + 'Sending to S3';
			if (final.stage === 'Queued' || final.stage === 'Processing') return final.text;
			const status = final.stage === 'Stored' ? 'S3' : final.stage === 'Encoded' ? 'Encoded' : 'Finished';
			const late = final.slip?.lateByMs;
			return prefix + status + ' in ' + ms(final.at - trace.at) + (late ? ' · ' + ms(late) + ' late' : '');
		}
		if (!queue || now < queue.at) return prefix + 'Dispatch';
		if (trace.outcome && now >= trace.outcome.at && (trace.stop || now === trace.outcome.at)) return trace.outcome.text;
		if (worker && (worker.departed ?? worker.at) <= now) {
			if (now < worker.at) return prefix + 'To ' + this.pads[worker.pad].name;
			return prefix + this.station(job) + overdue;
		}
		if (prior?.worker && (prior.worker.departed ?? prior.worker.at) <= now && now < prior.worker.until!)
			return prefix + 'Behind ' + prior.label + overdue;
		return prefix + 'Queued ' + ms(now - queue.at) + overdue;
	}
}
