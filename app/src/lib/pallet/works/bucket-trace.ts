import type { ReplayPace } from './replay-pace';
import type { Mark } from './types';

/** The two windows show the latest committed objects. Both can fill on one
 * clock tick, including two outputs from a single encoder. An unwired local
 * copy never reaches the store. Seating the carton costs no extra service. */
export class BucketTrace {
	private readonly bays: Mark[][] = [[], []];
	readonly stored: (Mark | undefined)[] = [undefined, undefined];
	readonly progress = [0, 0];

	constructor(pad: number, marks: readonly Mark[], private readonly pace: ReplayPace, sources: readonly number[]) {
		const commits = marks.filter((m) => m.pad === pad && m.op === 'write');
		commits.sort((a, b) => a.at - b.at || (a.from ?? -1) - (b.from ?? -1) || a.key - b.key);
		for (const m of commits) {
			const preferred = m.from === sources[1] && m.from !== undefined ? 1 : 0;
			const a = this.bays[preferred].at(-1), b = this.bays[1 - preferred].at(-1);
			const swap = b?.key === m.key || (a && a.key !== m.key && (!b || a.at > b.at));
			this.bays[swap ? 1 - preferred : preferred].push(m);
		}
	}

	seek(now: number) {
		for (let i = 0; i < this.bays.length; i++) {
			const commits = this.bays[i];
			let count = commits.length;
			while (count && commits[count - 1].at > now) count--;
			const m = this.stored[i] = commits[count - 1];
			if (!m) {
				this.progress[i] = 0;
				continue;
			}
			const start = this.pace.screenAt(m.at);
			const stroke = Math.min(600, this.pace.length - start);
			this.progress[i] = stroke <= 0 ? 1 : Math.min(1, (this.pace.screenAt(now) - start) / stroke);
		}
	}
}
