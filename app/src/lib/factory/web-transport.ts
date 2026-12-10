import type { Connections, InstalledHop } from './connections';
import type { RequestLinks } from './request-links';
import type { Machine } from './topology';
import { recordReply, type Trace } from './workload';

/** One request and its reply use the same cable installations, with independent FIFO lanes. */
export class WebTransport {
	constructor(private readonly graph: Connections, private readonly links: RequestLinks) {}

	transfer(wire: InstalledHop, at: number, deadline: number, reply = false) {
		const minimum = reply ? 2 : 4;
		if (at + minimum > deadline || !this.graph.installed(wire)) return null;
		const end = this.links.send(wire.from, wire.to, at, deadline, reply);
		return end === null ? null : Math.max(end, at + minimum);
	}

	forward(trace: Trace, from: Machine, to: Machine, at: number, deadline: number) {
		const wire = this.graph.hop(from.id, to.id);
		const end = this.transfer(wire, at, deadline);
		if (end !== null) (trace.path ??= []).push(wire);
		return end;
	}

	sendReply(trace: Trace, wire: InstalledHop, at: number, deadline: number) {
		const end = this.transfer(wire, at, deadline, true);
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
