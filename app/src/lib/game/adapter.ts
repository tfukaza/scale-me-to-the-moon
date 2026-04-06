import type { Packet } from './types';
import { ADAPTER_BUFFER_MAX } from './types';

export class Adapter {
	readonly ip: string;
	readonly speed: number; // bytes per second
	private sendBuffer: Packet[] = [];
	private recvBuffer: Packet[] = [];
	private sendBudget: number = 0;
	private recvBudget: number = 0;

	constructor(ip: string, speed: number) {
		this.ip = ip;
		this.speed = speed;
	}

	/** Enqueue packet for sending. Returns false if buffer full. */
	enqueueSend(packet: Packet): boolean {
		if (this.sendBuffer.length >= ADAPTER_BUFFER_MAX) return false;
		this.sendBuffer.push(packet);
		return true;
	}

	/** Accept packet from wire. Returns false if buffer full. */
	receiveFromWire(packet: Packet): boolean {
		if (this.recvBuffer.length >= ADAPTER_BUFFER_MAX) return false;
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
