import { describe, it, expect } from 'vitest';
import { host, workload, validPlan, type Infrastructure } from '../plan';
import { InfrastructureRun } from '../runtime';

function cluster(): Infrastructure {
	return {
		regions: [{ id: 'A', control: { x: 3, y: 3 }, managed: 0, weight: 1 }],
		hosts: [
			host('N1', 'A', { x: 7, y: 2, width: 5, height: 1 }),
			host('N2', 'A', { x: 7, y: 5, width: 5, height: 1 }),
		],
		workloads: [workload('site', 'A', 'nodejs')],
		routing: 'weighted',
		ttl: 0,
		links: [],
	};
}
describe('resource allocation', () => {
	it('does not split a Pod or treat free space as a contiguous packing puzzle', () => {
		const plan = cluster();
		plan.workloads[0].units = 6;
		const rejected = new InfrastructureRun(plan, { duration: 2 }).snapshot();
		expect(rejected).toMatchObject({ used: 0, pending: 1, capacity: 10 });
		expect(rejected.groups[0].reason).toContain('N1 — Needs 6');
		expect(rejected.groups[0].reason).toContain('N2 — Needs 6');
		plan.hosts.length = 1;
		plan.hosts[0].height = 2;
		for (const [replicas, units] of [
			[10, 1],
			[1, 10],
			[2, 5],
		]) {
			Object.assign(plan.workloads[0], { replicas, units });
			const run = new InfrastructureRun(plan, { duration: 2 });
			run.advanceTo(2000);
			expect(run.snapshot()).toMatchObject({ used: 10, ready: replicas, pending: 0 });
		}
	});
	it('a taint repels, a selector requires, and unconnected hosts are ineligible', () => {
		const plan = cluster();
		Object.assign(plan.hosts[1], { taint: 'NoSchedule', pool: 'render' });
		const w = plan.workloads[0];
		w.selector = 'render';
		const start = () => new InfrastructureRun(plan, { duration: 2 }).snapshot();
		expect(start().pending).toBe(1);
		w.tolerate = true;
		expect(start().nodes.map((n) => n.used)).toEqual([0, 1]);
		plan.hosts[1].joined = false;
		expect(start().pending).toBe(1);
		w.standalone = 'N2';
		delete plan.regions[0].control;
		expect(start().nodes.map((n) => n.used)).toEqual([0, 1]);
	});
	it('keeps a failed update out of the ready endpoint set', () => {
		const p = cluster();
		Object.assign(p.workloads[0], { rollAt: 3, nextVersion: 3 });
		const run = new InfrastructureRun(p, {
			duration: 9,
			requests: [{ at: 2, until: 8, service: 'web', rate: 50, deadline: 200 }],
		});
		run.advanceTo(9000);
		expect(run.snapshot()).toMatchObject({ ready: 1, used: 2, versions: { 1: 300 }, served: 300 });
		expect(run.snapshot().nodes[1].pods[0].phase).toBe('failed');
	});
	it('keeps Pod identity and disk through a process crash, replaces both on deletion without a volume', () => {
		for (const volume of [true, false]) {
			const p = cluster();
			p.workloads = [{ ...workload('writer', 'A', 'postgresql'), volume }];
			const run = new InfrastructureRun(p, {
				duration: 10,
				faults: [
					{ kind: 'crash', target: 'writer', at: 3, until: 4 },
					{ kind: 'delete', target: 'writer', at: 6, until: 7 },
				],
				records: [
					{ at: 2, service: 'db', action: 'write', key: 'A' },
					{ at: 5, service: 'db', action: 'read', key: 'A' },
					{ at: 8, service: 'db', action: 'read', key: 'A' },
				],
			});
			const initial = run.snapshot().nodes[0].pods[0].id;
			run.advanceTo(5100);
			expect(run.snapshot().nodes[0].pods[0]).toMatchObject({ id: initial, restarts: 1 });
			expect(run.snapshot().reads).toBe(1);
			run.advanceTo(10000);
			expect(run.snapshot().nodes[0].pods[0].id).not.toBe(initial);
			expect(run.snapshot().reads).toBe(volume ? 2 : 1);
		}
	});
	it('charges for sidecars per Pod and agents per host, and collects real requests', () => {
		const p = cluster();
		p.workloads[0].replicas = 3;
		for (const strategy of ['sidecar', 'daemon'] as const) {
			p.workloads[0].sidecar = strategy === 'sidecar';
			if (strategy === 'daemon') p.workloads.push(workload('agent', 'A', 'otel'));
			const run = new InfrastructureRun(p, {
				duration: 4,
				requests: [{ at: 2, until: 3, service: 'web', rate: 100, deadline: 200 }],
			});
			run.advanceTo(4000);
			expect(run.snapshot()).toMatchObject({ logged: 100, used: strategy === 'daemon' ? 5 : 6 });
		}
	});
	it('does not allow overlapping areas or a host spanning a regional gap', () => {
		const p = cluster();
		expect(validPlan(JSON.parse(JSON.stringify(p)))).toBe(true);
		p.hosts[0].height = 4;
		expect(validPlan(p)).toBe(false);
		p.hosts[0].x = 12;
		expect(validPlan(p)).toBe(false);
		p.hosts[0].x = 3;
		expect(validPlan(p)).toBe(false);
	});
});
describe('cloud capacity', () => {
	it('starts one compatible idle rental, pays through boot and releases it after a Job', () => {
		const p = cluster();
		for (const h of p.hosts) Object.assign(h, { purchase: 'on-demand', start: 'automatic' });
		p.workloads = [{ ...workload('cut', 'A', 'ffmpeg'), controller: 'Job' }];
		const run = new InfrastructureRun(p, {
			duration: 16,
			jobs: [{ at: 1, count: 1, workMs: 500, service: 'video' }],
		});
		expect(run.snapshot().nodes.map((n) => n.phase)).toEqual(['starting', 'idle']);
		run.advanceTo(3000);
		expect(run.snapshot()).toMatchObject({ rent: 1.2, ready: 0, pending: 1 });
		run.advanceTo(16000);
		expect(run.snapshot()).toMatchObject({
			ready: 0,
			completed: 1,
			nodes: [{ phase: 'idle' }, { phase: 'idle' }],
		});
		expect(run.snapshot().rent).toBeLessThan(6.4);
	});
	it('a spending commitment is billed when unavailable, a reservation protects supply', () => {
		const p = cluster();
		Object.assign(p.hosts[0], { purchase: 'committed', start: 'scheduled', from: 2 });
		Object.assign(p.hosts[1], { purchase: 'reserved', start: 'scheduled', from: 2 });
		const run = new InfrastructureRun(p, {
			duration: 8,
			faults: [{ kind: 'shortage', target: 'A', at: 1, until: 9 }],
		});
		run.advanceTo(8000);
		expect(run.snapshot()).toMatchObject({
			rent: 5.2,
			nodes: [{ phase: 'unavailable' }, { phase: 'ready', used: 1 }],
		});
	});
	it('respects a hard managed spending ceiling without provisioning machines', () => {
		const p = cluster();
		p.hosts = [];
		p.regions[0].managed = 1;
		const run = new InfrastructureRun(p, { duration: 20 });
		run.advanceTo(3000);
		expect(run.snapshot().ready).toBe(1);
		run.advanceTo(20000);
		expect(run.snapshot()).toMatchObject({ managed: 0.96, ready: 0, pending: 1 });
	});
	it('retries interrupted jobs without counting the obsolete completion', () => {
		const p = cluster();
		p.hosts[0].purchase = 'spot';
		p.workloads = [workload('worker', 'A', 'ffmpeg')];
		const run = new InfrastructureRun(p, {
			duration: 12,
			jobs: [{ at: 1, count: 1, workMs: 4000, service: 'video' }],
			faults: [{ kind: 'spot', at: 3, until: 7, target: 'A' }],
		});
		run.advanceTo(6000);
		expect(run.snapshot()).toMatchObject({ completed: 0, retries: 1 });
		run.advanceTo(12000);
		expect(run.snapshot()).toMatchObject({ completed: 1, retries: 1 });
	});
});
it('only NoExecute dislodges an intolerant running Pod when a host becomes dedicated', () => {
	for (const taint of ['NoSchedule', 'NoExecute'] as const) {
		const plan = cluster();
		Object.assign(plan.hosts[0], { taint, taintAt: 3 });
		const run = new InfrastructureRun(plan, { duration: 7 });
		run.advanceTo(2000);
		expect(run.snapshot().nodes[0].used).toBe(1);
		run.advanceTo(7000);
		expect(run.snapshot().nodes[0].used).toBe(taint === 'NoExecute' ? 0 : 1);
	}
});

