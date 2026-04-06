import type { Packet, EdgeDef } from './types';
import { Adapter } from './adapter';

/**
 * PacketTransport handles moving packets along edges (the "wire").
 * Packets have a progress 0→1 based on edge latency.
 * When progress >= 1, the packet is delivered to the destination adapter's recv buffer.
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
	 * Returns packets that have arrived at their destination.
	 */
	tick(dt: number, edges: EdgeDef[]): Packet[] {
		// Build edge lookup once per tick
		const edgeMap = new Map(edges.map((e) => [e.id, e]));

		const arrived: Packet[] = [];
		let writeIdx = 0;

		for (let i = 0; i < this.packets.length; i++) {
			const pkt = this.packets[i];
			const edge = edgeMap.get(pkt.edgeId);
			if (!edge) continue;

			pkt.progress += (1 / edge.latency) * dt;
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
