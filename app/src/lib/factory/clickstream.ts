import { Engine } from '../game/engine/engine';
import { Wakes } from '../game/engine/wakes';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { WorkerSlots } from '../game/resources/workers';
import { fifo } from '../game/work-queue';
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
import { messageHopMs, type Packet } from '../game/traffic';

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

/** One visitor's click: a redirect owed to the visitor and a count owed to the advertiser. */
interface Click extends Delivery {
	readonly at: number;
	readonly buffered: boolean;
	readonly duringOutage: boolean;
	/** The store its count is being written to, while a worker has it. */
	store?: string;
	mirror?: boolean;
}
type PipelineEvent =
	/** A visitor arrives. Arrivals and the opening handout come after everything else due at their moment. */
	| { kind: 'arrive' | 'open' }
	/** Counts come due: their workers are free for the next clicks. */
	| { kind: 'round' }
	| { kind: 'redirect' | 'expire'; click: Click };
/** What a second's opening hands to its close. */
interface Second {
	readonly volume: number;
	readonly missesBefore: number;
}

/** The machines of the pipeline, as its packet record names them. */
const clients = 'clients', redirect = 'redirect', workersAt = 'workers';
const storeOf = (click: Click) => click.mirror ? 'mirror' : 'sink';
/**
 * What moves for a click. An inline visitor travels the whole way and waits for the count. A buffered visitor
 * is answered at once, and the count goes on to the store as a job of its own.
 */
const packetOf = (click: Click): Packet => click.buffered
	? { id: -click.id, kind: 'job', key: click.id } : { id: click.id, kind: 'read', key: click.id };

