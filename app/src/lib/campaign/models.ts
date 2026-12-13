import { uploadIntake } from './depth-transfer-upload';
import { MonitorTransitions } from '../measure/run';
import { stackModels } from './service-stacks';
import { partitioning } from './partitioning';
import { operationModels } from './operations';
import { networkLessons } from './network-lessons';
import { Clickstream, clickProfiles } from '../factory/clickstream';
import { storageNetworkModels } from './storage-network';
import { activityFloor, clusterFloor, incidentFloor } from './model-floors';
import { accessBoard } from '../factory/access-board';
import { ActivityTrial } from '../factory/activity-history';
import { ClusterTrial } from '../factory/cluster';
import type { CaseBrief } from '../factory/cases/catalog';
import { IncidentTrial } from '../factory/cases/trial';
import { initialPolicy, ScalingTrial, type Contract } from '../factory/scaling';
import { accessScenarios, accessRuleLabels } from '../factory/access-scenarios';
import { AccessSession } from '../factory/access-session';
import { blogSchema } from './blog-schema';
import type { Model } from './experiment';
import type { Settings } from './runtime';

const activity: Model = s => {
	const sim = new ActivityTrial({ pipeline: s.path === 'Direct write' ? 'direct' : 'log',
		read: s.read === 'QUORUM' ? 'QUORUM' : 'ONE', write: s.write === 'ONE' ? 'ONE' : 'QUORUM',
		workers: Number(s.workers ?? 2) }, Number(s.retention ?? 20));
	return { floor: () => activityFloor(sim, s.path === 'Direct write'), roles: ['Activity producer'], practice: (_,count) => sim.testTraffic(count),
		step: () => sim.tick(), apply(action) {
		if (action === 'pause') sim.pausedHistory = true;
		if (action === 'resume') sim.pausedHistory = false;
		if (action === 'isolate') sim.store.isolate(sim.time);
		if (action === 'replay') sim.rebuild(s.replay === 'Earliest retained offset');
	}, metrics() {
		const group = sim.log.snapshot().groups[0];
		return { 'Accepted events': sim.accepted, 'History entries': sim.history.size, 'Analytics events': sim.analytics.size,
			'History lag': group.lag, 'Expired offsets': group.skipped, 'Replayed writes': sim.replayed, 'Retained rows rebuilt': sim.rebuilt,
			'Stale reads': sim.stale, 'Incomplete histories': sim.incomplete, 'Unavailable reads': sim.unavailable };
	} };
};

