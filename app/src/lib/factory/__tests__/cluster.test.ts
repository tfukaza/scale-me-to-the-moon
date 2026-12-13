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

describe('requests and jobs in the cluster', () => {
	const started = (setup?: (cluster: ClusterTrial) => void) => {
		const cluster = new ClusterTrial();
		setup?.(cluster);
		cluster.start();
		return cluster;
	};

	it('sends each web request from the visitors through the Service to a node with a ready web Pod, and back', () => {
		const cluster = started();
		cluster.tick();
		const { legs, stays, flow, replyFlow } = cluster.traffic;
		const first = legs[0].id;
		expect(legs.filter(leg => leg.id === first).map(leg => [leg.from + '>' + leg.to, leg.reply, +leg.t0.toFixed(2), +leg.t1.toFixed(2)])).toEqual([
			['clients>web', false, 0, 4], ['web>node-1', false, 4, 8],
			['web>node-1', true, 19.36, 23.36], ['clients>web', true, 23.36, 27.36],
		]);
		expect(stays.filter(stay => stay.id === first)).toMatchObject([{ node: 'node-1', arrive: 8, start: 8, rejected: false }]);
		expect(cluster.snapshot()).toMatchObject({ demand: 42, servedNow: 42, webServed: 42 });
		// The cables' meters are what crossed them in the second that ended.
		expect([flow.get('clients>web'), flow.get('web>node-1'), replyFlow.get('web>node-1'), replyFlow.get('clients>web')]).toEqual([42, 42, 42, 42]);
	});

	it('lets a Pod carry a short line through a surge and turns away what would be late', () => {
		const cluster = started();
		advance(cluster, 12);
		// One Pod does 88 a second. In the first second of the crowd, 15 more wait in its line and are still on time.
		expect(advance(cluster, 1)).toMatchObject({ demand: 225, servedNow: 103 });
		expect(advance(cluster, 1)).toMatchObject({ demand: 225, servedNow: 88 });
		const sent = new Map<number, number>();
		let late = 0, turnedAway = 0;
		for (const leg of cluster.traffic.legs) {
			if (leg.from !== 'clients') continue;
			if (!leg.reply) sent.set(leg.id, leg.t0);
			else if (leg.t1 - sent.get(leg.id)! > 200) late++;
		}
		// A request the Pod cannot answer in time is turned away at the node.
		for (const stay of cluster.traffic.stays) if (stay.rejected && sent.get(stay.id)! >= 13_000) turnedAway++;
		expect(late).toBe(0);
		expect(turnedAway).toBe(225 - 88);
	});

	it('shares requests between ready Pods in turn', () => {
		// Node 1 has room for two web Pods beside its render Pod. The third goes to node 2.
		const cluster = started(trial => {
			trial.provision(1, 'cloud');
			trial.scale('web', 3);
		});
		advance(cluster, 9);
		expect(cluster.snapshot().workloads.web.ready).toBe(3);
		cluster.tick();
		expect([cluster.traffic.flow.get('web>node-1'), cluster.traffic.flow.get('web>node-2')]).toEqual([28, 14]);
	});

	it('answers nothing while no web Pod is ready', () => {
		const cluster = started();
		cluster.fail(0);
		expect(advance(cluster, 1)).toMatchObject({ demand: 42, servedNow: 0, webServed: 0 });
		expect(cluster.traffic.stays.filter(stay => stay.rejected && stay.node === 'web')).toHaveLength(42);
	});

	it('loses the replies a Pod still owed when its node fails', () => {
		const cluster = started();
		advance(cluster, 13);
		const before = cluster.snapshot().webServed;
		let owed = 0;
		for (const stay of cluster.traffic.stays) if (stay.kind === 'read' && !stay.rejected && stay.end > 13_000) owed++;
		// One request under way and the 15 in line behind it.
		expect(owed).toBe(16);
		cluster.fail(0);
		expect(cluster.snapshot().webServed).toBe(before - owed);
	});

	it('holds render jobs in the queue and gives each free render Pod one job for a second', () => {
		const cluster = started();
		expect(advance(cluster, 12)).toMatchObject({ jobs: 0, jobsDone: 0 });
		// 36 uploads arrive as second 12 opens. The one render Pod takes the oldest.
		cluster.advanceTo(12_500);
		expect(cluster.snapshot()).toMatchObject({ jobs: 35, jobsDone: 0 });
		const waiting = cluster.traffic.stays.filter(stay => stay.node === 'render');
		expect(waiting).toHaveLength(36);
		expect(waiting.filter(stay => stay.start === 12_000)).toHaveLength(1);
		expect(advance(cluster, 1)).toMatchObject({ time: 13, jobs: 35, jobsDone: 1 });
		expect(advance(cluster, 1)).toMatchObject({ time: 14, jobs: 34, jobsDone: 2 });
		expect(cluster.traffic.flow.get('render>node-1')).toBe(1);
		expect(cluster.traffic.replyFlow.get('render>node-1')).toBe(1);
	});

	it('puts a job that loses its Pod back in line for another Pod, and counts it once', () => {
		const cluster = started(trial => {
			trial.provision(1, 'cloud');
			trial.scale('render', 2);
		});
		cluster.advanceTo(12_500);
		expect(cluster.snapshot()).toMatchObject({ jobs: 34, jobsDone: 0, workloads: { render: { ready: 2 } } });
		cluster.fail(1);
		// The job the lost Pod had is waiting again, and its half second of work is lost.
		expect(cluster.snapshot()).toMatchObject({ jobs: 35, jobsDone: 0 });
		expect(cluster.traffic.stays.filter(stay => stay.node === 'node-2' && stay.lost)).toMatchObject([{ end: 12_500 }]);
		// The Pod that is left does one job a second from second 12 on.
		expect(advance(cluster, 48)).toMatchObject({ done: true, jobsDone: 48, jobs: 6 });
	});

	it('gives the same run whether it is played by the second or in small steps', () => {
		const setup = (trial: ClusterTrial) => {
			trial.provision(1, 'cloud');
			trial.scale('web', 3);
			trial.scale('render', 2);
			trial.autoscale(true);
		};
		const during = (trial: ClusterTrial, at: number) => {
			if (at === 20) trial.fail(1);
			if (at === 24) trial.recover(1);
			if (at === 40) trial.deploy('web', { healthy: true });
		};
		const bySecond = started(setup), fine = started(setup);
		for (let at = 0; at < 60; at++) {
			during(bySecond, at);
			during(fine, at);
			bySecond.tick();
			for (let ms = at * 1000 + 13; ms < (at + 1) * 1000; ms += 137) fine.advanceTo(ms);
			fine.advanceTo((at + 1) * 1000);
			expect(fine.snapshot()).toEqual(bySecond.snapshot());
		}
		expect(fine.traffic.legs.length).toBe(bySecond.traffic.legs.length);
		expect(fine.snapshot().done).toBe(true);
	});

	it('does not move before it is started, and stops at the end of the drill', () => {
		const cluster = new ClusterTrial();
		cluster.advanceTo(5000);
		expect(cluster.now).toBe(0);
		cluster.start();
		cluster.advanceTo(90_000);
		expect(cluster.now).toBe(60_000);
		expect(cluster.snapshot()).toMatchObject({ time: 60, done: true });
	});

	it('answers practice traffic without sending it through the cluster', () => {
		const cluster = started();
		expect(cluster.testTraffic('Web visitor', 5)).toEqual(['5/5 requests served']);
		expect(cluster.testTraffic('Render client', 5)).toEqual(['1/5 jobs finished in the first second']);
		expect(cluster.snapshot()).toMatchObject({ webTotal: 0, jobs: 0, jobsDone: 0 });
	});
});
