import { describe, expect, it } from 'vitest';
import { ClusterTrial } from '../cluster';

function advance(trial: ClusterTrial, seconds: number) {
	for (let i = 0; i < seconds; i++) trial.tick();
	return trial.snapshot();
}

describe('Kubernetes cluster', () => {
	it('starts with mixed workloads and scores provisioned capacity against the same demand', () => {
		const starter = new ClusterTrial();
		expect(advance(starter, 12)).toMatchObject({
			time: 0, hosts: [{ used: { cpu: 2, memory: 6 }, pods: [{ workload: 'web' }, { workload: 'render' }] }],
		});
		starter.start();
		const baseline = advance(starter, 60);
		expect(baseline.passed).toBe(false);
		expect(baseline.jobsDone).toBe(48);
		for (const kind of ['on-prem', 'cloud'] as const) {
			const cluster = new ClusterTrial();
			cluster.provision(1, kind);
			cluster.scale('web', 3);
			cluster.scale('render', 2);
			cluster.start();
			const result = advance(cluster, 60);
			expect(result).toMatchObject({ webTotal: baseline.webTotal, jobsDone: 54, passed: true });
			expect(result.cost).toBe(kind === 'on-prem' ? 18 : 24);
			expect(advance(cluster, 1)).toEqual(result);
		}
	});

	it('reports memory pressure and taints and schedules with an explicit toleration', () => {
		const cluster = new ClusterTrial();
		cluster.provision(1, 'cloud');
		cluster.setHost(1, { taint: 'NoSchedule' });
		cluster.scale('render', 2);
		cluster.start();
		expect(advance(cluster, 3).pending).toMatchObject([{
			workload: 'render', reasons: ['Node 1 · Insufficient memory', 'Node 2 · Untolerated dedicated=render:NoSchedule'],
		}]);
		cluster.deploy('render', { tolerations: ['NoSchedule'] });
		expect(cluster.snapshot().hosts[1].pods).toMatchObject([{ workload: 'render', phase: 'starting', revision: 2 }]);
		const result = advance(cluster, 13);
		expect(result.workloads.render.ready).toBe(2);
		expect(result.pending).toEqual([]);
	});

	it('uses required labels for new placement and spreads eligible replicas across nodes', () => {
		const cluster = new ClusterTrial();
		cluster.provision(1, 'cloud');
		cluster.provision(2, 'cloud');
		cluster.start();
		advance(cluster, 3);
		cluster.scale('web', 3);
		expect(cluster.snapshot().hosts.map((host) => host.used.web)).toEqual([1, 1, 1]);
		cluster.deploy('render', { selector: 'render' });
		expect(cluster.snapshot().pending[0].reasons).toEqual([
			'Node 1 · Requires pool=render', 'Node 2 · Requires pool=render', 'Node 3 · Requires pool=render',
		]);
		cluster.setHost(2, { pool: 'render' });
		expect(advance(cluster, 6).hosts[2].pods).toContainEqual(expect.objectContaining({
			workload: 'render', phase: 'ready', revision: 2,
		}));
		cluster.setHost(2, { pool: 'general' });
		expect(cluster.snapshot().hosts[2].used.render).toBe(1);
	});

	it('keeps running Pods under NoSchedule and replaces only intolerant Pods under NoExecute', () => {
		const cluster = new ClusterTrial();
		cluster.provision(1, 'cloud');
		cluster.start();
		cluster.deploy('web', { tolerations: ['NoExecute'] });
		advance(cluster, 6);
		const current = cluster.snapshot().hosts[0].pods;
		expect(current.map((pod) => pod.workload).sort()).toEqual(['render', 'web']);
		cluster.setHost(0, { taint: 'NoSchedule' });
		expect(cluster.snapshot().hosts[0].pods).toEqual(current);
		cluster.setHost(0, { taint: 'NoExecute' });
		let snapshot = cluster.snapshot();
		expect(snapshot.hosts[0].pods).toEqual(current.filter((pod) => pod.workload === 'web'));
		expect(snapshot.hosts[1].pods).toMatchObject([{ workload: 'render', phase: 'starting' }]);
		cluster.fail(1);
		snapshot = cluster.snapshot();
		expect(snapshot.hosts[1]).toMatchObject({ phase: 'offline', pods: [] });
		expect(snapshot.pending[0].reasons).toContain('Node 2 · Node is offline');
		const cost = snapshot.cost;
		cluster.recover(1);
		expect(advance(cluster, 2).pending).toHaveLength(1);
		expect(advance(cluster, 6).workloads.render.ready).toBe(1);
		cluster.release(1);
		expect(advance(cluster, 3).cost).toBe(cost + 3.2);
	});

	it('holds the serving revision through a failed rollout and waits for surge capacity', () => {
		const cluster = new ClusterTrial();
		cluster.scale('web', 2);
		cluster.start();
		advance(cluster, 5);
		cluster.deploy('web', { healthy: false });
		expect(cluster.snapshot().pending[0].reasons).toEqual(['Node 1 · Insufficient memory']);
		cluster.provision(1, 'cloud');
		const stalled = advance(cluster, 8);
		expect(stalled.workloads.web.ready).toBe(2);
		expect(stalled.hosts[1].pods).toMatchObject([{ phase: 'failed', revision: 2 }]);
		cluster.deploy('web', { healthy: true });
		expect(advance(cluster, 14).hosts.flatMap((host) => host.pods)
			.filter((pod) => pod.workload === 'web')).toMatchObject([
			{ phase: 'ready', revision: 3 }, { phase: 'ready', revision: 3 },
		]);
	});

	it('reports exhausted CPU even when a different node is reserved for Render', () => {
		const cluster = new ClusterTrial();
		cluster.provision(1, 'cloud');
		cluster.setHost(1, { pool: 'render' });
		cluster.setHost(1, { taint: 'NoSchedule' });
		cluster.deploy('render', { selector: 'render', tolerations: ['NoSchedule'] });
		cluster.start();
		advance(cluster, 9);
		cluster.scale('web', 4);
		advance(cluster, 5);
		cluster.deploy('web', { healthy: true });
		expect(cluster.snapshot().pending[0].reasons).toEqual([
			'Node 1 · Insufficient CPU', 'Node 2 · Untolerated dedicated=render:NoSchedule',
		]);
	});

	it('lets HPA request capacity and later return to the configured minimum', () => {
		const cluster = new ClusterTrial();
		cluster.provision(1, 'cloud');
		cluster.autoscale(true);
		cluster.start();
		expect(advance(cluster, 31).workloads.web).toMatchObject({ desired: 4, ready: 4 });
		expect(advance(cluster, 10).workloads.web).toMatchObject({ desired: 2, ready: 2 });
		expect(advance(cluster, 16).workloads.web).toMatchObject({ desired: 1 });
	});
});

describe('cloud node autoscaling', () => {
	it('leases capacity for unscheduled Pods and accounts for a booting node', () => {
		const cluster = new ClusterTrial();
		cluster.start();
		cluster.scale('web', 3);
		expect(advance(cluster, 1).hosts).toHaveLength(1);
		cluster.setCloudAuto(true);
		expect(advance(cluster, 1).hosts[1]).toMatchObject({ kind: 'cloud', phase: 'starting', pods: [] });
		expect(advance(cluster, 2).hosts).toHaveLength(2);
		expect(advance(cluster, 1)).toMatchObject({ pending: [], cost: 1.2 });
		cluster.setCloudAuto(false);
		cluster.release(1);
		expect(advance(cluster, 2).hosts).toHaveLength(1);
	});

	it('uses existing capacity and skips cloud nodes that cannot satisfy a selector', () => {
		const cluster = new ClusterTrial();
		cluster.setCloudAuto(true);
		cluster.start();
		cluster.scale('web', 2);
		expect(advance(cluster, 1).hosts).toHaveLength(1);
		cluster.deploy('render', { selector: 'render' });
		expect(advance(cluster, 5)).toMatchObject({ cost: 0, pending: [{ workload: 'render' }] });
	});
});
