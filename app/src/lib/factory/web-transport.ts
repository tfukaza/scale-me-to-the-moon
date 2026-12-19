import { regionOf } from '../game/infrastructure/regions';
import type { Connections, InstalledHop } from './connections';
import type { RequestLinks } from './request-links';
import type { Machine } from './topology';
import { recordReply, type Trace } from './workload';
import type { Packet, Traffic } from '../game/traffic';
import type { LinkLosses } from '../game/engine/link-loss';

/**
 * What a level says about its cables where they differ from a cable between two machines in one building, which
 * takes 4 ms out and 2 ms back and carries each message as one unit of its bandwidth.
 */
export interface CableProfile {
	/** Fixed ms per logical crossing. Neither deck coordinates nor cable length affect transit. */
	latencyMs?(wire: InstalledHop, packet: Packet | undefined, reply: boolean): number | undefined;
	/** How much of the cable's bandwidth a message takes, in the units the bandwidth is given in per second. */
	size?(wire: InstalledHop, packet: Packet | undefined, reply: boolean): number | undefined;
	/**
	 * Whether a request waiting for this cable is recorded at the sending machine, in its send buffer, until its
	 * last byte has left, and a request the buffer has no room for as turned away there. Otherwise the wait is
	 * part of the crossing.
	 */
	sendBuffer?(wire: InstalledHop): boolean;
}

/** One request and its reply use the same cable installations, with independent FIFO lanes. Every crossing
 * is written to the shared traffic record as one leg of its packet. */
export class WebTransport {
	constructor(private readonly graph: Connections, private readonly links: RequestLinks,
		private readonly traffic?: Traffic, private readonly cables?: CableProfile, private readonly loss?: LinkLosses) {}

	transfer(wire: InstalledHop, at: number, deadline: number, reply = false, packet?: Packet) {
		const cables = this.cables;
		const minimum = cables?.latencyMs?.(wire, packet, reply) ?? (reply ? 2 : 4);
		if (at + minimum > deadline || !this.graph.installed(wire)) return null;
		const slot = this.links.reserve(wire.from, wire.to, at, deadline, reply, cables?.size?.(wire, packet, reply) ?? 1);
		const buffered = !reply && !!packet && !!cables?.sendBuffer?.(wire);
		if (!slot) {
			if (buffered) this.traffic?.stay(packet, wire.from, at, at, at, { rejected: true });
			return null;
		}
		let arrives = Math.max(slot.end, at + minimum);
		if (this.graph.network) {
			const a = regionOf(this.graph.machine(wire.from)!), b = regionOf(this.graph.machine(wire.to)!);
			if (a !== b) {
				const end = this.graph.network.cross(reply ? b : a, reply ? a : b, at);
				if (end === undefined || end > deadline) return null;
				arrives = Math.max(arrives, end);
			}
		}
		const dropped = this.loss?.drops(reply ? wire.to : wire.from, reply ? wire.from : wire.to) ?? false;
		const carried = packet ?? this.traffic?.background();
		if (buffered) this.traffic?.stay(packet, wire.from, at, slot.start, slot.end);
		if (carried) this.traffic?.leg(carried, wire.from, wire.to, buffered ? slot.start : at, arrives, reply);
		return { due: arrives, dropped, packet: carried?.id };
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
