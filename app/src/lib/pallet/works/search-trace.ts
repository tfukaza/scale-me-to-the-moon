import type { Piece } from '../../game/resources/order';
import { arrival, departure } from './replay-pace';
import type { Mark } from './types';

interface Sweep {
	readonly start: number;
	end: number;
}
interface Exposure {
	readonly start: number;
	readonly end: number;
	readonly row: number;
	readonly item?: Piece;
	readonly sweep: Sweep;
	readonly release: number;
}

// Four windows on the reader, independent of the service's concurrency.
// The lens makes a continuous pass across overlapping lookups. An arrival
// in a different well never restarts the one already under the lamp.
export class SearchTrace {
	private readonly windows: Exposure[][] = [[], [], [], []];
	private readonly cursors = [0, 0, 0, 0];
	private readonly edits: Mark[] = [];
	private edit = 0;
	private time = -Infinity;
	readonly visible: (Exposure | undefined)[] = new Array(this.windows.length);
	readonly signals: (Piece | undefined)[] = new Array(this.windows.length);
	sweep?: Sweep;
	update?: Mark;

	constructor(pad: number, marks: readonly Mark[], returnedParts?: Map<Mark, number>) {
		// The actual result identifies the part. The customer's requested
		// value can differ, particularly after an edit missed by the index.
		const results = new Map<number, Piece>();
		const replies = new Map<number, Mark>();
		for (const m of marks) {
			if (m.notice) continue;
			// A stale citation can fail inspection despite a real delivery.
			if ((m.op === 'reply' || m.op === 'drop') && m.order?.actual.length === 1)
				results.set(m.key, m.order.actual[0]);
			if (m.op === 'reply' && m.from === pad) replies.set(m.key, m);
		}
		let sweep: Sweep | undefined;
		for (const m of marks) {
			if (m.pad !== pad || m.notice || m.cutFrom !== undefined || m.cutAt !== undefined) continue;
			if (m.log?.action === 'skip' || m.log?.action === 'pickup') this.edits.push(m);
			if (m.op !== 'read' || m.until === undefined || m.until <= m.at) continue;
			if (!sweep || sweep.end <= m.at) sweep = { start: m.at, end: m.until };
			else sweep.end = Math.max(sweep.end, m.until);
			const row = m.stockKey ?? m.key;
			const result = results.get(m.key);
			const item = result && result.key === row && result.revision === m.version ? result : undefined;
			// Signal the returning part only on the matching measured link.
			const reply = replies.get(m.key);
			let release = m.until;
			if (reply && item && reply.pad === m.from && reply.version === item.revision &&
				reply.stockKey === item.key && departure(reply) === m.until) {
				returnedParts?.set(reply, item.part);
				release = reply.loss?.at ?? reply.cutAt ?? arrival(reply);
			}
			let seat = Math.abs(row) % this.windows.length;
			for (let i = 1; i < this.windows.length; i++) {
				const next = (Math.abs(row) + i) % this.windows.length;
				const end = this.windows[seat].at(-1)?.end ?? -Infinity;
				if (end <= m.at) break;
				if ((this.windows[next].at(-1)?.end ?? -Infinity) < end) seat = next;
			}
			this.windows[seat].push({ start: m.at, end: m.until, row, item, sweep, release });
		}
	}

	seek(now: number) {
		if (now < this.time) {
			this.cursors.fill(0);
			this.edit = 0;
		}
		this.time = now;
		while (this.edit < this.edits.length && this.edits[this.edit].at <= now) this.edit++;
		this.update = this.edits[this.edit - 1];
		this.sweep = undefined;
		for (let seat = 0; seat < this.windows.length; seat++) {
			const list = this.windows[seat];
			let i = this.cursors[seat];
			while (i < list.length && list[i].end <= now) i++;
			this.cursors[seat] = i;
			const prior = list[i - 1];
			this.signals[seat] = prior?.release > now ? prior.item : undefined;
			const work = list[i];
			this.visible[seat] = work?.start <= now ? work : undefined;
			if (this.visible[seat]) this.sweep = work.sweep;
		}
	}
}
