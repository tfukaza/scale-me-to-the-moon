import type { Mark } from './types';
import type { RequestSlip } from '../../game/resources/order';

interface Counterfoil {
	readonly request: RequestSlip;
	readonly until: number;
	readonly band: number;
}

/** One ticket per call, even when several crews ask for the same part.
 * A reply clears its own ticket. A one-way upload ends at acceptance.
 * The shelf shows the three oldest outstanding calls in admission order. */
export class DockTrace {
	readonly pending: Counterfoil[] = [];
	private readonly calls: Counterfoil[] = [];
	private first = 0;
	private time = -Infinity;

	constructor(marks: readonly Mark[], client: number) {
		const seen = new Set<RequestSlip>();
		for (const m of marks) {
			const request = m.request;
			if (!request || seen.has(request) || request.at >= m.at) continue;
			const returned = m.pad === client && (m.op === 'reply' || m.op === 'drop');
			const accepted = m.from === client && m.op === 'write' && m.stage === 'Ledger';
			if (!returned && !accepted) continue;
			seen.add(request);
			this.calls.push({ request, until: m.at, band: (request.order.actual[0]?.part ?? 0) % 3 });
		}
		this.calls.sort((a, b) => a.request.at - b.request.at);
	}

	seek(now: number) {
		if (now < this.time) this.first = 0;
		this.time = now;
		this.pending.length = 0;
		while (this.first < this.calls.length && this.calls[this.first].until <= now) this.first++;
		for (let i = this.first; i < this.calls.length && this.pending.length < 3; i++) {
			const call = this.calls[i];
			if (call.request.at > now) break;
			if (call.until > now) this.pending.push(call);
		}
	}
}
