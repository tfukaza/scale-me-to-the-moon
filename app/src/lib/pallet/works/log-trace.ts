import type { Piece } from '../../game/resources/order';
import { arrival } from './replay-pace';
import type { Mark } from './types';

interface Ticket {
	readonly append: Mark;
	readonly part?: Piece;
}

interface Stroke {
	readonly action: NonNullable<Mark['log']>['action'];
	readonly at: number;
	readonly end: number;
	readonly ticket: Ticket;
}

// A reader examines a copy. Its pickup can light the optical jack, but
// only expiry withdraws the paper. Keep two windows onto the full roll.
// A later pickup can bring an older ticket back under either reader.
export class LogTrace {
	readonly windows: (Stroke | undefined)[] = [undefined, undefined];
	private readonly history: Stroke[] = [];
	private next = 0;
	private time = -Infinity;
	last?: Stroke;

	constructor(marks: readonly Mark[], pad: number, parts?: Map<Mark, number>) {
		const tickets = new Map<number, Ticket>();
		for (const m of marks) {
			if (m.pad !== pad || m.log?.action !== 'append' || m.cutAt !== undefined || m.cutFrom !== undefined) continue;
			const part = m.order?.actual.length === 1 ? m.order.actual[0] : undefined;
			tickets.set(m.log.entry, { append: m, part });
			if (part) parts?.set(m, part.part);
		}
		const queued = new Map<number, Mark>();
		for (const m of marks) {
			const log = m.log;
			if (!log) continue;
			const ticket = tickets.get(log.entry);
			if (!ticket) continue;
			const { action } = log;
			if (action === 'pickup' ? m.from !== pad : action !== 'skip' && m.pad !== pad) continue;
			const pickup = action === 'pickup';
			const at = pickup ? m.departed ?? m.at : m.at;
			const end = pickup ? m.cutAt ?? m.loss?.at ?? arrival(m) : at;
			this.history.push({ action, at, end, ticket });
			if (pickup && ticket.part) {
				parts?.set(m, ticket.part.part);
				if (m.op === 'wait' && m.deliveryId !== undefined) queued.set(m.deliveryId, m);
			}
		}
		// A busy press receives the copy before its reservation opens.
		// Match the end of that wait, even for two identical revisions.
		if (parts && queued.size) for (const m of marks) {
			if (m.op !== 'work' || m.deliveryId === undefined) continue;
			const wait = queued.get(m.deliveryId);
			if (wait && wait.pad === m.pad && wait.until === m.at && wait.key === m.key)
				parts.set(m, parts.get(wait)!);
		}
		this.history.sort((a, b) => a.at - b.at);
	}

	seek(now: number) {
		if (now < this.time) {
			this.next = 0;
			this.last = undefined;
			this.windows.fill(undefined);
		}
		this.time = now;
		while (this.next < this.history.length && this.history[this.next].at <= now) {
			const event = this.history[this.next++];
			const [left, right] = this.windows;
			// Keep a sheet in its own slot even when a neighbouring sheet
			// expires in the same batch. Log IDs need not be consecutive.
			let slot = left?.ticket === event.ticket ? 0 : right?.ticket === event.ticket ? 1 : -1;
			if (slot < 0) {
				if (event.action === 'expire') continue;
				if (!left || left.action === 'expire') slot = 0;
				else if (!right || right.action === 'expire') slot = 1;
				else slot = left.end <= right.end ? 0 : 1;
			}
			this.windows[slot] = this.last = event;
		}
	}
}
