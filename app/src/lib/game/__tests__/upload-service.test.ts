import { describe, expect, it } from 'vitest';
import { uploadService, type UploadPlan } from '../upload-service';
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
