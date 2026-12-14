import { expect, it } from 'vitest';
import { messageHopMs } from '../../game/traffic';
import {
	ProgressRun,
	receipts,
	pollIntervals,
	progressPlan,
	reportPlan,
	progressStarter,
	type ProgressDesign,
	type ProgressPlan,
} from '../progress';

const connected: ProgressDesign = {
	ticket: 'queued',
	linked: true,
	interval: 250,
};
function finish(design: ProgressDesign = connected, plan: ProgressPlan = progressPlan, step = plan.duration) {
	const run = new ProgressRun(plan, design);
	for (let t = step; t < plan.duration; t += step) run.advanceTo(t);
	run.advanceTo(plan.duration);
	return run;
}
it('commits one indexed row per job, hands off in order and reports each result to its own customer', () => {
	const run = new ProgressRun(progressPlan, connected);
	const [one, two] = run.jobs;
	run.advanceTo(269);
	expect(one.status).toBe('Queued');
	expect(one.enqueued).toBeUndefined();
	expect(one.ack).toBeUndefined();
	run.advanceTo(1000);
	expect(run.queue.depth).toBe(1);
	expect(run.active).toBe(0);
	expect(run.queue.places[0].id).toBe(2);
	expect(run.snapshot()).toMatchObject({ busy: 1, waiting: 1, acks: 2 });
	expect(one.status).toBe('Running');
	expect(two.status).toBe('Queued');
	expect(two.latest?.state).toBe('Queued');
	expect(two.startWork).toBeUndefined();
	run.advanceTo(1632);
	expect(one.ready).toBeDefined();
	expect(one.done).toBeUndefined();
	expect(one.latest?.state).toBe('Running');
	expect(run.queue.depth).toBe(0);
	expect(run.queue.departures[0].id).toBe(2);
	run.advanceTo(1650);
	expect(one.status).toBe('Completed');
	expect(one.latest?.state).toBe('Running');
	expect(two.status).toBe('Running');
	expect(run.active).toBe(1);
	run.advanceTo(run.duration);
	for (const j of run.jobs) {
		expect(j.queued!).toBeLessThan(j.enqueued!);
		expect(j.enqueued!).toBeLessThan(j.ack!);
		expect(j.running!).toBeGreaterThan(j.startWork!);
		expect(j.done!).toBeGreaterThan(j.ready!);
		expect(j.observed!).toBeGreaterThan(j.done!);
		expect(j.latest?.state).toBe('Completed');
	}
	expect(run.active).toBe(-1);
	expect(run.snapshot()).toMatchObject({
		passed: true,
		completed: 2,
		seen: 2,
		rejected: 0,
		why: '',
	});
});

it('captures status when the read completes, before the response crosses the last two cables', () => {
	const run = new ProgressRun(progressPlan, { ...connected, interval: 1331 });
	run.advanceTo(1645);
	const j = run.jobs[0];
	expect(j.status).toBe('Completed');
	expect(j.latest!.state).toBe('Running');
	expect(j.latest!.reply).toBeGreaterThan(j.done!);
	expect(j.latest!.reply - 2 * messageHopMs).toBeLessThan(j.done!);
});

it('emits each physical hop at departure and keeps real transfer durations', () => {
	const run = new ProgressRun(progressPlan, connected);
	run.advanceTo(10);
	expect(run.traffic.legs[0]).toMatchObject({
		cable: 'client>api',
		t0: 0,
		t1: 250,
	});
	run.advanceTo(1000);
	const cables = new Set<string>();
	for (const leg of run.traffic.legs) {
		cables.add(leg.cable);
		if (leg.kind === 'edit' && leg.from === 'client' && !leg.reply) continue;
		expect(leg.t1 - leg.t0).toBeCloseTo(messageHopMs);
	}
	expect(cables).toEqual(new Set(['client>api', 'api>queue', 'queue>worker', 'api>db', 'worker>db']));
});
it('distinguishes premature tickets, untimely tickets and detached status updates', () => {
	const early = finish(progressStarter),
		late = finish({ ...connected, ticket: 'done' }),
		detached = finish({ ...connected, linked: false });
	expect(early.jobs[0].pollLog[0].state).toBe('404');
	expect(early.snapshot()).toMatchObject({ acks: 0, passed: false });
	expect(late.jobs[0].ack!).toBeGreaterThan(late.jobs[0].done!);
	expect(late.snapshot()).toMatchObject({ acks: 0, seen: 2, passed: false });
	const missing = finish({ ...connected, ticket: 'done', linked: false });
	expect(missing.snapshot()).toMatchObject({
		acks: 0,
		polls: 0,
		completed: 2,
		passed: false,
	});
	expect(missing.issue(missing.jobs[0])).toContain('still waiting');
	expect(detached.snapshot()).toMatchObject({
		acks: 2,
		completed: 2,
		seen: 0,
		passed: false,
	});
	for (const j of detached.jobs) {
		expect(j.running).toBeUndefined();
		expect(j.done).toBeUndefined();
		expect(j.pollLog.every((p) => p.state === 'Queued')).toBe(true);
	}
});
it('charges status reads to the same API as admission', () => {
	const [fast, medium, slow] = pollIntervals.map((interval) => finish({ ...connected, interval }));
	expect(fast.snapshot().rejected).toBeGreaterThan(0);
	expect(fast.jobs[0].failures + fast.jobs[1].failures).toBe(fast.snapshot().rejected);
	expect(fast.jobs[1].wait!).toBeGreaterThan(medium.jobs[1].wait!);
	expect(fast.jobs.some((j) => j.pollLog.some((p) => p.state === '503'))).toBe(true);
	expect(fast.passed).toBe(false);
	expect(medium.passed).toBe(true);
	expect(slow.snapshot().polls).toBeLessThan(medium.snapshot().polls);
	expect(slow.jobs[0].observed! - slow.jobs[0].ready!).toBeGreaterThan(progressPlan.delayMs);
	expect(slow.passed).toBe(false);
});

