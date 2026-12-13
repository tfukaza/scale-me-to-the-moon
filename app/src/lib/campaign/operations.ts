import { sharedCompute } from './depth-capacity-compute';
import { MonitorTransitions } from '../measure/run';
import { Factory } from '../factory/engine';
import { offers, starter } from '../factory/topology';
import { CityWorld } from '../factory/city/world';
import type { Model } from './experiment';
import { byInterval } from '../game/model-run';

const loadBalancer: Model = s => {
	const board = starter('connected');
	for (const node of board.nodes) {
		if (node.kind === 'app' || node.kind === 'primary') node.level = 2;
		if (node.kind === 'balance') node.healthChecks = s.checks === 'Probe each server';
	}
	const offer = offers.find(offer => offer.id === 'relay')!;
	const sim = new Factory(board,offer,Number(s.workloadSeed ?? 7143));
	sim.surges.schedule(5,board,offer,Number(s.workloadSeed ?? 7143));
	const monitor = new MonitorTransitions();
	return {events: () => monitor.read(sim.monitorSnapshot()), advanceTo: byInterval(1000, () => sim.tick()), metrics: () => ({
		'Seconds meeting the deadline':sim.surges.last?.metrics?.outage?.secondsMeetingTarget ?? 0,
		'Failed requests to offline servers':sim.impact.faults,
	})};
};


const gateway: Model = s => {
	let deliveredRedirects = 0, timelyRedirects = 0, timelyReads = 0;
	const world = new CityWorld(undefined, sample => {
		if (!sample.ok) return;
		if (sample.operation === 'redirect') {
			deliveredRedirects++;
			if (sample.ms <= 200) timelyRedirects++;
		}
		if (sample.operation === 'read' && sample.ms <= 200) timelyReads++;
	});
	if (s.limit && s.limit !== 'Unlimited') {
		world.s.policy.redirectLimitPerSecond = Number(s.limit);
	}
	world.s.policy.push = s.feed === 'Fan out on write';
	const monitor = new MonitorTransitions();
	return {events: () => monitor.read(world.monitorSnapshot()), advanceTo: byInterval(1000, time => {
		if (s.limit) world.act('read', {at: time + 300, manual: false});
		world.tick();
	}), apply(action) {
		if (action === 'surge') { world.s.surge = 'redirect'; world.s.surgeUntil = 10; }
		if (action === 'publish-message') world.act('message');
	}, metrics: (): Record<string, number> => s.limit ? {'Redirects within 200 ms':timelyRedirects, 'Refusals at ingress':world.s.rateLimited,
		'Article reads within 200 ms':timelyReads, 'Redirects delivered':deliveredRedirects,
		'Other request failures':world.s.failed - world.s.rateLimited,
	} : {'Follower deliveries':world.s.consumers.chat.messages}};
};

const telemetry: Model = s => {
	const world = new CityWorld();
	const line = world.s.layout.cables.find(c => c.from === 'writer' && c.to === 'log')!;
	let received = 0;
	const monitor = new MonitorTransitions();
	return {events: () => monitor.read(world.monitorSnapshot()), advanceTo: byInterval(1000, () => {
		world.tick();
		if (world.reportHealth('writer',1)) received++;
	}), apply(action) {
		if (action === 'cut' || action === 'repair' && s.path === 'Reconnect collector path') world.toggle(line.id);
	},metrics: () => ({'Health reports received':received})};
};

export const operationModels = { loadBalancer, sharedCompute, gateway, telemetry };
