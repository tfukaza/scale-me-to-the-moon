import { cohortKeys, cohortNames } from '../factory/app-growth';
import { Sandbox } from '../factory/sandbox';
import { initialPolicy, ScalingTrial } from '../factory/scaling';
import type { Model } from './experiment';
import { storageProbe } from './storage-probe';

const databaseStack: Model = s =>
	storageProbe({ gateway: true, storage: 'remote', link: s.link }, 'feature-post', 120);

const growth: Model = (s, board) => {
	const sim = new Sandbox(56);
	sim.setIncidents(false);
	if (board) sim.state.board=board;
	else if (s.ingress === 'Connect public fiber') sim.connect('clients', 'router1');
	const launch = () => {
		for (const service of ['shop', 'links', 'video'] as const) sim.launch(service);
	};
	if (s.launch === 'Launch together') launch();
	return {
		roles: ['Reader','Shopper','Creator','Author','Link visitor'], practice: (role,count) => sim.testTraffic(role,count),
		step: () => sim.tick(),
		apply(action) { if (action === 'staged-launch' && s.launch !== 'Launch together') launch(); },
		metrics() {
			const product = sim.state.product;
			return {
				'Active users': product.users,
				'Web replies served': sim.state.total.served,
				...Object.fromEntries(cohortKeys.map(key => [cohortNames[key] + ' satisfaction (%)', product.cohorts[key].score])),
			};
		},
	};
};

const drain: Model = (s, board) => {
	const policy = initialPolicy('lease');
	const capacity=board ? board.nodes.reduce((total,n)=>total+(n.kind==='app'?n.level:0),0) : 3;
	Object.assign(policy.app,{columns:1,rows:capacity,minimum:1,maximum:capacity});
	policy.committed = 2;
	const sim = new ScalingTrial('lease',policy);
	let lostReplies = 0;
	return {roles: ['Reader'], practice: (_,count) => { sim.tick(count); return [sim.onTime + '/' + count + ' readers served within 200 ms']; }, step: () => sim.tick(), apply(action) {
		if (action === 'add') sim.addCopy();
		if (action === 'remove') {
			if (s.remove === 'Drain outstanding work') sim.drainApp();
			else {
				const retiring = sim.snapshot().apps.findLast(app => app.phase === 'ready');
				if (retiring) lostReplies += sim.crashApp(retiring.id) ?? 0;
			}
		}
	}, metrics() {
		const frame = sim.snapshot();
		return {'In-flight replies lost':lostReplies, 'Instances remaining':frame.apps.length,
			'Ready instances':frame.apps.filter(a => a.phase === 'ready').length, 'Lease credits':frame.cost};
	}};
};
export const stackModels = { databaseStack, growth, drain };
