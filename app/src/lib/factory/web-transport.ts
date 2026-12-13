import type { Connections, InstalledHop } from './connections';
import type { RequestLinks } from './request-links';
import type { Machine } from './topology';
import { recordReply, type Trace } from './workload';
import type { Packet, Traffic } from '../game/traffic';

/** One request and its reply use the same cable installations, with independent FIFO lanes. Every crossing
 * is written to the shared traffic record as one leg of its packet. */
export class WebTransport {
	/**
	 * @param distance how long one crossing of a cable takes for a packet, in ms, on a level that places
	 * machines or customers far apart. Where it gives nothing, the two ends share a building: 4 ms out, 2 ms back.
	 */
	constructor(private readonly graph: Connections, private readonly links: RequestLinks,
		private readonly traffic?: Traffic,
		private readonly distance?: (wire: InstalledHop, packet?: Packet) => number | undefined) {}

	transfer(wire: InstalledHop, at: number, deadline: number, reply = false, packet?: Packet) {
		const minimum = this.distance?.(wire, packet) ?? (reply ? 2 : 4);
		if (at + minimum > deadline || !this.graph.installed(wire)) return null;
		const end = this.links.send(wire.from, wire.to, at, deadline, reply);
		if (end === null) return null;
		const arrives = Math.max(end, at + minimum);
		if (this.traffic) this.traffic.leg(packet ?? this.traffic.background(), wire.from, wire.to, at, arrives, reply);
		return arrives;
	}

	forward(trace: Trace, from: Machine, to: Machine, at: number, deadline: number) {
		const wire = this.graph.hop(from.id, to.id);
		const end = this.transfer(wire, at, deadline, false, trace);
		if (end !== null) (trace.path ??= []).push(wire);
		return end;
	}

	sendReply(trace: Trace, wire: InstalledHop, at: number, deadline: number) {
		const end = this.transfer(wire, at, deadline, true, trace);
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
