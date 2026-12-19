import type { DispatchReplay, DispatchTicket } from './dispatch-board';
import type { Mark, Receipt } from './types';

export interface DispatchWindow {
	dispatch: DispatchTicket;
	from: number;
	until: number;
	title: string;
	index?: number;
}

/** A sampled request can change position or disappear after a refit. Match
 * the crew's input, never the reply, branch, printed label or packet ID.
 * A background batch has no public submission and cannot stand in for one. */
function submission(ticket: DispatchTicket) {
	const start = ticket.stops[0];
	if (start?.contact !== 'send') return;
	return ticket.marks.find(m => m.at === start.at && m.request?.at === start.at &&
		(m.op === 'read' || m.op === 'write'));
}

function counterpart(ticket: DispatchTicket, log: DispatchReplay) {
	const original = submission(ticket);
	const a = original?.request;
	if (!a) return;
	let match: DispatchTicket | undefined;
	for (const lane of log.lanes) {
		for (const next of lane.tickets) {
			// Builds retain every offer, including simultaneous uploads of
			// the same parts. Other traffic has no reliable sample ordinal.
			if (next.stops[0]?.at !== a.at || next.build?.index !== ticket.build?.index) continue;
			const offered = submission(next);
			const b = offered?.request;
			if (!b || offered.key !== original.key || a.operation !== b.operation || a.object !== b.object ||
				a.address !== b.address || a.recipient !== b.recipient || a.rendition?.media !== b.rendition?.media ||
				a.order.actual.length !== b.order.actual.length) continue;
			if (!a.order.actual.every((part, i) => {
				const other = b.order.actual[i];
				return part.part === other.part && part.key === other.key && part.revision === other.revision &&
					part.cargo === other.cargo && part.stamp === other.stamp;
			})) continue;
			// Do not guess between indistinguishable simultaneous samples.
			if (match) return;
			match = next;
		}
	}
	return match;
}

/** Only a delivered response can be compared. The application wait is
 * measured before service, separate from the round trip to the customer. */
function delivery(ticket: DispatchTicket) {
	const reply = ticket.stops.find(s => s.phase === 'receipt' && s.contact === 'reply');
	if (!reply) return;
	const wait = ticket.stops.find(s => s.phase === 'wait');
	return {
		at: reply.at,
		elapsed: reply.at - ticket.stops[0].at,
		wait: wait?.until !== undefined ? wait.until - wait.at : 0,
	};
}

/** Bind the journal, crew lift and selector to the same recorded visit.
 * Model numbers can repeat. Background work can outlive its caller. */
export class DispatchTrace {
	private readonly byMark = new Map<Mark, DispatchTicket>();
	private readonly byId = new Map<number, DispatchTicket>();
	private readonly lanes = new Map<DispatchTicket, number>();
	private readonly indexes = new Map<Mark, number>();
	readonly issue?: DispatchTicket;
	pinned?: DispatchTicket;
	current?: DispatchTicket;
	reply?: Mark;
	outbound?: Mark;

	constructor(readonly log: DispatchReplay, receipt: Receipt, problem?: Mark) {
		for (const [i, m] of receipt.marks.entries()) this.indexes.set(m, i);
		for (const [i, lane] of log.lanes.entries()) {
			for (const t of lane.tickets) {
				this.lanes.set(t, i);
				this.byId.set(t.id, t);
				for (const m of t.marks) this.byMark.set(m, t);
			}
		}
		if (problem) this.issue = this.byMark.get(problem);
	}

	get buildId() {
		return this.current?.build ? this.current.id : undefined;
	}

	lane(ticket: DispatchTicket) {
		return this.lanes.get(ticket)!;
	}

	holder(ticket: DispatchTicket, now: number) {
		const wait = ticket.stops.find(s => s.heldBy !== undefined && s.at <= now);
		return wait?.heldBy !== undefined ? this.byId.get(wait.heldBy) : undefined;
	}

	refit(previous?: DispatchTicket) {
		return previous && counterpart(previous, this.log);
	}

	prior(ticket: DispatchTicket, previous?: Receipt) {
		if (previous?.dispatch && previous.dispatch !== this.log) return counterpart(ticket, previous.dispatch);
	}

	compare(ticket: DispatchTicket, previous: DispatchTicket) {
		const was = delivery(previous);
		const now = delivery(ticket);
		if (!was || !now || (was.wait === now.wait && was.elapsed === now.elapsed)) return;
		return { was, now };
	}

	/** Auto-follow only a previously unfinished build that reached storage. */
	repaired(previous: Receipt, index: number) {
		const mark = previous.marks[index];
		if (!mark) return;
		for (const old of previous.dispatch?.lanes ?? []) {
			const prior = old.tickets.find(t => t.marks.includes(mark));
			if (!prior?.build || prior.build.saved !== undefined) continue;
			const next = this.refit(prior);
			if (next?.build?.saved !== undefined) return next;
		}
	}

	proof(reply?: Mark) {
		const build = reply && this.byMark.get(reply)?.build;
		if (!build || reply.at !== build.receipt) return;
		if (build.accepted !== undefined) return 'claim';
		if (build.saved !== undefined && build.saved <= reply.at) return 'package';
	}

	watch(dispatch: DispatchTicket, at?: number): DispatchWindow {
		const final = dispatch.stops[dispatch.stops.length - 1];
		const until = at ?? final.at;
		const mark = dispatch.stops.findLast(s => s.at === until && s.mark)?.mark;
		return { dispatch, from: at ?? dispatch.stops[0].at, until,
			title: 'Watch ' + dispatch.label, index: mark && this.indexes.get(mark) };
	}

	seek(now: number, mark?: Mark) {
		const t = this.current = this.pinned ?? (mark && this.byMark.get(mark));
		this.reply = this.outbound = undefined;
		if (!t) return;
		for (const m of t.marks) {
			if (m.pad !== 0 || m.at > now) continue;
			if (m.op === 'reply' && m.order) this.reply = m;
			if ((m.op === 'read' || m.op === 'write') && m.request?.at === m.at) this.outbound = m;
		}
	}
}