it('preserves observations across pacing, target and story changes', () => {
	const baseline = finish();
	const changed: ProgressPlan = {
		...progressPlan,
		delayMs: 20,
		files: [
			{ ...progressPlan.files[0], name: 'X' },
			{ ...progressPlan.files[1], name: 'X' },
		],
	};
	const run = finish(connected, changed, 17);
	expect(run.passed).toBe(false);
	expect(run.traffic.legs).toEqual(baseline.traffic.legs);
	expect(run.traffic.stays).toEqual(baseline.traffic.stays);
	for (const [i, j] of run.jobs.entries()) {
		expect(j.pollLog).toEqual(baseline.jobs[i].pollLog);
		expect(j.ready).toBe(baseline.jobs[i].ready);
	}
});

const reports: ProgressDesign = { ...connected, interval: 1200, ledger: true };
it('the office needs three committed states per report even when a customer skipped one', () => {
	const run = new ProgressRun(reportPlan, reports);
	run.advanceTo(300);
	const first = run.records(0);
	expect(first).toMatchObject([{ id: 1, state: 'Queued' }]);
	expect(run.records(1)).toEqual([]);
	expect(run.records(0)).toBe(first);
	expect(Object.isFrozen(first)).toBe(true);
	expect(Object.isFrozen(first[0])).toBe(true);
	run.advanceTo(1000);
	expect(run.records(0)).toHaveLength(2);
	expect(run.records(1)).toHaveLength(1);
	expect(first).toHaveLength(1);
	run.advanceTo(run.duration);
	expect(run.snapshot()).toMatchObject({
		passed: true,
		retained: 6,
		histories: 2,
		polls: 5,
	});
	for (const [i, j] of run.jobs.entries()) {
		expect(j.records.length).toBe(3);
		expect(run.records(i)).toMatchObject([
			{ id: i + 1, state: 'Queued', at: j.queued },
			{ id: i + 1, state: 'Running', at: j.running },
			{ id: i + 1, state: 'Completed', at: j.done },
		]);
		expect(j.status).toBe('Completed');
		expect(j.latest?.state).toBe('Completed');
	}
	expect(run.jobs[0].pollLog.some((p) => p.state === 'Queued')).toBe(false);
	expect(receipts(run.jobs[0])).toMatchObject([
		{ id: 1, state: 'Queued', source: 'api', seen: false },
		{ id: 1, state: 'Running', source: 'worker', seen: true },
		{ id: 1, state: 'Completed', source: 'worker', seen: true },
	]);
});
it('replacing the row loses evidence without changing the workload or the latest answers', () => {
	const ledger = finish(reports, reportPlan, 17);
	const overwrite = finish({ ...reports, ledger: false }, reportPlan);
	expect(overwrite.snapshot()).toMatchObject({
		passed: false,
		retained: 2,
		histories: 0,
		polls: 5,
		seen: 2,
	});
	expect(overwrite.snapshot().why).toContain('1 of 3');
	expect(overwrite.traffic.legs).toEqual(ledger.traffic.legs);
	expect(overwrite.traffic.stays).toEqual(ledger.traffic.stays);
	for (const [i, j] of overwrite.jobs.entries()) {
		expect(overwrite.records(i)).toMatchObject([{ id: i + 1, state: 'Completed', at: j.done }]);
		expect(j.pollLog).toEqual(ledger.jobs[i].pollLog);
	}
	expect(finish({ ...reports, ledger: false }, { ...reportPlan, keepHistory: false }).passed).toBe(true);
	expect(finish({ ...connected, ledger: true }).passed).toBe(true);
});
it('retention alone cannot recover lost updates or reduce demand on the API', () => {
	const detached = finish({ ...reports, linked: false }, reportPlan);
	expect(detached.snapshot()).toMatchObject({
		passed: false,
		histories: 0,
		retained: 2,
		completed: 2,
		seen: 0,
	});
	const regular = finish({ ...connected, ledger: true }, reportPlan);
	expect(regular.snapshot()).toMatchObject({
		passed: false,
		histories: 2,
		seen: 2,
	});
	expect(regular.snapshot().polls).toBeGreaterThan(5);
	expect(regular.snapshot().why).toContain('limit of 5');
	const raised = finish(
		{ ...connected, ledger: true },
		{ ...reportPlan, pollBudget: regular.snapshot().polls },
	);
	expect(raised.passed).toBe(true);
	expect(raised.traffic.legs).toEqual(regular.traffic.legs);
});
