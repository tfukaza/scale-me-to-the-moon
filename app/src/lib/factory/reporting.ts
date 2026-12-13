import { ReportChannel, newChannel } from './report-channel';
import { link, place, uninstall, type Board } from './topology';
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
	for (const app of board.nodes) if (app.kind === 'app') link(board, app, worker);
	link(board, worker, sink);
	setReportingMirror(board, mirror, true);
}
export function setReportingMirror(board: Board, enabled: boolean, prewired = false) {
	const existing = board.nodes.find((n) => n.role === 'mirror');
	if (enabled && !existing) {
		const mirror = place(board, 'report', 905, 66)!;
		mirror.role = 'mirror';
		mirror.label = 'Reporting mirror';
		const worker = board.nodes.find(n => n.kind === 'counter');
		if (prewired && worker) link(board, worker, mirror);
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
	arrival(id: number, accepted: boolean, reason: string, submitted: boolean): void;
	transit(
		id: number,
		channel: ReportChannel,
		result: 'queued' | 'full' | 'offline' | 'delivered',
	): void;
	settled(id: number, channel: ReportChannel): void;
}
export interface ClickTransport {
	channels: ReportChannel[];
	route?: ReportChannel;
	maxAttempts?: number;
	observer?: ClickObserver;
	redirect?: () => boolean;
}
export class ClickReceipts {
	// Only outstanding acknowledgements occupy memory. A second delivery of a
	// settled ID cannot produce another receipt, even through a mirror.
	readonly outstanding = new Set<number>();
	duplicateReceipts = 0;
	lastReceipt: number | null = null;
	settle(id: number) {
		if (!this.outstanding.delete(id)) {
			this.duplicateReceipts++;
			return false;
		}
		this.lastReceipt = id;
		return true;
	}
}

/** A durable event leaves the worker queue once a reporting adapter accepts it. */
export class ClickLedger extends ClickReceipts {
	queue: number[] = [];
	arrived = 0;
	acknowledged = 0;
	counted = 0;
	peakBacklog = 0;
	incidentMisses = 0;
	lastCounted = 0;
	lastOnTime = 0;
	/** Plays one whole second: every arrival, then the workers' deliveries. */
	process(
		config: { mode: 'inline' | 'buffered'; buffer: number },
		volume: number | ((receive: (at: number) => void) => void),
		workers: number,
		ingress: boolean | ((id: number, at: number) => boolean),
		delivery: boolean,
		firstId: number,
		incident: boolean,
		transport?: ClickTransport,
	) {
		const second = this.begin(config, workers, ingress, delivery, firstId, incident, transport);
		if (typeof volume === 'number') {
			for (let i = 0; i < volume; i++) second.receive(i);
		} else volume(second.receive);
		second.finish();
	}
	/**
	 * A second begins with this many workers and these routes. `receive` takes each click as it arrives; `finish`
	 * ends the second, when the workers hand the queue to the reporting route and delivered clicks are counted.
	 * `attemptsLeft` continues a second already under way with what its workers have left.
	 */
	begin(
		config: { mode: 'inline' | 'buffered'; buffer: number },
		workers: number,
		ingress: boolean | ((id: number, at: number) => boolean),
		delivery: boolean,
		firstId: number,
		incident: boolean,
		transport?: ClickTransport,
		attemptsLeft?: number,
	) {
		const direct = transport
			? undefined
			: new ReportChannel(newChannel(workers * 8, 0), delivery, 'Reporting store', 'contract');
		const route = transport?.route ?? direct,
			observer = transport?.observer;
		let attempts = attemptsLeft ?? Math.min(workers * 8, transport?.maxAttempts ?? Infinity);
		this.lastCounted = this.lastOnTime = 0;
		const receive = (at: number) => {
			const id = ++this.arrived;
			const reachable = typeof ingress === 'boolean' ? ingress : ingress(id, at);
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
			const submitted = accepted;
			if (submitted) {
				this.outstanding.add(id);
				accepted = transport?.redirect?.() ?? true;
				if (accepted) this.acknowledged++;
				else reason = 'Click accepted · redirect reply lost';
			}
			if (!accepted && incident) this.incidentMisses++;
			observer?.arrival(id, accepted, reason, submitted);
		};
		const finish = () => {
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
					if (!this.settle(id)) continue;
					this.lastCounted++;
					if (id >= firstId) this.lastOnTime++;
					observer?.settled(id, channel);
				}
			}
			this.counted += this.lastCounted;
		};
		return { receive, finish, attempts: () => attempts };
	}
}
