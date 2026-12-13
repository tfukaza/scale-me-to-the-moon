import { uploadIntake } from './depth-transfer-upload';
import { MonitorTransitions } from '../measure/run';
import { stackModels } from './service-stacks';
import { partitioning } from './partitioning';
import { operationModels } from './operations';
import { networkLessons } from './network-lessons';
import { Clickstream, clickProfiles } from '../factory/clickstream';
import { storageNetworkModels } from './storage-network';
import { queueFloor, activityFloor, clusterFloor, renderFloor, incidentFloor } from './model-floors';
import { accessBoard } from '../factory/access-board';
import { ActivityTrial } from '../factory/activity-history';
import { RenderFarm } from '../factory/video';
import { ClusterTrial } from '../factory/cluster';
import { QueueTrial, queueJobStatus } from '../factory/queue-trial';
import { initialQueueDesign, type QueueStage } from '../factory/queue-contracts';
import type { CaseBrief } from '../factory/cases/catalog';
import { IncidentTrial } from '../factory/cases/trial';
import { initialPolicy, ScalingTrial, type Contract } from '../factory/scaling';
import { Factory, measureFactory } from '../factory/engine';
import { publishingStarter, offers, place, link, hourly } from '../factory/topology';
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

const render: Model = s => {
	const farm = new RenderFarm(Number(s.workers ?? 2), s.order === 'Previews first' ? 'Previews first' : 'Arrival order');
	const monitor = new MonitorTransitions();
	return { floor: renderFloor(farm), roles: ['Film uploader'], practice: (_, count) => farm.testTraffic(count), events: () => monitor.read(farm.dashboard), step() { for (let i = 0; i < 4; i++) farm.step(); }, apply() {}, metrics: () => ({
		'Previews ready at 6 s': farm.checkpoint?.previews ?? farm.counts.previews,
		'HD copies ready at 6 s': farm.checkpoint?.hd ?? farm.counts.hd,
		'HD copies still due at 6 s': 8 - (farm.checkpoint?.hd ?? farm.counts.hd),
		'Batch finish (s)': farm.finished ? farm.time : 0,
		'Worker lease ($/hr)': farm.hourlyLease,
	}) };
};
const queue: Model = s => {
	const design = initialQueueDesign(s.stage as QueueStage);
	const connectedWorkers = s.connectedWorkers === undefined ? {} : { connectedWorkers: Number(s.connectedWorkers) };
	switch (design.stage) {
		case 'upload': Object.assign(design, { mode: s.mode === 'Inline' ? 'inline' : 'buffered', workers: Number(s.workers ?? 2),
			capacity: Number(s.capacity ?? 16), profile: s.profile ?? 'burst' }); break;
		case 'receipt':
			design.ack = s.ack === 'On handoff' ? 'handoff' : 'commit';
			design.idempotent = s.dedup !== 'Repeat write';
			design.deliveries = s.deliveries === '1' ? 1 : s.deliveries === '6' ? 6 : 3;
			break;
		case 'order': design.policy = s.order === 'FIFO per order' ? 'keyed' : s.order === 'Global FIFO' ? 'global' : 'parallel'; break;
		case 'priority': design.policy = s.priority === 'Weighted' ? 'weighted' : s.priority === 'Urgent first' ? 'urgent' : 'arrival'; break;
		case 'audit': design.storage = s.storage === '20 seconds' ? 'long' : s.storage === '8 seconds' ? 'short' : 'queue'; break;
	}
	const sim = new QueueTrial({ ...design, ...connectedWorkers });
	return { floor: queueFloor(sim, design.stage === 'upload' && design.mode === 'inline', design.stage === 'audit' && design.storage !== 'queue'),
		roles: sim.roles, practice: (role,count) => sim.testTraffic(role,count), step: () => sim.tick(), apply() {}, visuals: () => sim.visuals(),
		evidence: () => {
			if (design.stage === 'upload') {
				const upload = sim.snapshot().jobs[2];
				return upload ? [{ title: upload.label + ' · Creator status', columns: ['Time (s)', 'Event'],
					rows: upload.trace.map(event => [String(event.at), event.text]) }] : [];
			}
			if (design.stage !== 'receipt') return [];
			const jobs = sim.snapshot().jobs;
			return [{ title: 'Destination writes and broker state', columns: ['Job', 'Write committed', 'Worker acknowledgement', 'Job status'],
				rows: jobs.map(job => [job.label, job.written ? 'Yes' : 'No', job.workerAcknowledgedAt === undefined ? 'None' : job.workerAcknowledgedAt + ' s',
					queueJobStatus[job.status]]) },
			{ title: 'Delivery trace', columns: ['Job', 'Time (s)', 'Event'],
				rows: jobs.slice(0, 3).flatMap(job => job.trace.map(event => [job.label, String(event.at), event.text])) }];
		}, metrics() {
		const snap = sim.snapshot();
		const { card, outcomes } = sim.result();
		const rows: Record<string, number> = { ...(design.stage === 'receipt' ? {} : { 'Jobs completed': snap.completed }), 'Rejected jobs': snap.rejected,
			'Quarantined jobs': snap.deadLetters, 'Customer promises met': Number(card.passed),
			...(snap.lease === null ? {} : { 'Lease ($/hr)': snap.lease }), ...outcomes };
		for (const row of card.rows) if (typeof row.value === 'number') rows[row.label] = row.value;
		return rows;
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
const publishing: Model = s => {
	const board = publishingStarter(false);
	const offer = offers.find(o => o.id === (s.workload ?? 'blog'))!;
	board.nodes[2].level = Number(s.primary ?? 1);
	if (s.cache !== 'Direct reads') {
		const node = place(board, 'cache', 550, 50)!;
		node.cachePolicy = { ttl: Number(s.ttl ?? 8), entries: Number(s.entries ?? 32) };
		link(board, board.nodes[1], node); link(board, node, board.nodes[2]);
	}
	const trial = measureFactory(board, offer, Number(s.workloadSeed ?? 7143));
	let sample = trial.next();
	return { floor: () => {
		const live = sample.done ? undefined : sample.value;
		return { board, flow: live?.flow ?? new Map(), replyFlow: live?.replyFlow ?? new Map(),
			queue: (node: Parameters<Factory['queue']>[0]) => live?.queue(node) ?? 0,
			condition: (id: string) => live?.condition(id) ?? '' };
	}, roles: ['Reader', 'Author'], practice: (role,count) => {
		const test = new Factory(board, offer, Number(s.workloadSeed ?? 7143));
		test.customer(role === 'Author' ? 'edit' : 'read', undefined, 0, undefined, count);
		for (let t = 0; t < 30 && test.pendingCustomer; t++) test.tick('manual');
		return test.practiceReplies.map(trace => 'Request ' + trace.id + ' · ' + (trace.ok ? trace.ms + ' ms' : trace.failure || 'Failed'));
	}, events: () => sample.done ? [] : sample.value.measureEvents, step() { if (!sample.done) sample = trial.next(); }, apply() {}, metrics() {
		const live = sample.done ? null : sample.value.surges;
		const closed = sample.done ? sample.value.result : live?.last;
		const measured = closed?.metrics;
		return {
			'On-time reads (%)': closed?.score ?? live?.score(offer) ?? 0,
			'On-time public reads': (measured?.onTime ?? live?.counts.onTime ?? 0)
				- (measured?.onTimeWrongDataset ?? live?.counts.onTimeWrongDataset ?? 0),
			'Public reads offered': measured?.reads ?? live?.counts.reads ?? 0,
			'Stale public replies': closed?.staleReads ?? live?.counts.staleReads ?? 0,
			'Fresh author rereads': measured?.authors ?? live?.counts.fresh ?? 0,
			'Cache misses during peak': measured?.cacheMisses ?? live?.counts.cacheMisses ?? 0,
			'Peak primary queue': sample.done ? sample.value.database?.waiting ?? 0 : 0,
			'Peak lease ($/hr)': measured?.maxCost ?? hourly(board),
		};
	}, evidence() {
		const trace = sample.done && sample.value.staleRead;
		return trace && trace.cacheLookup?.outcome === 'hit' ? [{
			title: 'A stale Redis cache hit', columns: ['Request', 'Cached edition served', 'Edition expected at admission', 'Reply time'],
			rows: [['Post #' + trace.key, 'v' + trace.version, 'v' + trace.expected, trace.ms + ' ms']],
		}] : [];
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
export const models = { uploadIntake, ...stackModels, partitioning, ...operationModels, ...networkLessons, reporting, ...storageNetworkModels, activity, render, queue, cluster, scale, publishing, access, blogSchema };
