import type { Connections, InstalledHop } from './connections';
import type { RequestLinks } from './request-links';
import type { Machine } from './topology';
import { recordReply, type Trace } from './workload';
import type { Packet, Traffic } from '../traffic';
import type { LinkLosses } from '../engine/link-loss';

/** One request and its reply use the same cable installations, with independent FIFO lanes. A crossing takes at
 * least 4 ms out and 2 ms back. Every crossing is written to the shared traffic record as one leg of its packet. */
export class WebTransport {
	constructor(private readonly graph: Connections, private readonly links: RequestLinks,
		private readonly traffic?: Traffic, private readonly loss?: LinkLosses) {}

	transfer(wire: InstalledHop, at: number, deadline: number, reply = false, packet?: Packet, cargo?: string) {
		const minimum = reply ? 2 : 4;
		if (at + minimum > deadline || !this.graph.installed(wire)) return null;
		const slot = this.links.reserve(wire.from, wire.to, at, deadline, reply);
		if (!slot) return null;
		const arrives = Math.max(slot.end, at + minimum);
		const dropped = this.loss?.drops(reply ? wire.to : wire.from, reply ? wire.from : wire.to) ?? false;
		const carried = packet ?? this.traffic?.background();
		if (carried) this.traffic?.leg(carried, wire.from, wire.to, at, arrives, reply, cargo);
		return { due: arrives, dropped, packet: carried?.id };
	}

	forward(trace: Trace, from: Machine, to: Machine, at: number, deadline: number) {
		const wire = this.graph.hop(from.id, to.id);
		const part = trace.statement?.verb !== 'select' && (trace.statement ? trace.statement.verb !== 'delete' : trace.kind === 'edit')
			? (trace.body ?? trace.result)?.part : undefined;
		const end = this.transfer(wire, at, deadline, false, trace, typeof part === 'string' ? part : undefined);
		if (end !== null) (trace.path ??= []).push(wire);
		return end;
	}

	sendReply(trace: Trace, wire: InstalledHop, at: number, deadline: number) {
		const part = !trace.failure && trace.result?.part;
		const end = this.transfer(wire, at, deadline, true, trace, typeof part === 'string' ? part : undefined);
		if (end === null) this.observeReply(trace, wire, at, false);
		return end;
	}

	receiveReply(trace: Trace, wire: InstalledHop, at: number, online: boolean) {
		const delivered = online && this.graph.canReply(wire);
		this.observeReply(trace, wire, at, delivered);
		return delivered;
	}

	private observeReply(trace: Trace, wire: InstalledHop, at: number, delivered: boolean) {
		recordReply(trace, this.graph.machine(wire.to)?.label ?? wire.to,
			this.graph.machine(wire.from)?.label ?? wire.from, at, !delivered);
	}
}