it('bills a started managed second even when a short Job terminates before it closes', () => {
	const p = cluster();
	p.hosts = [];
	p.regions[0].managed = 1;
	p.workloads = [{ ...workload('cut', 'A', 'ffmpeg'), controller: 'Job' }];
	const run = new InfrastructureRun(p, {
		duration: 4,
		jobs: [{ at: 1, count: 1, workMs: 200, service: 'video' }],
	});
	run.advanceTo(4000);
	expect(run.snapshot()).toMatchObject({ completed: 1, managed: 0.24, used: 0 });
});

it('pins replicas to a connected host and leaves them Pending if that host goes away', () => {
	const p = cluster();
	p.workloads[0].requiredHost = 'N2';
	expect(validPlan(p)).toBe(true);
	const run = new InfrastructureRun(p, {
		duration: 6,
		faults: [{ kind: 'host', target: 'N2', at: 3, until: 7 }],
	});
	expect(run.snapshot().nodes.map((n) => n.used)).toEqual([0, 1]);
	run.advanceTo(6000);
	expect(run.snapshot()).toMatchObject({ ready: 0, pending: 1 });
	expect(run.snapshot().groups[0].reason).toContain('N1 — Requires host N2');
});

it('discards the previous encode timer when the restarted container gets its own job back', () => {
	const p = cluster();
	p.workloads = [workload('cut', 'A', 'ffmpeg')];
	const run = new InfrastructureRun(p, {
		duration: 10,
		jobs: [{ at: 1, count: 1, service: 'video', workMs: 4000 }],
		faults: [{ at: 3, until: 4, kind: 'crash', target: 'cut' }],
	});
	run.advanceTo(6000);
	expect(run.snapshot()).toMatchObject({ completed: 0, retries: 1, crashes: 1 });
	run.advanceTo(10000);
	expect(run.snapshot()).toMatchObject({ completed: 1, first: 8004 });
});
