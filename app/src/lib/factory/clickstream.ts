import { createWorld } from '../game/world';
import { CustomerMonitor } from './monitor';
import { Connections } from './connections';
import { starter, type Machine } from './topology';
import {
	ClickReceipts,
	installReporting,
	reportingDestination,
	linkVisitor,
	advertiser,
	setReportingMirror,
} from './reporting';
import { planIncident, inWindow } from './incidents';

export interface Pipeline {
	mode: 'inline' | 'buffered';
	workers: number;
	buffer: number;
	mirror: boolean;
}
export const starterPipeline = (): Pipeline => ({
	mode: 'inline',
	workers: 2,
	buffer: 160,
	mirror: false,
});
export const clickMirrorCost = 12;
export const clickRedirectDeadline = 200;
const closeSecond = 60;
const countMs = 125;
const inlineReplyMs = 35;
const bufferedReplyMs = 50;
export const lease = (p: Pipeline) =>
	8 + p.workers * 6 + (p.mode === 'buffered' ? 4 + p.buffer / 40 : 0) + (p.mirror ? clickMirrorCost : 0);
export const clickBudget = 38;
export const clickReward = 480;

interface DemandWindow {
	start: number;
	end: number;
	rate: number;
}
export interface ClickProfile {
	id: string;
	name: string;
	base: number;
	surge: DemandWindow;
	outage: readonly [start: number, end: number];
	burst?: DemandWindow;
}
export const clickProfiles = [
	{ id: 'standard', name: 'Standard campaign', base: 4, surge: { start: 15, end: 45, rate: 14 }, outage: [22, 32] },
	{ id: 'early', name: 'Early disconnect', base: 4, surge: { start: 14, end: 39, rate: 15 }, outage: [9, 20] },
	{ id: 'long-peak', name: 'Long peak disconnect', base: 4, surge: { start: 12, end: 40, rate: 16 }, outage: [17, 31] },
	{ id: 'late-peak', name: 'Late peak disconnect', base: 4, surge: { start: 15, end: 45, rate: 14 }, outage: [40, 50] },
	{ id: 'close', name: 'Disconnect near close', base: 4, surge: { start: 10, end: 44, rate: 15 }, outage: [45, 56] },
	{ id: 'steady', name: 'Steady campaign', base: 6, surge: { start: 7, end: 53, rate: 9 }, outage: [24, 36] },
	{ id: 'recovery-burst', name: 'Burst after recovery', base: 4, surge: { start: 12, end: 43, rate: 14 },
		outage: [16, 26], burst: { start: 29, end: 31, rate: 18 } },
	{ id: 'outage-burst', name: 'Burst during disconnect', base: 5, surge: { start: 16, end: 42, rate: 12 },
		outage: [26, 33], burst: { start: 28, end: 30, rate: 18 } },
] as const satisfies readonly ClickProfile[];
const standardDemand = clickProfiles[0];
const inside = (second: number, window: DemandWindow) => second >= window.start && second < window.end;

interface Click {
	id: number;
	at: number;
	buffered: boolean;
	duringOutage: boolean;
}
interface Count {
	click: Click;
	store: string;
	mirror: boolean;
}
type PipelineEvent =
	| { kind: 'count'; count: Count }
	| { kind: 'redirect' | 'expire'; click: Click };

export class Clickstream extends ClickReceipts {
	private readonly monitor = new CustomerMonitor();
	private readonly board = starter('connected');
	private graph: Connections;
	private availableStore?: Machine;
	private readonly world = createWorld<Click[], PipelineEvent, number>({
		initial: () => [],
		handle: (_, event, world) => this.handle(world.timeMs, event),
		view: waiting => waiting.length,
	}, 7143);
	private get waiting() { return this.world.data; }
	private readonly active = new Set<Count>();
	private cutUntil = 0;
	private arrivedDuringOutage = 0;
	private onTimeDuringOutage = 0;
	readonly redirectTimes: number[] = [];
	readonly settlementWait: number[] = [];
	readonly incident;
	get time() { return Math.floor(this.world.timeMs / 1000); }
	arrived = 0;
	acknowledged = 0;
	onTime = 0;
	missing = 0;
	counted = 0;
	countedByClose = 0;
	backlog = 0;
	peakBacklog = 0;
	lastPrimaryCounts = 0;
	lastMirrorCounts = 0;
	readonly history: { backlog: number }[] = [];
	readonly events: { time: number; message: string }[] = [];

