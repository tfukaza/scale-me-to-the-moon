export type Policy = 'Arrival order' | 'Previews first' | 'HD first';
export interface Job {
	upload: number;
	type: 'Preview' | 'HD';
	duration: number;
	left: number;
	done: number | null;
	worker: number | null;
}
export class RenderFarm {
	time = 0;
	jobs: Job[] = [];
	checkpoint: { previews: number; hd: number } | null = null;
	constructor(
		public workers = 2,
		public policy: Policy = 'Arrival order',
	) {
		enqueueUploads(this.jobs, 1, 8);
	}
	get finished() {
		return this.jobs.every((j) => j.done !== null);
	}
	get counts() {
		return {
			previews: this.jobs.filter((j) => j.done !== null && j.type === 'Preview').length,
			hd: this.jobs.filter((j) => j.done !== null && j.type === 'HD').length,
		};
	}
	step() {
		if (this.finished) return;
		this.time += 0.25;
		advanceRenders(this.jobs, this.workers, this.policy, this.time);
		if (this.time === 6) this.checkpoint = this.counts;
	}
}

export function enqueueUploads(jobs: Job[], first: number, count: number) {
	for (let upload = first; upload < first + count; upload++)
		for (const type of ['Preview', 'HD'] as const) {
			const duration = type === 'Preview' ? 1 : 4;
			jobs.push({ upload, type, duration, left: duration, done: null, worker: null });
		}
}
export function advanceRenders(jobs: Job[], workers: number, policy: Policy, end: number) {
	for (const job of jobs)
		if (job.done === null && job.worker !== null && job.worker > workers) job.worker = null;
	for (let w = 1; w <= workers; w++) {
		if (jobs.some((j) => j.worker === w && j.done === null)) continue;
		const ready = jobs.filter((j) => j.worker === null && j.done === null);
		const pref = policy === 'Previews first' ? 'Preview' : policy === 'HD first' ? 'HD' : null;
		const j = ready.find((j) => j.type === pref) ?? ready[0];
		if (j) j.worker = w;
	}

	for (const j of jobs)
		if (j.worker !== null && j.done === null) {
			j.left -= 0.25;
			if (j.left === 0) j.done = end;
		}
}
