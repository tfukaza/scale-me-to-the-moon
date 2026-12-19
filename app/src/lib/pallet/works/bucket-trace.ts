import type { ReplayPace } from './replay-pace';
import type { Mark } from './types';

interface Write {
	job: Mark;
	start: number;
	end: number;
}

/** A reserved upload enters its own window during service. A direct
 * handoff without a reservation starts moving only at the actual commit.
 * The display never advances the stored revision ahead of the receipt. */
export class BucketTrace {
	private readonly bays: Mark[][] = [[], []];
	private readonly writes: Write[][] = [[], []];
	readonly stored: (Mark | undefined)[] = [undefined, undefined];
	readonly showing: (Mark | undefined)[] = [undefined, undefined];
	readonly leaving: (Mark | undefined)[] = [undefined, undefined];
	readonly progress = [0, 0];

	constructor(pad: number, marks: readonly Mark[], private readonly pace: ReplayPace, sources: readonly number[]) {
		for (const m of marks) {
			if (m.pad !== pad || m.waitingFor !== 'write' || !m.queue || m.diskLane === undefined) continue;
			const start = m.at + m.queue.processor;
			this.writes[m.diskLane].push({ job: m, start, end: start + m.queue.service });
		}
		const commits = marks.filter((m) => m.pad === pad && m.op === 'write');
		commits.sort((a, b) => a.at - b.at || (a.from ?? -1) - (b.from ?? -1) || a.key - b.key);
		for (const m of commits) {
			if (m.diskLane !== undefined) {
				this.bays[m.diskLane].push(m);
				continue;
			}
			const preferred = m.from === sources[1] && m.from !== undefined ? 1 : 0;
			const a = this.bays[preferred].at(-1), b = this.bays[1 - preferred].at(-1);
			// Two renditions of the same source are distinct masters.
			const same = (other?: Mark) => m.request?.rendition ? other?.request === m.request : other?.key === m.key;
			const swap = same(b) || (a && !same(a) && (!b || a.at > b.at));
			this.bays[swap ? 1 - preferred : preferred].push(m);
		}
	}

	seek(now: number) {
		const screen = this.pace.screenAt(now);
		for (let i = 0; i < this.bays.length; i++) {
			const commits = this.bays[i];
			let count = commits.length;
			while (count && commits[count - 1].at > now) count--;
			const m = this.stored[i] = commits[count - 1];
			const lane = this.writes[i];
			let next = lane.length;
			while (next && lane[next - 1].start > now) next--;
			const write = lane[next - 1];
			const active = write && now < write.end;
			this.showing[i] = active ? write.job : m;
			this.leaving[i] = active ? m : commits[count - 2];
			if (active) {
				const start = this.pace.screenAt(write.start);
				this.progress[i] = (screen - start) / (this.pace.screenAt(write.end) - start);
			} else if (m && !next) {
				const start = this.pace.screenAt(m.at);
				const stop = commits[count]?.at;
				const stroke = Math.min(600, (stop === undefined ? this.pace.length : this.pace.screenAt(stop)) - start);
				this.progress[i] = stroke <= 0 ? 1 : Math.min(1, (screen - start) / stroke);
			} else this.progress[i] = m ? 1 : 0;
		}
	}
}