	constructor(
		readonly config: Pipeline,
		seed: number,
		private readonly drainSeconds = 0,
		readonly profile?: ClickProfile,
	) {
		super();
		installReporting(this.board, config.mirror);
		this.graph = new Connections(this.board);
		const incident = planIncident('sink-outage', seed, [{ id: 'sink', label: 'Reporting store' }]);
		this.incident = profile ? { ...incident, start: profile.outage[0], end: profile.outage[1] } : incident;
	}
	get dashboard() {
		return this.monitor.snapshot([
			{ id: 'redirect', label: 'Redirects within 200 ms', value: this.onTime + ' / ' + this.arrived },
			{ id: 'redirect-late', label: 'Late redirects', value: this.lateRedirects },
			{ id: 'redirect-missing', label: 'Missing redirects', value: this.missing },
			{ id: 'redirect-pending', label: 'Redirects pending', value: this.pendingRedirects },
			{ id: 'pending', label: 'Accepted clicks awaiting settlement', value: this.outstanding.size },
			{ id: 'store', label: 'Primary reporting link', value: this.offline ? 'Offline' : 'Online' },
			{ id: 'counted', label: 'Clicks settled by 01:00', value: this.countedByClose },
		], this.time);
	}
	get offline() {
		return this.time < this.cutUntil || inWindow(this.incident, this.time * 1000);
	}
	get done() {
		return this.time >= closeSecond + Math.max(1, this.drainSeconds);
	}
	get pendingRedirects() { return this.arrived - this.acknowledged - this.missing; }
	get lateRedirects() { return this.acknowledged - this.onTime; }
	get incidentMisses() { return this.arrivedDuringOutage - this.onTimeDuringOutage; }
	get late() { return this.counted - this.countedByClose; }
	cutLink() { this.cutUntil = this.time + 10; }
	setMirror(enabled: boolean) {
		this.config.mirror = enabled;
		setReportingMirror(this.board, enabled, true);
		this.graph = new Connections(this.board);
	}
	retryLastReceipt() {
		if (this.lastReceipt !== null) this.settle(this.lastReceipt);
	}
	demandAt(second: number) {
		if (second >= closeSecond) return 0;
		const profile: ClickProfile = this.profile ?? standardDemand;
		if (profile.burst && inside(second, profile.burst)) return profile.burst.rate;
		return inside(second, profile.surge) ? profile.surge.rate : profile.base;
	}
	private receive(at: number, offline: boolean) {
		const click = {
			id: ++this.arrived, at, buffered: this.config.mode === 'buffered', duringOutage: offline,
		};
		if (click.duringOutage) this.arrivedDuringOutage++;
		if (click.buffered) {
			if (this.backlog >= this.config.buffer) {
				this.missing++;
				return;
			}
			this.outstanding.add(click.id);
			this.backlog++;
			this.peakBacklog = Math.max(this.peakBacklog, this.backlog);
			this.world.schedule(at + bufferedReplyMs, { kind: 'redirect', click });
		} else {
			if (!this.availableStore) {
				this.missing++;
				return;
			}
			// The start deadline is inclusive. At the next millisecond the request expires.
			this.world.schedule(at + clickRedirectDeadline + 1, { kind: 'expire', click }, 'deadline');
		}
		this.waiting.push(click);
		this.dispatch(at);
	}
	private dispatch(at: number) {
		if (!this.waiting.length || this.active.size >= this.config.workers) return;
		const store = this.availableStore;
		if (!store) return;
		while (this.waiting.length && this.active.size < this.config.workers) {
			const click = this.waiting.shift()!;
			if (!click.buffered && at - click.at > clickRedirectDeadline) {
				this.missing++;
				continue;
			}
			if (!click.buffered) this.outstanding.add(click.id);
			const count = { click, store: store.id, mirror: store.role === 'mirror' };
			this.active.add(count);
			this.world.schedule(at + countMs, { kind: 'count', count });
		}
	}
	private interruptCounts(offline: boolean) {
		for (const count of this.active) {
			if (count.mirror ? this.graph.machine(count.store) : !offline) continue;
			this.active.delete(count);
			const click = count.click;
			if (click.buffered) {
				const next = this.waiting.findIndex(job => job.id > click.id);
				this.waiting.splice(next < 0 ? this.waiting.length : next, 0, click);
			} else {
				this.outstanding.delete(click.id);
				this.missing++;
			}
		}
	}
	private readonly handle = (at: number, event: PipelineEvent) => {
		switch (event.kind) {
			case 'count': {
				const { count } = event;
				if (!this.active.delete(count)) return;
				const { click } = count;
				if (this.settle(click.id)) {
					this.counted++;
					if (at <= closeSecond * 1000) this.countedByClose++;
					if (count.mirror) this.lastMirrorCounts++;
					else this.lastPrimaryCounts++;
					this.settlementWait.push(at - click.at);
					if (click.buffered) this.backlog--;
					else this.world.schedule(at + inlineReplyMs, { kind: 'redirect', click });
				}
				this.dispatch(at);
				return;
			}
			case 'redirect': {
				const elapsed = at - event.click.at;
				this.redirectTimes.push(elapsed);
				this.acknowledged++;
				if (elapsed <= clickRedirectDeadline) {
					this.onTime++;
					if (event.click.duringOutage) this.onTimeDuringOutage++;
				}
				return;
			}
			case 'expire': {
				const index = this.waiting.indexOf(event.click);
				if (index < 0) return;
				this.waiting.splice(index, 1);
				this.missing++;
			}
		}
	};
	tick(volumeOverride?: number) {
		if (this.done) return;
		const start = this.time * 1000, volume = volumeOverride ?? this.demandAt(this.time);
		const offline = this.offline;
		this.availableStore = reportingDestination(this.board, this.graph, offline ? this.incident : null);
		const beforeMisses = this.missing + this.lateRedirects;
		this.lastPrimaryCounts = this.lastMirrorCounts = 0;
		this.interruptCounts(offline);
		this.world.advanceTo(start);
		this.dispatch(start);
		for (let i = 0; i < volume; i++) {
			const at = start + Math.floor(1000 * i / volume);
			this.world.advanceTo(at);
			this.receive(at, offline);
		}

		this.world.advanceBefore(start + 1000);
		this.history.push({ backlog: this.backlog });
		const missed = this.missing + this.lateRedirects - beforeMisses;
		if (missed) this.monitor.observe(this.time, { key: 'redirect', message: missed + ' link requests missed their 200 ms deadline.', target: 'Monitor' });
		else if (volume) this.monitor.resolve(this.time, 'redirect', 'No redirect misses recorded this second.');
		if (this.offline) this.monitor.observe(this.time, { key: 'store', message: 'The primary reporting link is offline.', target: 'Monitor' });
		else this.monitor.resolve(this.time, 'store', 'The primary reporting link is back online.');
		if (this.outstanding.size) this.monitor.observe(this.time, { key: 'pending',
			message: this.outstanding.size + ' accepted clicks await settlement.', target: 'Monitor' });
		else this.monitor.resolve(this.time, 'pending', 'All accepted clicks have been counted.');
		if (this.time === this.incident.start)
			this.events.unshift({ time: this.time, message: 'Primary reporting store disconnected.' });
		if (this.time === this.incident.end)
			this.events.unshift({ time: this.time, message: 'Store recovered. Writes resumed.' });
	}
	result() {
		const fast = this.arrived ? (100 * this.onTime) / this.arrived : 0;
		const report = this.arrived ? (100 * this.countedByClose) / this.arrived : 0;
		const cost = lease(this.config);
		return {
			fast,
			report,
			cost,
			passed:
				this.done &&
				fast >= linkVisitor.minimumPercent &&
				report >= advertiser.minimumPercent &&
				cost <= clickBudget,
		};
	}
}
