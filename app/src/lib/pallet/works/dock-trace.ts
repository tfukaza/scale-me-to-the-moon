import type { Mark } from './types';
import type { RequestSlip } from '../../game/resources/order';
import type { SenderTrace } from './sender-trace';

interface Counterfoil {
	readonly request: RequestSlip;
	readonly start: number;
	readonly until: number;
	readonly stop: number;
}

/** One ticket per call, even when several crews ask for the same part.
 * A reply clears its own ticket. A one-way upload ends at acceptance.
 * The warehouse keeps all outstanding calls, including overlapping bursts. */
export class DockTrace {
	/** Both journal indices belong to one ticket. Its stop may be an
	 * upstream refusal even when a neighbouring call reaches the dock. */
	readonly departures = new Map<RequestSlip, { sequence: number; stop: number }>();
	readonly pending: Counterfoil[] = [];
	/** The conveyor must be clear before the next dispatch or delivery. */
	next = Infinity;
	private readonly calls: Counterfoil[] = [];
	private readonly handoffs: number[];
	private readonly films = new Map<number, number>();
	private first = 0;
	private cursor = 0;
	private time = -Infinity;

	constructor(marks: readonly Mark[], client: number, readonly sender?: SenderTrace) {
		const seen = new Set<RequestSlip>();
		const handoffs = new Set<number>();
		const sent = new Map<RequestSlip, number>();
		const calls: { request: RequestSlip; start: number; stop: number; sequence: number }[] = [];
		for (const [index, m] of marks.entries()) {
			const request = m.request;
			if (request && m.pad === client && request.at === m.at && (m.op === 'write' || m.op === 'read'))
				sent.set(request, index);
			const returned = m.pad === client && (m.op === 'reply' || m.op === 'drop') && !m.bufferFull && !m.loss;
			const refused = m.from === client && m.bufferFull === 'intake';
			const accepted = m.from === client && m.op === 'write' && m.stage === 'Ledger';
			// An upstream failure ends a real dispatch without starting the
			// return conveyor. A retry or a worker verdict alone is not a call.
			const sequence = request && sent.get(request);
			const stopped = sequence !== undefined && m.pad !== client && m.op === 'drop' && m.slip && m.retryAt === undefined;
			if (!returned && !accepted && !refused && !stopped) continue;
			if (returned && m.order) handoffs.add(m.at);
			if (!request || seen.has(request)) continue;
			// One projection print per confirmed return, independent of
			// how many source parts that request contained. Other replies
			// at this instant keep their own inspection and printer pose.
			if (!sender && returned && m.op === 'reply' && m.product === 'rendered' && m.order?.wells.length && m.slip?.complete)
				this.films.set(m.at, (this.films.get(m.at) ?? 0) + 1);
			handoffs.add(request.at);
			if (request.at >= m.at) continue;
			seen.add(request);
			const start = sequence === undefined ? request.at : marks[sequence].adapter?.end ?? request.at;
			calls.push({ request, start, stop: index, sequence: sequence ?? marks.length });
		}
		this.handoffs = [...handoffs].sort((a, b) => a - b);
		for (const { request, start, stop, sequence } of calls.sort((a, b) => a.start - b.start || a.sequence - b.sequence)) {
			if (sequence < marks.length) this.departures.set(request, { sequence, stop });
			const until = marks[stop].at;
			if (start < until) this.calls.push({ request, start, until, stop });
		}
	}

	filmsAt(at: number) {
		return this.films.get(at);
	}

	seek(now: number, through = Infinity) {
		this.sender?.seek(now);
		if (now < this.time) this.first = this.cursor = 0;
		this.time = now;
		while (this.cursor < this.handoffs.length && this.handoffs[this.cursor] <= now) this.cursor++;
		this.next = this.handoffs[this.cursor] ?? Infinity;
		this.pending.length = 0;
		while (this.first < this.calls.length && this.calls[this.first].until < now) this.first++;
		for (let i = this.first; i < this.calls.length; i++) {
			const call = this.calls[i];
			if (call.start > now) break;
			if (call.until < now || (call.until === now && call.stop <= through)) continue;
			// When stepping through a burst, a later dispatch in the same
			// millisecond cannot yet enter the warehouse ledger.
			if (call.request.at === now && (this.departures.get(call.request)?.sequence ?? -1) > through) continue;
			this.pending.push(call);
		}
	}
}
