import type { DataEntry } from './types';
import { logEvent } from '../dev/event-log';

export type EvictionPolicy = 'fifo' | 'lru';

export class DataStore {
	readonly maxBytes: number;
	readonly evictionPolicy: EvictionPolicy;
	private entries: DataEntry[] = [];

	constructor(maxBytes: number, evictionPolicy: EvictionPolicy = 'fifo') {
		this.maxBytes = maxBytes;
		this.evictionPolicy = evictionPolicy;
	}

	/** Write entry. Evicts if needed. Returns true if written. */
	write(key: string, size: number): boolean {
		// Single entry larger than total capacity can never fit
		if (size > this.maxBytes) return false;

		// If key already exists, remove the old entry first
		const existingIdx = this.entries.findIndex((e) => e.key === key);
		if (existingIdx !== -1) {
			this.entries.splice(existingIdx, 1);
		}

		// Evict until there is room
		while (this.usedBytes + size > this.maxBytes && this.entries.length > 0) {
			// Both FIFO and LRU evict from front (index 0)
			// LRU works because read() moves accessed entries to the end
			const evicted = this.entries.shift()!;
			logEvent('store.evicted', 'info', {
				key: evicted.key, size: evicted.size,
				policy: this.evictionPolicy,
				causeKey: key, causeSize: size,
				usedAfter: this.usedBytes,
			});
		}

		this.entries.push({ key, size });
		return true;
	}

	/** Read entry by key. For LRU, moves to end. Returns undefined if not found. */
	read(key: string): DataEntry | undefined {
		const idx = this.entries.findIndex((e) => e.key === key);
		if (idx === -1) return undefined;

		const entry = this.entries[idx];

		if (this.evictionPolicy === 'lru') {
			// Move to end to mark as recently used
			this.entries.splice(idx, 1);
			this.entries.push(entry);
		}

		return entry;
	}

	/** Check if key exists without LRU side effects. */
	has(key: string): boolean {
		return this.entries.some((e) => e.key === key);
	}

	get usedBytes(): number {
		let total = 0;
		for (const entry of this.entries) {
			total += entry.size;
		}
		return total;
	}

	get entryCount(): number {
		return this.entries.length;
	}

	get entries_readonly(): readonly DataEntry[] {
		return this.entries;
	}
}