export class Clickstream extends ClickReceipts {
	private readonly monitor = new CustomerMonitor();
	private readonly board = starter('connected');
	private graph: Connections;
	private availableStore?: Machine;
	/**
	 * One clock for the pipeline. A second opens by reading the reporting link and planning its arrivals, and
	 * closes by sampling the backlog; redirects, counts and deadlines fall at their exact milliseconds between.
	 */
	private readonly engine: Engine<PipelineEvent, Second>;
	private readonly wakes: Wakes;
	/** Clicks that wait for a worker or are with one. What may wait is the pipeline's own rule, so the queue has no limit. */
	private readonly queue = new BrokerQueue<Click>({ capacity: Infinity, policy: fifo, ack: 'commit', deliveries: Infinity });
	private readonly workers = new WorkerSlots<Click, BrokerQueue<Click>>();
	/** Whether the reporting link was down when the current second opened. */
	private opening = false;
	/** A volume for the next second in place of the profile's, for practice traffic. */
	private override?: number;
	private cutUntil = 0;
	private arrivedDuringOutage = 0;
	private onTimeDuringOutage = 0;
	readonly redirectTimes: number[] = [];
	readonly settlementWait: number[] = [];
	readonly incident;
	get time() { return Math.floor(this.engine.now / 1000); }
	/**
	 * Every click as it moves: `clients` → `redirect` → `workers` → `sink` or `mirror`, and the redirect back.
	 * The model has no cable time, so each crossing takes a few ms out of the time the model does spend.
	 */
	get traffic() { return this.engine.traffic; }
	/** The simulated ms the pipeline has played up to. */
	get reached() { return this.engine.now; }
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
		this.engine = new Engine<PipelineEvent, Second>({
			open: index => this.open(index),
			close: (_index, second) => this.close(second),
			handle: (at, event) => this.handle(at, event),
		}, 7143, { durationMs: (closeSecond + Math.max(1, drainSeconds)) * 1000 });
		this.wakes = new Wakes(at => this.engine.schedule(at, { kind: 'round' }));
		this.workers.add('workers', [this.queue], config.workers);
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
	get bufferFull() { return this.config.mode === 'buffered' && this.backlog >= this.config.buffer; }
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
		const id = ++this.arrived;
		const click: Click = { id, kind: 'click', key: id, eligible: at, attempts: 0, state: 'waiting',
			at, buffered: this.config.mode === 'buffered', duringOutage: offline };
		if (click.duringOutage) this.arrivedDuringOutage++;
		const traffic = this.traffic, visitor: Packet = { id, kind: 'read', key: id }, reached = at + messageHopMs;
		traffic.leg(visitor, clients, redirect, at, reached);
		if (click.buffered ? this.bufferFull : !this.availableStore) {
			// A full buffer, or no store in reach of an inline count: the visitor gets nothing.
			traffic.stay(visitor, redirect, reached, reached, reached, { rejected: true });
			traffic.end(id, reached, true);
			this.missing++;
			return;
		}
		if (click.buffered) {
			this.outstanding.add(click.id);
			this.backlog++;
			this.peakBacklog = Math.max(this.peakBacklog, this.backlog);
			this.engine.schedule(at + bufferedReplyMs, { kind: 'redirect', click });
			// The visitor is redirected while the click waits in the buffer for a worker.
			const replied = at + bufferedReplyMs;
			traffic.stay(visitor, redirect, reached, reached, replied - messageHopMs);
			traffic.leg(visitor, clients, redirect, replied - messageHopMs, replied, true);
			traffic.end(id, replied, false);
			const count = packetOf(click);
			traffic.leg(count, redirect, workersAt, reached, reached + messageHopMs);
			traffic.enqueue(count, workersAt, reached + messageHopMs);
		} else {
			// The start deadline is inclusive. At the next millisecond the request expires.
			this.engine.schedule(at + clickRedirectDeadline + 1, { kind: 'expire', click }, 'deadline');
			traffic.enqueue(visitor, redirect, reached);
		}
		this.queue.admit(click);
		this.dispatch(at);
	}
	/** Each free worker takes the next click in line and starts writing its count to the store in reach. */
	private dispatch(at: number) {
		const store = this.availableStore;
		if (!store) return;
		this.workers.dispatch(at,
			// A visitor past the deadline has left: the worker takes the next click, and the deadline clears this one.
			(_slot, click) => click.buffered || at - click.at <= clickRedirectDeadline,
			click => {
				if (!click.buffered) this.outstanding.add(click.id);
				click.store = store.id;
				click.mirror = store.role === 'mirror';
				this.wakes.at(at + countMs);
				this.taken(click, at);
				return countMs;
			});
	}
	/** A worker took the click at `at`: it leaves where it waited and its count is at the store until `at + countMs`. */
	private taken(click: Click, at: number) {
		const traffic = this.traffic, packet = packetOf(click), store = storeOf(click);
		// It cannot leave before its own crossings have brought it to where it waits.
		let t = Math.max(at, click.at + messageHopMs * (click.buffered ? 2 : 1));
		traffic.dequeue(packet.id, t);
		if (!click.buffered) {
			traffic.leg(packet, redirect, workersAt, t, t + messageHopMs);
			traffic.stay(packet, workersAt, t + messageHopMs, t + messageHopMs, t + 2 * messageHopMs);
			t += 2 * messageHopMs;
		}
		traffic.leg(packet, workersAt, store, t, t + messageHopMs);
		traffic.stay(packet, store, t + messageHopMs, t + messageHopMs, at + countMs);
	}
	/** Counts on their way to a store that is no longer in reach stop: a buffered click waits again, an inline visitor gets nothing. */
	private interruptCounts(at: number, offline: boolean) {
		this.workers.interrupt(at, click => {
			if (click.mirror ? this.graph.machine(click.store!) : !offline) return false;
			// The write is lost where it stands. A buffered click is back in line at the workers.
			const packet = packetOf(click);
			this.traffic.end(packet.id, at, true);
			if (click.buffered) this.traffic.enqueue(packet, workersAt, at);
			if (click.buffered) this.queue.fail(click, at);
			else {
				this.queue.drop(click);
				this.outstanding.delete(click.id);
				this.missing++;
			}
			return true;
		});
	}
	/** The counts due at `at` land in the store, in the order their workers took them. */
	private finishCounts(at: number) {
		this.workers.finish(at, click => {
			this.queue.settle(click);
			const traffic = this.traffic, packet = packetOf(click), store = storeOf(click);
			if (!this.settle(click.id)) {
				traffic.end(packet.id, at, !click.buffered);
				return;
			}
			// The store acknowledges the count. An inline visitor's redirect goes back the way the click came.
			traffic.leg(packet, workersAt, store, at, at + messageHopMs, true);
			if (!click.buffered) {
				const replied = at + inlineReplyMs;
				traffic.leg(packet, redirect, workersAt, at + messageHopMs, at + 2 * messageHopMs, true);
				traffic.stay(packet, redirect, at + 2 * messageHopMs, at + 2 * messageHopMs, replied - messageHopMs);
				traffic.leg(packet, clients, redirect, replied - messageHopMs, replied, true);
			}
			traffic.end(packet.id, click.buffered ? at + messageHopMs : at + inlineReplyMs, false);
			this.counted++;
			if (at <= closeSecond * 1000) this.countedByClose++;
			if (click.mirror) this.lastMirrorCounts++;
			else this.lastPrimaryCounts++;
			this.settlementWait.push(at - click.at);
			if (click.buffered) this.backlog--;
			else this.engine.schedule(at + inlineReplyMs, { kind: 'redirect', click });
		});
	}
	private handle(at: number, event: PipelineEvent) {
		switch (event.kind) {
			case 'round':
				this.wakes.begin(at);
				this.finishCounts(at);
				this.dispatch(at);
				return;
			case 'open':
				this.dispatch(at);
				return;
			case 'arrive':
				this.receive(at, this.opening);
				return;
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
				if (event.click.state !== 'waiting') return;
				this.queue.drop(event.click);
				this.traffic.end(event.click.id, at, true);
				this.missing++;
			}
		}
	}
	/** A second opens: the reporting link is read once, counts out of reach stop, and the second's visitors are planned. */
	private open(index: number): Second {
		const start = index * 1000, volume = this.override ?? this.demandAt(index);
		this.override = undefined;
		const offline = this.opening = this.offline;
		this.availableStore = reportingDestination(this.board, this.graph, offline ? this.incident : null);
		const missesBefore = this.missing + this.lateRedirects;
		this.lastPrimaryCounts = this.lastMirrorCounts = 0;
		this.interruptCounts(start, offline);
		this.engine.schedule(start, { kind: 'open' }, 'sample');
		for (let i = 0; i < volume; i++) this.engine.schedule(start + Math.floor(1000 * i / volume), { kind: 'arrive' }, 'sample');
		return { volume, missesBefore };
	}
	/** A second closes: the backlog is sampled and the monitor hears what the second cost. */
	private close({ volume, missesBefore }: Second) {
		this.history.push({ backlog: this.backlog });
		const missed = this.missing + this.lateRedirects - missesBefore;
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
	/** Plays the next second, with `volumeOverride` visitors in place of the profile's when given. */
	tick(volumeOverride?: number) {
		if (this.done) return;
		this.override = volumeOverride;
		this.engine.advanceTo(this.engine.now + 1000);
	}
	/** Plays every whole second that ends by `until` ms. */
	advanceTo(until: number) {
		while (!this.done && this.engine.now + 1000 <= until) this.tick();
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
