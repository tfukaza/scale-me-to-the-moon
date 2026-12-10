import { CustomerMonitor, type MonitorMetric } from '../monitor';
import { cityAccessJobs, cityActors, cityListings, type CityAccessResult } from './access';
import type { CityState } from './state';
import type { CityTraffic } from './traffic';
import { verbs } from './operations';

export const rackReportTimeout = 12;

export interface RackHealth {
	target: string;
	lastReport: number | null;
}

export class CityMonitor {
	private readonly monitor: CustomerMonitor;
	private missingRacks = 0;

	constructor(private readonly state: CityState) {
		this.monitor = new CustomerMonitor(state.monitor);
	}

	observeServing(traffic: CityTraffic) {
		const { time, publicIssues } = this.state;
		this.monitor.advance(time);
		let recoveredRequest: number | undefined;
		for (const [op, id] of traffic.publicSuccesses) {
			if (traffic.publicFailures.has(op)) continue;
			if (publicIssues[op]) recoveredRequest = id;
			delete publicIssues[op];
		}
		let count = 0;
		let target = '';
		let detail = '';
		for (const [op, failure] of traffic.publicFailures) {
			count += failure.count;
			target = failure.target;
			detail = verbs[op] + ' · ' + failure.detail;
			publicIssues[op] = true;
		}
		if (count) {
			this.state.publicHealth = traffic.publicSuccesses.size ? 'Degraded' : 'No public replies';
			this.monitor.observe(time, {
				key: 'public-traffic',
				message: count === 1 ? '1 public request failed this second' : count + ' public requests failed this second',
				target: target || 'trace',
				detail,
			});
		} else if (traffic.publicSuccesses.size) {
			const ongoing = Object.keys(publicIssues).length > 0;
			this.state.publicHealth = ongoing ? 'Degraded' : 'Serving';
			if (!ongoing) this.monitor.resolve(time, 'public-traffic', 'Public replies are being delivered again',
				recoveredRequest === undefined ? 'trace' : 'trace/' + recoveredRequest);
		}
		this.state.monitor = this.monitor.save();
	}

	observeAccess(result: CityAccessResult) {
		const time = this.state.time;
		const job = cityAccessJobs[result.job].label;
		const actor = cityActors[result.actor].label;
		const resource = result.listing ? cityListings[result.listing].label : job;
		const target = 'access/' + result.id;
		const scope = [result.job, result.listing ?? '', result.actor, result.node ?? ''].join('/');
		const violation = 'access-violation/' + scope;
		const refusal = 'access-refusal/' + scope;
		if (result.job === 'report' && result.actor === 'reporter') {
			if (result.outcome === 'unavailable') {
				this.state.reportDegraded = true;
				this.monitor.observe(time, {
					key: 'report-worker-path',
					message: 'A reporting worker could not receive its private report',
					target,
					detail: 'The worker request failed on the connected private reporting path.',
				});
			} else if (result.outcome === 'allowed') {
				this.state.reportDegraded = false;
				this.monitor.resolve(time, 'report-worker-path', 'The reporting worker received its private report', target);
			} else if (result.outcome === 'wrong-refusal') {
				this.state.reportDegraded = true;
			}
		}
		if (result.outcome === 'violation') {
			const isWrite = result.impact === 'price-change';
			const count = isWrite ? this.state.access.priceChanges : this.state.access.exposures;
			this.monitor.observe(time, {
				key: violation,
				message: isWrite ? 'Unauthorized price committed' : 'Protected data read without permission',
				target,
				detail: actor + ' · ' + resource + ' · ' + count + ' recorded impact' + (count === 1 ? '' : 's'),
				critical: true,
			});
		} else if (result.outcome === 'correct-refusal') {
			this.monitor.resolve(time, violation, 'A restricted request was refused', target);
			this.monitor.resolve(time, refusal, 'The expected refusal reached the requester', target);
		} else if (result.outcome === 'wrong-refusal') {
			this.monitor.observe(time, {
				key: refusal,
				message: 'An access request received the wrong refusal',
				target,
				detail: actor + ' · ' + resource,
			});
		} else if (result.outcome === 'allowed') {
			this.monitor.resolve(time, refusal, 'An authorized request succeeded', target);
		}
		this.state.monitor = this.monitor.save();
	}

	observeRacks(racks: readonly RackHealth[]) {
		const time = this.state.time;
		let first: RackHealth | undefined;
		this.missingRacks = 0;
		for (const rack of racks) {
			if (time - (rack.lastReport ?? 0) <= rackReportTimeout) continue;
			first ??= rack;
			this.missingRacks++;
		}
		if (first) {
			const label = this.missingRacks === 1 ? '1 scenario bay has' : this.missingRacks + ' scenario bays have';
			this.monitor.observe(time, {
				key: 'rack-telemetry',
				message: label + ' no recent report',
				target: first.target,
				detail: 'Check the telemetry relay. Report loss leaves the bay’s health unknown.',
			});
		} else if (racks.length) {
			this.monitor.resolve(time, 'rack-telemetry', 'Scenario bay reports are arriving again');
		}
		this.state.monitor = this.monitor.save();
	}

	snapshot(core: MonitorMetric[]) {
		const access = this.state.access;
		const health = this.state.publicHealth === 'Serving' && this.state.reportDegraded
			? 'Degraded · reporting' : this.state.publicHealth;
		return this.monitor.snapshot([
			{ id: 'access-promise', label: 'Access promises met', value: access.totals.allowed + access.totals['correct-refusal'] },
			{ id: 'access-affected', label: 'Affected access requests',
				value: access.totals.violation + access.totals['wrong-refusal'] + access.totals.unavailable },
			{ id: 'live-health', label: 'Live service health', value: health },
			...core.map(metric => metric.id === 'served' ? { ...metric, label: 'Replies delivered' }
				: metric.id === 'failed' ? { ...metric, label: 'Requests without a successful reply' }
					: metric),
			{ id: 'access-refusals', label: 'Correct access refusals', value: access.totals['correct-refusal'] },
			{ id: 'access-denials', label: 'Incorrect access refusals', value: access.totals['wrong-refusal'] },
			{ id: 'access-unavailable', label: 'Access requests unavailable', value: access.totals.unavailable },
			{ id: 'access-exposed', label: 'Protected data exposures', value: access.exposures },
			{ id: 'access-price', label: 'Unauthorized price changes', value: access.priceChanges },
			{ id: 'rack-reports', label: 'Bays without recent report', value: this.missingRacks },
		], this.state.time);
	}
}