const cluster: Model = s => {
	const sim = new ClusterTrial();
	if (s.host !== 'One node') sim.provision(1, 'cloud');
	if (s.pool) {
		sim.setHost(1, { pool: s.pool === 'Render' ? 'render' : 'general' });
		sim.deploy('render', { selector: 'render' });
	}
	if (s.tolerate) {
		sim.setHost(1, { taint: 'NoSchedule' });
		sim.deploy('render', { tolerations: s.tolerate === 'Allow dedicated render pool' ? ['NoSchedule'] : [] });
	}
	sim.scale('web', Number(s.web ?? 3)); sim.scale('render', Number(s.render ?? 2));
	sim.autoscale(s.auto === 'Autoscale'); sim.setCloudAuto(s.cloud === 'Lease on demand');
	sim.start();
	return {floor: () => clusterFloor(sim), roles: ['Web visitor','Render client'], practice: (role,count) => sim.testTraffic(role,count),
		step: () => sim.tick(), apply(action) {
		if (action === 'failure') sim.fail(1);
		if (action === 'recover' && s.recover === 'Recover node') sim.recover(1);
		if (action === 'deploy') sim.deploy('web', { healthy: s.revision === 'Healthy revision' });
	}, metrics() {
		const frame = sim.snapshot();
		return { 'Render jobs finished': frame.jobsDone, 'Ready web Pods': frame.workloads.web.ready,
			'Ready render Pods': frame.workloads.render.ready, 'Pending Pods': frame.pending.length,
			'Web requests served':frame.webServed, 'Cluster cost': frame.cost, 'Serving updated Pods': frame.hosts.flatMap(host => host.pods).filter(p => p.workload === 'web' && p.revision > 1 && p.phase === 'ready').length };
	} };
};
export function incidentSimulation(brief: CaseBrief, s: Settings) {
	const design = Object.fromEntries(brief.dials.filter(d => s[d.key] !== undefined).map(d => [d.key, Number(s[d.key])]));
	const sim = new IncidentTrial(brief, design, Number(s.workloadSeed ?? 7143));
	const monitor = new MonitorTransitions();
	return { floor: incidentFloor(sim), roles: [sim.userType], practice: (_role: string,count: 1 | 5) => sim.testTraffic(count), events: () => monitor.read(sim.dashboard), step: () => sim.tick(), apply() {}, metrics() {
		const result = sim.result;
		return Object.fromEntries([...brief.recipe.promises.map((p, i) => [p.label + ' (%)', result.scores[i]]),
			['Hourly cost', result.cost], ...result.continuity.map(c => [brief.recipe.promises[c.promise].label + ' blackout (s)',c.longest]), ['Customer promises met', Number(result.passed)]]);
	} };
};
const scale: Model = (s, board) => {
	const contract = s.contract as Contract;
	const policy = initialPolicy(contract);
	if (contract === 'feature' || contract === 'lease') Object.assign(policy.app, { columns: 3, rows: 2, minimum: Number(s.minimum ?? 2), maximum: 6, auto: true });
	policy.committed = Number(s.reserved ?? 0);
	if (contract === 'lease') Object.assign(policy.app, { columns:1, rows:3, minimum:2, maximum:3 });
	if (contract === 'readers' || contract === 'editors') Object.assign(policy.replica, { columns: 2, rows: 2, minimum: 4, maximum: 4 });
	policy.readRoute = s.route === 'Primary only' ? 'primary' : s.route === 'All reads' ? 'all' : 'public';
	policy.primaryLevel = Number(s.writer ?? 1);
	if (board) {
		const capacity = (kind: 'app' | 'replica') => board.nodes.reduce((total,n)=>total+(n.kind===kind?n.level:0),0);
		const limit = Math.min(6,capacity('app'));
		Object.assign(policy.app,{columns:1,rows:limit,minimum:Math.min(limit,policy.app.minimum),maximum:limit});
		const copies=capacity('replica');
		Object.assign(policy.replica,{columns:1,rows:copies,minimum:copies,maximum:copies});
		policy.primaryLevel=board.nodes.find(n=>n.kind==='primary')?.level ?? 1;
	}
	const sim = new ScalingTrial(contract, policy);
	const monitor = new MonitorTransitions();
	return { roles: ['Reader'], practice: (_,count) => { const test = new ScalingTrial(contract,policy); test.tick(count);
		return [test.onTime + '/' + count + ' readers served within 200 ms']; }, events: () => monitor.read(sim.snapshot().monitor), step: () => sim.tick(), apply(action) {
		if (action === 'prewarm' && s.provision === 'Prewarm before each surge') sim.addCopy();
	}, metrics() {
		const frame = sim.snapshot();
		return { 'On time (%)': frame.percent, 'Lease credits': frame.cost, 'Customer promises met': Number(frame.passed),
			'Fresh author rereads': sim.authorReads - sim.stale };
	} };
};
const access: Model = s => {
	const scenario = accessScenarios.find(item => item.id === s.scenario)!;
	const sim = new AccessSession(scenario);
	for (const key of ['read','write'] as const) {
		const rule = scenario[key === 'read' ? 'readOptions' : 'writeOptions'].find(rule => accessRuleLabels[rule] === s[key]);
		if (rule) sim.changePolicy({ [key]: rule });
	}
	if (s.cacheOrder) sim.changePolicy({ cacheOrder: s.cacheOrder === 'Before cache lookup' ? 'before-cache' : 'after-miss' });
	const monitor = new MonitorTransitions();
	const board = accessBoard(scenario);
	return { floor: () => ({ board, flow: sim.flow, replyFlow: sim.replyFlow, condition: () => '', queue: () => 0 }),
		roles: sim.roles, practice: (role,count) => sim.testTraffic(role,count), events: () => monitor.read(sim.snapshot().monitor), step: () => sim.tick(), apply() {}, metrics() {
		const snap = sim.snapshot();
		return { 'Correct requests': snap.correct, 'Unauthorized writes': snap.unwantedWrites, 'Protected releases': snap.releases,
			...Object.fromEntries(snap.market?.rows.map(row => [row.label, row.correct]) ?? []) };
	}, visuals: () => sim.snapshot().market?.profiles.map(profile => ({ label: profile.label,
			detail: profile.latest ? profile.correct + '/' + profile.offered + ' correct · ' + profile.latest.resourceLabel + ' · ' + profile.latest.decision : 'Awaiting first request',
			status: profile.latest ? profile.latest.correct ? 'good' : 'missed' : 'waiting' })) ?? [],
		evidence: () => {
			const { market, traces } = sim.snapshot();
			if (market) return [{ title: 'Market permissions', columns: ['Promise', 'Correct', 'Offered'],
				rows: market.rows.map(row => [row.label, String(row.correct), String(row.offered)]) }];
			const failed = traces.find(trace => !trace.correct);
			return [{
				title: 'Permission decisions',
				columns: ['Actor', 'Request', 'Expected', 'Actual'],
				rows: traces.map(trace => [trace.request.actorLabel, trace.request.label, trace.request.expected, trace.decision]),
				issue: failed && (failed.request.actorLabel + ' · ' + failed.request.label + ' received an unexpected response.'),
			}];
		} };
};
const reporting: Model = settings => {
	const sim = new Clickstream({ mode: settings.mode === 'Buffered' ? 'buffered' : 'inline',
		workers:2, buffer:160, mirror: settings.store === 'Mirrored store' }, Number(settings.workloadSeed ?? 7143), 0, clickProfiles[0]);
	const monitor = new MonitorTransitions();
	return { roles: ['Link visitor'], practice: (_,count) => { sim.tick(count); while (!sim.done) sim.tick(0);
		return [sim.onTime + '/' + count + ' on-time redirects · ' + sim.countedByClose + ' counted']; },
		events: () => monitor.read(sim.dashboard), step: () => sim.tick(), apply() {}, metrics() {
		const result = sim.result();
		return { 'Timely redirects (%)':result.fast, 'Clicks counted by close (%)':result.report };
	} };
};
/** The model function a recipe names, when it has one (see `InstalledModel`). */
export function modelFor(name: string): Model | undefined {
	return Object.hasOwn(models, name) ? models[name as keyof typeof models] : undefined;
}
export const models = { uploadIntake, ...stackModels, partitioning, ...operationModels, ...networkLessons, reporting, ...storageNetworkModels, activity, cluster, scale, access, blogSchema };
