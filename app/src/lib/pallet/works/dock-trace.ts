import type { Mark } from './types';
import type { RequestSlip } from '../../game/resources/order';
import type { SenderTrace } from './sender-trace';

interface Counterfoil {
	readonly request: RequestSlip;
	readonly until: number;
	readonly band: number;
	readonly slot: number;
	readonly visibleAt: number;
}

/** One ticket per call, even when several crews ask for the same part.
 * A reply clears its own ticket. A one-way upload ends at acceptance.
 * The shelf shows the three oldest outstanding calls in admission order. */
export class DockTrace {
	readonly pending: Counterfoil[] = [];
	readonly pockets: (Counterfoil | undefined)[] = [undefined, undefined, undefined];
	/** The stand must be down before the next dispatch or delivery. */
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
		const calls: { request: RequestSlip; start: number; until: number }[] = [];
		for (const m of marks) {
			const request = m.request;
			if (request && m.adapter) sent.set(request, m.adapter.end);
			const returned = m.pad === client && (m.op === 'reply' || m.op === 'drop') && !m.bufferFull && !m.loss;
			const refused = m.from === client && m.bufferFull === 'intake';
			const accepted = m.from === client && m.op === 'write' && m.stage === 'Ledger';
			if (!returned && !accepted && !refused) continue;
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
			calls.push({ request, start: sent.get(request) ?? request.at, until: m.at });
		}
		this.handoffs = [...handoffs].sort((a, b) => a - b);
		// Keep each ticket in one physical pocket even when its neighbour
		// clears first. Overflow can move into the first vacancy if still due.
		const free = this.pockets.map(() => -Infinity);
		for (const { request, start, until } of calls.sort((a, b) => a.start - b.start)) {
			let slot = free.findIndex((at) => at <= start);
			if (slot === -1) slot = free.indexOf(Math.min(...free));
			const visibleAt = Math.max(start, free[slot]);
			if (visibleAt >= until) continue;
			free[slot] = until;
			this.calls.push({ request, until, visibleAt, slot, band: (request.order.actual[0]?.part ?? 0) % 3 });
		}
	}

	filmsAt(at: number) {
		return this.films.get(at);
	}

	seek(now: number) {
		this.sender?.seek(now);
		if (now < this.time) this.first = this.cursor = 0;
		this.time = now;
		while (this.cursor < this.handoffs.length && this.handoffs[this.cursor] <= now) this.cursor++;
		this.next = this.handoffs[this.cursor] ?? Infinity;
		this.pending.length = 0;
		this.pockets.fill(undefined);
		while (this.first < this.calls.length && this.calls[this.first].until <= now) this.first++;
		for (let i = this.first; i < this.calls.length && this.pending.length < this.pockets.length; i++) {
			const call = this.calls[i];
			if (call.visibleAt > now) break;
			if (call.until <= now) continue;
			this.pending.push(call);
			this.pockets[call.slot] = call;
		}
	}
}
