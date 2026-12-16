import { describe, expect, it } from 'vitest';
import { uploadService, type PollVisit, type UploadPlan } from '../upload-service';
import type { Machine } from '../../factory/topology';

const api: Machine = { id: 'intake', kind: 'app', label: 'Intake', level: 1, baseCapacity: 500, x: 0, y: 0 };
const disk: Machine = { id: 'rows', kind: 'primary', label: 'Rows', level: 1, baseCapacity: 100, x: 0, y: 0 };

function begin(settings: Partial<UploadPlan> = {}) {
	return uploadService({
		files: [{ name: 'Tax return', size: 6, work: 80, start: 0 }],
		duration: 1500, deadline: 1000, clients: 1, stagger: 0, ackMs: 500, delayMs: 600,
		queryWork: 1, maxWait: 250, chunk: 2, tick: 5, interval: 100, hopMs: 4,
		backoff: false, early: false, inline: false, stream: true, discard: true,
		api, db: disk, fiber: 'browser', broker: 'exports',
		workers: [{ id: 'formatter', slots: 1, writes: true }],
		board: { nodes: [api, disk], links: [], authorPrimary: false, replicaShare: 0 },
		...settings,
	});
}

describe('staged body reservations', () => {
	it('distinguishes a faster CPU from equal-throughput parallel stacks behind the same intake', () => {
		const files = [0, 0, 0, 0, 1, 2].map((start, i) => ({ name: 'File ' + i, start, size: 2, work: 80 }));
		const setup = { files, apiLimit: 3 };
		const baseline = begin(setup);
		const fast = begin({ ...setup, api: { ...api, level: 2 } });
		const parallel = begin({ ...setup, apiStacks: 2 });
		for (const run of [baseline, fast, parallel]) run.advanceTo(1.75);
		expect([baseline, fast, parallel].map((run) => run.depth())).toEqual([2, 2, 1]);
		for (const run of [baseline, fast, parallel]) run.advanceTo(8);
		const starts = (run: ReturnType<typeof begin>) =>
			run.jobs.map((j) => j.rejected ? null : j.submission?.start);
		expect(starts(baseline)).toEqual([0, 2, 4, null, null, 6]);
		expect(starts(fast)).toEqual([0, 1, 2, null, 3, 4]);
		expect(starts(parallel)).toEqual([0, 0, 2, null, null, 2]);
		expect(parallel.jobs.map((j) => j.submission?.lane)).toEqual([0, 1, 0, undefined, undefined, 1]);
		for (const [run, capacity, cost] of [[baseline, 500, 2], [fast, 1000, 1], [parallel, 1000, 2]] as const) {
			expect(run.metrics()['API capacity (RPS)']).toBe(capacity);
			for (const job of run.jobs) {
				const slot = job.submission!;
				expect(slot.end - slot.start).toBe(job.rejected ? 0 : cost);
			}
			// The same SQL disk still spends ten milliseconds on each flush.
			run.advanceTo(65);
			expect(run.jobs.map((j) => j.staging[0].end)).toEqual([14, 24, 34, 44, 54, 64]);
		}
	});

	it('charges both stacks through a full second and releases neither on a rejected poll', () => {
		const files = Array.from({ length: 8 }, (_, i) => ({ name: 'File ' + i, start: 0, size: 2, work: 1100 }));
		const parallel = begin({
			files, apiStacks: 2, api: { ...api, baseCapacity: 4 }, maxWait: 1000, apiLimit: 8,
		});
		parallel.advanceTo(249);
		expect(parallel.depth()).toBe(6);
		parallel.advanceTo(1001);
		expect(parallel.jobs.map((j) => j.submission?.end)).toEqual([250, 250, 500, 500, 750, 750, 1000, 1000]);
		expect(parallel.evidence?.()[1].rows[0][6]).toBe('100%');
		expect(parallel.metrics()['Peak API queue']).toBe(6);
		expect(parallel.refused).toBeGreaterThan(0);
		const checks = parallel.jobs.flatMap((j) => j.pollLog);
		expect(checks.some((poll) => poll.api.apiFull === 8 && poll.api.lane === undefined)).toBe(true);
		const first = parallel.jobs[0];
		expect(first.pollLog[0]).toMatchObject({ at: 376, reply: 384, state: '503' });
		expect(first.firstPollOk).toBeUndefined();
		parallel.advanceTo(1450);
		const admitted = parallel.jobs.flatMap((j) => j.pollLog).filter((poll) => !poll.refusedBy);
		expect(admitted.map((poll) => poll.api)).toEqual([
			{ arrive: 280, start: 1000, end: 1250, lane: 0 },
			{ arrive: 290, start: 1000, end: 1250, lane: 1 },
		]);
		// The original GET completes after a rejected retry. Both IDs work.
		expect(first.firstPoll).toMatchObject({ at: 276, reply: 1272, state: 'Running' });
		expect(first.firstPollOk).toBe(true);
		expect(parallel.metrics()['Valid acks within 500 ms']).toBe(2);
		expect(parallel.evidence?.()[0].rows.find((row) => row[0] === first.name)?.[4]).toBe('1272 ms · Running');
		expect(() => begin({ apiStacks: 1.5 })).toThrow(RangeError);
	});

	it('shares running and queued places between POST and GET, separately from wait time', () => {
		const files = [0, 14, 15, 16].map((start) => ({ start, name: 'File ' + start, size: 2, work: 80 }));
		const offered = { files, clients: 2, db: undefined };
		const polls: PollVisit[] = [];
		const run = begin({ ...offered, apiLimit: 2, onPollAdmission: (_, sent, visit) => {
			expect(sent).toBe(10);
			polls.push(visit);
		} });
		run.advanceTo(23);
		// One POST holds the processor, so only the first of the two
		// simultaneous observers fits. Both hit the same shared rack.
		expect(run.jobs[1].submission).toEqual({ arrive: 14, start: 14, end: 16 });
		expect(polls).toEqual([
			{ arrive: 14, start: 16, end: 18 },
			{ arrive: 14, start: 14, end: 14, apiFull: 2 },
		]);
		expect(run.jobs[0].pollLog[0].api).toBe(polls[0]);
		expect(run.jobs[2].error).toContain('intake full (2)');
		expect(run.jobs[2].queued).toBeUndefined();
		expect(run.jobs[3].submission).toEqual({ arrive: 16, start: 18, end: 20 });
		expect(run.metrics()).toMatchObject({ 'API rejections': 2, 'Rejected uploads': 1, 'Peak API queue': 1 });

		const impatient = begin({ ...offered, apiLimit: 8, maxWait: 1 });
		impatient.advanceTo(23);
		expect(impatient.jobs[0].pollLog[0].state).toBe('503');
		expect(impatient.jobs[0].pollLog[0].api.apiFull).toBeUndefined();
		expect(impatient.jobs[3].error).toContain('1 ms wait limit');
		expect(impatient.jobs[3].submission?.apiFull).toBeUndefined();
	});

	it('keeps bytes until the store answers, with one write per flush and one POST per file', () => {
		const run = begin();
		const [j] = run.jobs;
		run.advanceTo(13);
		expect(j.final).toBe(10);
		expect(j.buffer).toBe(6);
		expect(j.staged).toBe(0);
		run.advanceTo(15);
		expect(j.staged).toBe(2);
		expect(j.buffer).toBe(6);
		run.advanceTo(19);
		expect(j.buffer).toBe(4);
		run.advanceTo(37);
		expect(j.staging.map(({ sent, arrive, start, end, stored }) => [sent, arrive, start, end, stored])).toEqual([
			[0, 4, 4, 14, 2], [5, 9, 14, 24, 4], [10, 14, 24, 34, 6],
		]);
		expect(j.queued).toBeUndefined();
		expect(run.traffic.stays.filter((s) => s.node === api.id)).toHaveLength(1);
		run.advanceTo(53);
		expect(j.queued).toBe(52);
		expect(j.buffer).toBe(0);
		expect(run.metrics()['Staging writes']).toBe(3);

		const buffered = begin({ stream: false });
		buffered.advanceTo(53);
		expect(buffered.metrics()['Staging writes']).toBe(1);
		expect(buffered.jobs[0].staging[0]).toMatchObject({ sent: 10, end: 24, size: 6 });
		expect(buffered.jobs[0].queued).toBe(42);
	});

	it('reserves cleanup behind all earlier writes and never creates a cancelled job', () => {
		const files = [{ name: 'Letter', size: 8, cancelAt: 5, work: 40, start: 0 }];
		const run = begin({ files });
		const [j] = run.jobs;
		run.advanceTo(35);
		expect(j.staged).toBe(5);
		expect(j.abortedAt).toBe(10);
		expect(j.queued).toBeUndefined();
		run.advanceTo(51);
		expect(run.metrics()['Orphaned upload data (MiB)']).toBe(5);
		run.advanceTo(53);
		expect(j.staging.at(-1)).toMatchObject({ operation: 'delete', sent: 38, start: 42, end: 52, size: 5 });
		expect(j.stagedAtDisconnect).toBe(5);
		expect(run.metrics()['Orphaned upload data (MiB)']).toBe(0);
		expect(j.enqueued).toBeUndefined();
		expect(j.ack).toBeUndefined();
		const keep = begin({ files, discard: false });
		keep.advanceTo(1500);
		expect(keep.jobs[0].staging).toEqual(j.staging.slice(0, 3));
		expect(keep.jobs[0].staged).toBe(5);
	});

	it('rejects an incomplete body even if Node.js accepted its POST', () => {
		const run = begin({ maxWait: 1 });
		run.advanceTo(1500);
		const [j] = run.jobs;
		expect(j.staging.some((v) => v.refused)).toBe(true);
		expect(j.staged).toBeLessThan(j.size);
		expect(j.queued).toBeUndefined();
		expect(j.ready).toBeUndefined();
		expect(j.ack).toBeUndefined();
	});

	it('shares storage across files including a local disk, independently of step size', () => {
		const files = ['Report', 'Receipt'].map((name) => ({ name, start: 0, size: 4, work: 60 }));
		for (const db of [disk, undefined]) {
			const whole = begin({ files, db });
			const stepped = begin({ files, db });
			whole.advanceTo(1500);
			for (let i = 1; i <= 1500; i++) stepped.advanceTo(i);
			expect(stepped.jobs).toEqual(whole.jobs);
			expect(stepped.metrics()).toEqual(whole.metrics());
			const [a, b] = whole.jobs;
			expect(b.staging[0].start).toBe(a.staging[0].end);
			expect(b.staging[0].start).toBeGreaterThan(b.staging[0].arrive);
			expect(whole.metrics()['Valid acks within 500 ms']).toBe(2);
		}
	});
});
