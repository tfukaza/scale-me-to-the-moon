import type { InferenceStream } from '../../campaign/ai-workload';
import type { RequestSlip } from '../../game/resources/order';
import type { ReplayScale } from '../../game/pace';
import type { Mark } from './types';

export interface StreamTicket {
	readonly key: number;
	readonly request: RequestSlip;
	readonly client: number;
	readonly label: string;
	readonly count: number;
	queue?: Mark;
	service?: Mark;
	stream?: InferenceStream;
	first?: Mark;
	delivery?: Mark;
}

export type StreamStop = 'queue' | 'service' | 'first' | 'delivery';
const stops: readonly StreamStop[] = ['queue', 'service', 'first', 'delivery'];

/** A worker can release its slot before its last token reaches the pad.
 * Only the customer's actual final reply can put cargo on the lift. */
export class StreamTrace {
	private readonly byKey = new Map<number, StreamTicket>();
	private readonly handoffs: { at: number; ticket: StreamTicket }[] = [];
	readonly client: number;
	current?: StreamTicket;
	tracked?: StreamTicket;
	received = 0;
	reply?: Mark;

	constructor(readonly tickets: readonly StreamTicket[], private readonly close: number, pace: ReplayScale) {
		this.client = tickets[0].client;
		for (const ticket of tickets) {
			this.byKey.set(ticket.key, ticket);
			for (const mark of [ticket.first, ticket.delivery]) {
				if (mark) this.handoffs.push({ at: mark.at, ticket });
			}
		}
		this.handoffs.sort((a, b) => a.at - b.at);
		// Allow time for a finished part to rise and settle. If a longer
		// reply is still printing, return to it between handoffs.
		const active = new Set<StreamTicket>();
		const resume = [];
		for (let i = 0; i < this.handoffs.length; i++) {
			const { at, ticket } = this.handoffs[i];
			if (ticket.delivery?.at !== at) {
				active.add(ticket);
				continue;
			}
			active.delete(ticket);
			const back = pace.simulatedAt(pace.screenAt(at) + 540);
			if (back >= (this.handoffs[i + 1]?.at ?? close)) continue;
			let latest: StreamTicket | undefined;
			for (const open of active) latest = open;
			if (latest) resume.push({ at: back, ticket: latest });
		}
		this.handoffs.push(...resume);
		this.handoffs.sort((a, b) => a.at - b.at);
	}

	get(key?: number) {
		return key === undefined ? undefined : this.byKey.get(key);
	}

	/** Sample intermediate emissions on the same fiber, at most twelve
	 * per reply. These pulses never enter the journal or pace calculation. */
	traffic(marks: readonly Mark[]) {
		const visible = [...marks];
		for (const { first, stream } of this.tickets) {
			if (!first || !stream) continue;
			const stride = Math.ceil(stream.count / 12);
			const sent = Math.min(stream.count - 1, stream.sentBefore(this.close));
			for (let i = stride; i < sent; i += stride) {
				const offset = i * stream.period;
				visible.push({
					at: stream.firstReceived + offset, departed: stream.firstSent + offset,
					op: 'reply', from: first.from, pad: first.pad, key: first.key, text: '',
				});
			}
		}
		return visible;
	}

	/** The live view follows the latest reply. A deliberate step always
	 * selects that call, even if another reply arrived in the same instant. */
	seek(now: number, selected?: number, dispatch?: Mark) {
		this.tracked = this.get(selected);
		let ticket = this.tracked;
		if (!ticket) {
			let lo = 0, hi = this.handoffs.length;
			while (lo < hi) {
				const mid = (lo + hi) >>> 1;
				if (this.handoffs[mid].at <= now) lo = mid + 1;
				else hi = mid;
			}
			const handoff = this.handoffs[lo - 1];
			ticket = handoff?.ticket;
			// A later submission takes over an idle lift, never an active stream.
			if (!ticket || (ticket.delivery && ticket.delivery.at <= now && dispatch && dispatch.at > ticket.delivery.at))
				ticket = this.get(dispatch?.key) ?? this.tickets[0];
		}
		this.current = ticket;
		this.received = ticket.stream?.receivedAt(now) ?? 0;
		this.reply = ticket.delivery && ticket.delivery.at <= now ? ticket.delivery : undefined;
	}

	/** Follow the same milestone on a remeasured build, including Undo.
	 * If that milestone vanished, land where the request stopped. */
	retime(key: number, time: number, next: StreamTrace) {
		const a = this.get(key), b = next.get(key);
		if (!a || !b) return time;
		if (time === this.close || time === a.delivery?.at)
			return b.delivery?.at ?? (b.stream ? next.close : b.queue?.at ?? b.request.at);
		for (const stop of stops) {
			if (a[stop]?.at === time) return b[stop]?.at ?? b.first?.at ?? b.service?.at ?? b.queue?.at ?? b.request.at;
		}
		return time;
	}

	/** Step among real submissions, including ones filtered out at ingress. */
	adjacent(key: number, direction: -1 | 1) {
		const index = this.tickets.findIndex(t => t.key === key);
		return this.tickets[(index + direction + this.tickets.length) % this.tickets.length];
	}
}

export function busySlot(ticket: StreamTicket | undefined, pad: number, now: number) {
	const service = ticket?.service;
	return service?.pad === pad && now >= service.at && now < service.serviceEnd! ? service.workerSlot : undefined;
}

export function streamPad(ticket: StreamTicket, now: number) {
	if (ticket.delivery && now >= ticket.delivery.at) return ticket.client;
	if (ticket.service && now >= ticket.service.at) return ticket.service.pad;
	if (ticket.queue && now >= ticket.queue.at) return ticket.queue.pad;
	return ticket.client;
}

/** Ticket and timing come from one reservation, never the most recent
 * delivery from some other slot. The causal markers use the real pad names. */
export function streamReading(ticket: StreamTicket, now: number, pads: readonly { name: string }[]) {
	const { request, queue, service, stream, delivery, first } = ticket;
	if (now < request.at) return 'Waiting to send';
	if (!queue || now < queue.at) return 'Sent';
	if (!stream) return queue.op === 'drop' ? 'No matching filter' : 'No live GPU';
	if (delivery && now >= delivery.at) return 'Last +' + (delivery.at - request.at) + ' ms';
	if (first && now >= first.at) {
		if (now === first.at) return 'First +' + (first.at - request.at) + ' ms';
		return stream.receivedAt(now) + '/' + stream.count + ' tokens';
	}
	if (!service || now < service.at) {
		if (queue.until !== undefined && now >= queue.until && service) return 'Leaving ' + pads[queue.pad].name;
		return pads[queue.pad].name + ' · waiting';
	}
	if (now >= stream.firstSent) return 'First on wire';
	const wait = (service.departed ?? service.at) - queue.at;
	return pads[service.pad].name + ' · ' + wait + ' ms wait';
}
