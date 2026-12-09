import { ReportChannel, newChannel } from './report-channel';
import { place, uninstall, type Board } from './topology';
import type { Connections } from './connections';
import type { WorldIncident } from './world-events';

export const linkVisitor = {
	name: 'Link visitors',
	promise: 'Redirect in the arrival second',
	minimumPercent: 99,
} as const;
export const advertiser = {
	name: 'Advertisers',
	promise: 'Count each click by the end of its wave',
	minimumPercent: 99,
} as const;
export function installReporting(board: Board, mirror: boolean) {
	const worker = place(board, 'counter', 718, 282)!;
	worker.label = 'Click workers';
	const sink = place(board, 'report', 905, 287)!;
	sink.label = 'Reporting store';
	setReportingMirror(board, mirror);
}
export function setReportingMirror(board: Board, enabled: boolean) {
	const existing = board.nodes.find((n) => n.role === 'mirror');
	if (enabled && !existing) {
		const mirror = place(board, 'report', 905, 66)!;
		mirror.role = 'mirror';
		mirror.label = 'Reporting mirror';
	} else if (!enabled && existing) uninstall(board, existing.id);
}
export function reportingDestination(
	board: Board,
	routes: Connections,
	event: WorldIncident | null,
) {
	const worker = board.nodes.find((n) => n.kind === 'counter');
	return (
		worker &&
		routes
			.from(worker.id)
			.find((n) => n.kind === 'report' && (n.role === 'mirror' || event?.kind !== 'sink-outage'))
	);
}
export interface ClickObserver {
	arrival(id: number, accepted: boolean, reason: string): void;
	transit(
		id: number,
		channel: ReportChannel,
		result: 'queued' | 'full' | 'offline' | 'delivered',
	): void;
	settled(id: number, channel: ReportChannel): void;
}
/** A durable event leaves the worker queue once a reporting adapter accepts it. */
export class ClickLedger {
	queue: number[] = [];
	arrived = 0;
	acknowledged = 0;
	counted = 0;
	peakBacklog = 0;
	incidentMisses = 0;
	lastCounted = 0;
	lastOnTime = 0;
	process(
		config: { mode: 'inline' | 'buffered'; buffer: number },
		volume: number,
		workers: number,
		ingress: boolean | ((id: number) => boolean),
		delivery: boolean,
		firstId: number,
		incident: boolean,
		transport?: {
			channels: ReportChannel[];
			route?: ReportChannel;
			maxAttempts?: number;
			observer?: ClickObserver;
		},
	) {
		const direct = transport
			? undefined
			: new ReportChannel(newChannel(workers * 8, 0), delivery, 'Reporting store', 'contract');
		const route = transport?.route ?? direct,
			observer = transport?.observer;
		let attempts = Math.min(workers * 8, transport?.maxAttempts ?? Infinity);
		this.lastCounted = this.lastOnTime = 0;
		for (let i = 0; i < volume; i++) {
			const id = ++this.arrived;
			const reachable = typeof ingress === 'boolean' ? ingress : ingress(id);
			let accepted = false,
				reason = 'No public route';
			if (reachable && config.mode === 'buffered') {
				accepted = this.queue.length < config.buffer;
				if (accepted) this.queue.push(id);
				reason = accepted ? 'Redirected · durable queue' : 'Rejected · durable queue full';
			} else if (reachable) {
				reason = 'Rejected · no reporting route or free worker';
				if (route?.online && attempts > 0) {
					attempts--;
					accepted = route.send(id, false) === 'delivered';
					reason = accepted
						? 'Redirected · synchronous count'
						: 'Rejected · link bandwidth exhausted';
				}
			}
			if (accepted) this.acknowledged++;
			else if (incident) this.incidentMisses++;
			observer?.arrival(id, accepted, reason);
		}
		this.peakBacklog = Math.max(this.peakBacklog, this.queue.length);
		if (route?.online) {
			const offered = this.queue.splice(0, attempts),
				retry: number[] = [];
			for (const id of offered) {
				const outcome = route.send(id, true);
				observer?.transit(id, route, outcome);
				if (outcome === 'full' || outcome === 'offline') retry.push(id);
			}
			this.queue.unshift(...retry);
		}
		for (const channel of transport?.channels ?? (direct ? [direct] : [])) {
			for (const id of channel.delivered) {
				this.lastCounted++;
				if (id >= firstId) this.lastOnTime++;
				observer?.settled(id, channel);
			}
		}
		this.counted += this.lastCounted;
	}
}
