import type { Packet } from './types';
import type { Link } from './link';

/**
 * PacketTransport handles moving packets along edges (the "wire").
 *
 * Progress 0→1 is driven by each edge's `Link` (propagation delay only —
 * bandwidth/serialization is the Adapter's job at each end). When progress
 * reaches 1 the packet is delivered to the destination adapter's recv buffer.
 *
 * Latency is not a number transport reads — the Link tells transport how long
 * propagation takes for a given packet. See docs (later) and `link.ts` for the
 * "latency emerges from physics" rule.
 */
export class PacketTransport {
	/** Packets currently in-flight on wires */
	private packets: Packet[] = [];

	/** Get all in-flight packets (for rendering) */
	get inFlightPackets(): readonly Packet[] {
		return this.packets;
	}

	/** Put a packet on the wire */
	send(packet: Packet): void {
		this.packets.push(packet);
	}

	/**
	 * Move all packets along their edges.
	 * `links` is the per-edge Link map owned by the simulation.
	 * Returns packets that have arrived at their destination.
	 */
	tick(dt: number, links: Map<string, Link>): Packet[] {
		const arrived: Packet[] = [];
		let writeIdx = 0;

		for (let i = 0; i < this.packets.length; i++) {
			const pkt = this.packets[i];
			const link = links.get(pkt.edgeId);
			if (!link) continue;

			const propagationMs = link.propagationDelayFor(pkt);
			pkt.progress += (1 / propagationMs) * dt;
			if (pkt.progress >= 1) {
				pkt.progress = 1;
				arrived.push(pkt);
			} else {
				this.packets[writeIdx++] = pkt;
			}
		}
		this.packets.length = writeIdx;

		return arrived;
	}

	/** Count packets on a specific edge */
	countOnEdge(edgeId: string): number {
		let count = 0;
		for (const pkt of this.packets) {
			if (pkt.edgeId === edgeId) count++;
		}
		return count;
	}

	/** Sum bytes on a specific edge */
	bytesOnEdge(edgeId: string): number {
		let total = 0;
		for (const pkt of this.packets) {
			if (pkt.edgeId === edgeId) total += pkt.size;
		}
		return total;
	}

	/** Total packets in flight */
	get totalInFlight(): number {
		return this.packets.length;
	}

	/** Clear all packets (for reset) */
	clear(): void {
		this.packets.length = 0;
	}
}
