import type { Packet } from './types';

export interface QueuedItem {
	packet: Packet;
	remainingTime: number;
}

export class ProcessingQueue {
	readonly maxSize: number;
	readonly maxConnections: number;
	readonly cpuThreads: number;

	private items: QueuedItem[] = [];

	constructor(maxSize: number, maxConnections?: number, cpuThreads?: number) {
		this.maxSize = maxSize;
		this.maxConnections = maxConnections ?? 0;
		this.cpuThreads = cpuThreads ?? 0;
	}

	/** Add packet with processing time. Returns false if queue full. */
	enqueue(packet: Packet, processingTime: number): boolean {
		if (this.items.length >= this.maxSize) return false;
		this.items.push({ packet, remainingTime: processingTime });
		return true;
	}

	/**
	 * Advance active items. Returns finished packets (removed from queue).
	 *
	 * Only maxConnections items count down simultaneously (0 = unlimited).
	 * When active > cpuThreads, effectiveDt = dt * (cpuThreads / activeCount)
	 * (0 cpuThreads = no slowdown).
	 * Uses in-place compaction, not splice in a loop.
	 */
	tick(dt: number): Packet[] {
		const finished: Packet[] = [];

		// Determine how many items are active (counting down)
		const activeLimit = this.maxConnections > 0 ? this.maxConnections : this.items.length;
		const activeCount = Math.min(this.items.length, activeLimit);

		// Calculate effective dt with CPU thread contention
		let effectiveDt = dt;
		if (this.cpuThreads > 0 && activeCount > this.cpuThreads) {
			effectiveDt = dt * (this.cpuThreads / activeCount);
		}

		// Process active items (first activeLimit items)
		// In-place compaction: write index tracks where to place surviving items
		let writeIdx = 0;
		for (let i = 0; i < this.items.length; i++) {
			const item = this.items[i];

			if (i < activeLimit) {
				// This item is active — count down
				item.remainingTime -= effectiveDt;
				if (item.remainingTime <= 0) {
					finished.push(item.packet);
					continue; // skip writing — item is removed
				}
			}
			// Item survives (either still processing or waiting in queue)
			this.items[writeIdx++] = item;
		}
		this.items.length = writeIdx;

		return finished;
	}

	get depth(): number {
		return this.items.length;
	}

	get activeCount(): number {
		if (this.maxConnections <= 0) return this.items.length;
		return Math.min(this.items.length, this.maxConnections);
	}

	get isFull(): boolean {
		return this.items.length >= this.maxSize;
	}
}
