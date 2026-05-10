import type { Packet } from './types';
import { ADAPTER_BUFFER_MAX } from './types';
import type { SimEntity, Capacity } from './sim-entity';

/**
 * Network adapter (NIC). Implements `SimEntity` with a `link` capacity:
 * `linkSpeed = bytes/sec`, `costFor(packet) = packet.size` bytes.
 * Time-to-serialize a packet emerges as `size / speed` seconds — the
 * same shape as every other link entity in the codebase, even though
 * the underlying drain mechanism is a token-bucket budget.
 */
export class Adapter implements SimEntity {
	readonly ip: string;
	speed: number; // bytes per second — mutable so the UI can tune it live
	bufferMax: number; // packet count cap, also live-tunable
	private sendBuffer: Packet[] = [];
	private recvBuffer: Packet[] = [];
	private sendBudget: number = 0;
	private recvBudget: number = 0;

	constructor(ip: string, speed: number, bufferMax: number = ADAPTER_BUFFER_MAX) {
		this.ip = ip;
		this.speed = speed;
		this.bufferMax = bufferMax;
	}

	// ─── SimEntity ───
	get id(): string {
		return this.ip;
	}
	get capacity(): Capacity {
		return { kind: 'link', linkSpeed: this.speed };
	}
	costFor(packet: Packet): number {
		return packet.size;
	}

	setSpeed(speed: number): void {
		this.speed = speed;
	}

	setBufferMax(bufferMax: number): void {
		this.bufferMax = bufferMax;
	}

	/** Enqueue packet for sending. Returns false if buffer full. */
	enqueueSend(packet: Packet): boolean {
		if (this.sendBuffer.length >= this.bufferMax) return false;
		this.sendBuffer.push(packet);
		return true;
	}

	/** Accept packet from wire. Returns false if buffer full. */
	receiveFromWire(packet: Packet): boolean {
		if (this.recvBuffer.length >= this.bufferMax) return false;
		this.recvBuffer.push(packet);
		return true;
	}

	/**
	 * Process send tick — accumulate budget, drain send buffer.
	 * Returns packets ready for wire.
	 */
	processSendTick(tickMs: number): Packet[] {
		// Accumulate budget, capped at 1 second worth of bytes
		this.sendBudget = Math.min(this.sendBudget + (this.speed * tickMs) / 1000, this.speed);

		const ready: Packet[] = [];
		while (this.sendBuffer.length > 0) {
			const next = this.sendBuffer[0];
			if (next.size > this.sendBudget) break;
			this.sendBudget -= next.size;
			ready.push(this.sendBuffer.shift()!);
		}
		return ready;
	}

	/**
	 * Process recv tick — accumulate budget, drain recv buffer.
	 * Returns packets ready for node processing.
	 */
	processRecvTick(tickMs: number): Packet[] {
		// Accumulate budget, capped at 1 second worth of bytes
		this.recvBudget = Math.min(this.recvBudget + (this.speed * tickMs) / 1000, this.speed);

		const ready: Packet[] = [];
		while (this.recvBuffer.length > 0) {
			const next = this.recvBuffer[0];
			if (next.size > this.recvBudget) break;
			this.recvBudget -= next.size;
			ready.push(this.recvBuffer.shift()!);
		}
		return ready;
	}

	get sendBufferDepth(): number {
		return this.sendBuffer.length;
	}

	get recvBufferDepth(): number {
		return this.recvBuffer.length;
	}
}
