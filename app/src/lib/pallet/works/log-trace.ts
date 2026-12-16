import type { Mark } from './types';

export interface LogEvent {
	readonly action: NonNullable<Mark['log']>['action'];
	readonly entry: number;
	readonly retained: number;
	/** Expired entries are drawn at their position before the batch moved. */
	readonly slot: number;
	readonly at: number;
	readonly mark: Mark;
}

/** Taking a copy advances the reader. The original stays on the roll
 * until the log itself removes it. */
export class LogTrace {
	readonly entries: Mark[] = [];
	readonly events: LogEvent[] = [];
	/** A disconnected reader can leave a retained sheet behind. Its stop
	 * and skipped indicator only clear on pickup or actual removal. */
	waiting?: Mark;
	skipped = 0;
	private readonly history: LogEvent[] = [];
	private next = 0;
	private time = -Infinity;

	constructor(marks: readonly Mark[]) {
		let batch = -Infinity;
		const removed: number[] = [];
		for (const mark of marks) {
			const log = mark.log;
			if (!log) continue;
			const at = log.action === 'pickup' ? (mark.departed ?? mark.at) : mark.at;
			let slot = log.slot;
			if (log.action === 'expire') {
				// The log's second deletion can also be at position zero.
				// Restore the position of each sheet before compaction.
				if (at !== batch) removed.length = 0;
				batch = at;
				for (const old of removed) if (old <= slot) slot++;
				removed.push(slot);
				removed.sort((a, b) => a - b);
			}
			this.history.push({ ...log, at, slot, mark });
		}
		this.history.sort((a, b) => a.at - b.at);
	}

	seek(now: number) {
		if (now < this.time) this.next = this.entries.length = this.events.length = this.skipped = 0;
		this.time = now;
		while (this.next < this.history.length && this.history[this.next].at <= now) {
			const event = this.history[this.next++];
			if (this.events[0]?.at !== event.at) this.events.length = 0;
			this.events.push(event);
			if (event.entry === 1 || event.entry === 2) {
				const bit = 1 << (event.entry - 1);
				if (event.action === 'skip') this.skipped |= bit;
				else this.skipped &= ~bit;
			}
			if (event.action === 'append') this.entries.push(event.mark);
			else if (event.action === 'expire') {
				const slot = event.mark.log!.slot;
				this.entries.copyWithin(slot, slot + 1);
				this.entries.length--;
			}
		}
		this.waiting = undefined;
		for (let i = 0; i < Math.min(2, this.entries.length); i++) {
			const mark = this.entries[i];
			if (mark.op === 'wait' && mark.until !== undefined && mark.until > now) {
				this.waiting = mark;
				break;
			}
		}
	}
}
