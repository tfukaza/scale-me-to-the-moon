import { reserveService } from './machine-service';
import { WebRequests, type WebEvent, type Hop, type CacheItems, type WriteReceipt } from './web-requests';
import { RequestLinks } from './request-links';
import { createWorld } from '../game/world';
import { audienceRow, newService, RecentAudience, restoreService, sampleService, serviceHealth, type ServiceRecord } from './service';
import { Records, newStorage } from './records';
import { eligibleSurgeTargets, faultOnsets, surgeLength, Surges, type ForecastFault } from './surges';
import { CustomerMonitor } from './monitor';
import { AvailabilityMonitor, MonitorTransitions, type RunEvent } from '../measure/run';
import { inWindow } from './incidents';
import { Connections } from './connections';
import type { PublicIngress } from './public-ingress';
import { serviceCapacity, hourly, type Board, type Machine, type Offer } from './topology';
import { rate, type Trace, type Entry } from './workload';
import { cacheIsLive } from './cache-policy';
const maxQueueWaitMs = 2000;

type Scheduled = WebEvent
	| { kind: 'start'; op: Trace['kind']; key: number; manual?: boolean; expected?: number; dataset?: string; headline?: string; probeAt?: number; token?: string; audienceAt?: number }
	| { kind: 'ingress'; trace: Trace; id: string }
	| { kind: 'failed'; trace: Trace };

interface Runtime {
	free: number;
	processed: number;
	arrivals: number;
	incoming: number;
	rejections?: { second: number; count: number };
	cache: CacheItems;
	forwarded: number;
}
export interface FactoryWorkload {
	readsPerSecond: () => number;
	hot: number;
	authorEvery?: number;
}

export class Factory {
	readonly surges = new Surges();
	measureEvents: readonly RunEvent[] = [];
	get incident() {
		return this.surges.incident;
	}
	impact = { reads: 0, onTime: 0, faults: 0 };
	incidentExample: Trace | null = null;
	private readonly world;
	private createEngine(seed: number) { return createWorld<Map<string, Runtime>, Scheduled, number>({
		initial: () => new Map(),
		handle: (_, event, world) => this.dispatch(world.timeMs, event),
		view: states => states.size,
	}, seed); }
	get time() { return Math.floor(this.world.timeMs / 1000); }
	get arrivals() { return this.world.nextId - 1; }
	reads = 0;
	onTime = 0;
	completed = 0;
	stale = 0;
	authorReads = 0;
	failed = 0;
	lastCustomer: Trace | null = null;
	pendingCustomer = false;
	private pendingJourneys = 0;
	readonly practiceReplies: Trace[] = [];
	private records = new Records(newStorage());
	private receipts = new Map<string, WriteReceipt>();
	lastRate = 0;
	lastThroughput = 0;
	private deliveredReads = 0;
	private monitor = new CustomerMonitor();
	workloadReplyObserved?: (trace: Trace) => void;
	private publicSample = { completed: 0, met: 0, missed: 0, stale: 0, slow: null as Trace | null };
	private latestPromise = { met: 0, completed: 0 };
	private latestStale = 0;
	private audience = { readers: 0, happyReaders: 0, authors: 0, happyAuthors: 0 };
	private readonly recentAudience = new RecentAudience();
	get audienceCounts() {
		return { ...this.audience };
	}
	get audienceRows() {
		const a = this.audience;
		return [audienceRow(this.offer.id === 'catalog' ? 'Shoppers' : 'Readers', a.readers, a.happyReaders),
			audienceRow('Authors', a.authors, a.happyAuthors)];
	}
	get customerProfiles() {
		const catalog = this.offer.id === 'catalog';
		return [
			this.recentAudience.snapshot('public', catalog ? 'Shoppers' : 'Readers',
				catalog ? 'Product page within 200 ms' : 'Page within 200 ms', this.time),
			this.recentAudience.snapshot('author', catalog ? 'Merchants' : 'Authors', 'Latest edit within 200 ms', this.time),
		];
	}
	get lastPublicDeadlineRate() {
		const { met, completed } = this.latestPromise;
		return completed ? 100 * met / completed : null;
	}
	monitorSnapshot() {
		const phase = this.service.phase;
		const { met, completed } = this.latestPromise;
		return this.monitor.snapshot([
			{ id: 'promise', label: (this.offer.requireFreshReads ? 'Fresh public reads within 200 ms' : 'Public reads within 200 ms') + ' · last second',
				value: completed ? met + ' / ' + completed : '—' },
			{ id: 'affected', label: 'Affected public reads · last second', value: completed - met },
			{ id: 'health', label: 'Service health', value: serviceHealth(this.service, this.lastThroughput) },
			{ id: 'requests', label: 'Incoming', value: phase === 'preparing' ? '—' : this.lastRate + ' req/s' },
			{ id: 'throughput', label: 'Public replies', value: this.lastThroughput + '/s' },
			{ id: 'latency', label: 'Successful read response p95', value: this.p95 === null ? '—' : this.p95 + ' ms' },
			{ id: 'stale', label: 'Stale replies', value: this.latestStale },
			{ id: 'lease', label: 'Lease', value: '$' + hourly(this.board) + '/hr' },
		], this.time);
	}
	p95: number | null = null;
	served = 100;
	events: Entry[] = [];
	traces: Trace[] = [];
	worst: Trace | null = null;
	lastAuthor: Trace | null = null;
	lastCacheHit: Trace | null = null;
	lastStaleRead: Trace | null = null;
	lastExpiredRead: Trace | null = null;
	lastDeadlineRead: Trace | null = null;
	lastSurgeStaleRead: Trace | null = null;
	history: { rate: number; latency: number | null; success: number; cost: number }[] = [];
	flow = new Map<string, number>();
	replyFlow = new Map<string, number>();
	private pendingReplies = new Map<string, number>();
	private pendingFlow = new Map<string, number>();
	private get states() { return this.world.data; }
	private cacheCounters = new Map<string, { hits: number; misses: number; expired: number; evicted: number }>();

	private readonly samples: number[] = [];
	private recentFailed = 0;
	private recentDone = 0;
	constructor(
		public board: Board,
		public offer: Offer,
		private readonly forecastSeed = 7143,
		public service: ServiceRecord = newService('online'),
		private readonly workload?: FactoryWorkload,
		private readonly ingress?: PublicIngress,
	) {
		this.world = this.createEngine(forecastSeed);
		this.note('SYSTEM', service.phase === 'preparing' ? 'Factory ready for construction.' : 'Factory online.');
	}
	checkpoint() {
		return structuredClone({
			time: this.time,
			service: { ...this.service },
			audience: { ...this.audience },
			recentAudience: this.recentAudience.save(),
			rng: this.world.randomState,
			arrivals: this.arrivals,
			ingress: this.ingress?.checkpoint(),
			storage: this.records.state,
			receipts: [...this.receipts],
			states: [...this.states].map(([id, s]) => ({id, ...s, cache: [...s.cache]})),
			scheduled: this.world.pendingEvents(),
			cacheCounters: [...this.cacheCounters],
			telemetry: { events: this.events, traces: this.traces, flow: [...this.flow], replyFlow: [...this.replyFlow],
				worst: this.worst, lastAuthor: this.lastAuthor, lastCacheHit: this.lastCacheHit,
				lastSurgeStaleRead: this.lastSurgeStaleRead, incidentExample: this.incidentExample },
			pendingCustomer: this.pendingCustomer,
			pendingJourneys: this.pendingJourneys,
			practiceReplies: this.practiceReplies,
			lastCustomer: this.lastCustomer,
			totals: { reads: this.reads, completed: this.completed, onTime: this.onTime, stale: this.stale,
				authorReads: this.authorReads, failed: this.failed, impact: this.impact },
			history: this.history.slice(),
			successfulResponseHistory: true,
			monitor: this.monitor.save(),
			promiseSample: this.latestPromise,
			staleSample: this.latestStale,
			throughputSample: this.lastThroughput,
			lastStaleRead: this.lastStaleRead,
			lastExpiredRead: this.lastExpiredRead,
			lastDeadlineRead: this.lastDeadlineRead,
			surges: this.surges.checkpoint(),
		});
	}
	restore(data: ReturnType<Factory['checkpoint']> & { versions?: [number,number][]; headlines?: [number,string][] }) {
		if (
			!Number.isSafeInteger(data?.time) ||
			data.time < 0 ||
			!Number.isSafeInteger(data.arrivals) ||
			!Number.isSafeInteger(data.rng) ||
			!data.surges?.counts ||
			(data.surges.start !== null && !Number.isSafeInteger(data.surges.start)) ||
			(data.surges.last && !Array.isArray(data.surges.last.missed))
		)
			return;
		try {
			data = structuredClone(data);
			this.world.restore({
				timeMs: data.time * 1000, nextId: data.arrivals + 1, randomState: data.rng,
				events: data.scheduled ?? [],
				data: new Map((data.states ?? []).map(s => [s.id, { ...s, cache: new Map(s.cache) }])),
			});
		} catch {
			return;
		}
		this.service = restoreService(data.service, data.time > 0);
		if (data.audience && Object.values(data.audience).every(n => Number.isSafeInteger(n) && n >= 0))
			this.audience = { ...data.audience };
		this.recentAudience.restore(data.recentAudience);
		if (data.ingress) this.ingress?.restore(data.ingress);
		this.records = new Records(data.storage ?? newStorage());
		if (!data.storage && Array.isArray(data.versions)) {
			const root = this.board.nodes.find(n => n.kind === 'primary');
			const titles = new Map(data.headlines);
			if (root) for (const [key, version] of data.versions)
				this.records.seed(root.id, key, { version, headline: key === 0 ? titles.get(version) : undefined });
		}
		this.receipts = new Map(data.receipts);
		this.cacheCounters = new Map(data.cacheCounters);
		if (data.telemetry) {
			const history = data.telemetry;
			this.events = history.events.slice(0, 80);
			this.traces = history.traces.slice(0, 40);
			this.flow = new Map(history.flow);
			this.replyFlow = new Map(history.replyFlow);
			this.worst = history.worst;
			this.lastAuthor = history.lastAuthor;
			this.lastCacheHit = history.lastCacheHit;
			this.lastSurgeStaleRead = history.lastSurgeStaleRead;
			this.incidentExample = history.incidentExample;
		}
		this.pendingCustomer = !!data.pendingCustomer;
		this.pendingJourneys = data.pendingJourneys ?? Number(this.pendingCustomer);
		this.practiceReplies.length = 0;
		if (data.practiceReplies) this.practiceReplies.push(...data.practiceReplies.slice(-5));
		this.lastCustomer = data.lastCustomer ?? null;
		if (data.totals) {
			for (const key of ['reads','completed','onTime','stale','authorReads','failed'] as const)
				if (Number.isSafeInteger(data.totals[key])) this[key] = data.totals[key];
			if (data.totals.impact) this.impact = { ...data.totals.impact };
		}
		this.surges.restore(data.surges);
		this.history = Array.isArray(data.history) ? data.history.slice(-60) : [];
		if (!data.successfulResponseHistory)
			this.history = this.history.map(sample => ({ ...sample, latency: null }));
		this.monitor = new CustomerMonitor(data.monitor);
		this.latestPromise = data.promiseSample ?? { met: 0, completed: 0 };
		this.latestStale = data.staleSample ?? 0;
		this.lastThroughput = data.throughputSample ?? 0;
		this.lastStaleRead = data.lastStaleRead ?? null;
		this.lastExpiredRead = data.lastExpiredRead ?? null;
		this.lastDeadlineRead = data.lastDeadlineRead ?? null;
		const latest = this.history.at(-1);
		if (latest) {
			this.lastRate = latest.rate;
			this.p95 = latest.latency;
			this.served = latest.success;
		}
	}
	note(tag: string, text: string, trace?: Trace) {
		if (tag === 'BUILD' && this.offer.id === 'relay') this.surges.recordRelayChange(this.time, text);
		this.events.unshift({ time: this.time, tag, text, trace });
		this.events.length = Math.min(this.events.length, 80);
	}

	private state(id: string) {
		let s = this.states.get(id);
		if (!s) {
			s = { free: 0, processed: 0, forwarded: 0, arrivals: 0, incoming: 0, cache: new Map() };
			this.states.set(id, s);
		}
		return s;
	}
	queue(n: Machine) {
		return Math.max(
			0,
			Math.ceil(
				(((this.states.get(n.id)?.free ?? 0) - this.time * 1000) * serviceCapacity(n)) / 1000,
			) - 1,
		);
	}
	promote(n: Machine) { return this.records.promote(n); }
	inspectRouting(n: Machine) {
		const graph = new Connections(this.board, null, id => this.offline(id));
		return graph.inspect(n, n.kind === 'replica' ? this.records.read(n, 0)?.version : undefined);
	}
	machineSnapshot(n: Machine) {
		return {
			incoming: this.states.get(n.id)?.incoming ?? 0,
			capacity: serviceCapacity(n),
			waiting: this.queue(n),
		};
	}
	queueFeedback(n: Machine) {
		if (n.kind !== 'primary') return undefined;
		const current = this.states.get(n.id);
		return {
			waiting: this.queue(n),
			rejected: current?.rejections?.second === this.time - 1 ? current.rejections.count : 0,
		};
	}
	private cacheMeter(id: string) {
		let meter = this.cacheCounters.get(id);
		if (!meter) {
			meter = { hits: 0, misses: 0, expired: 0, evicted: 0 };
			this.cacheCounters.set(id, meter);
		}
		return meter;
	}
	cacheSnapshot(id: string) {
		const cache = this.states.get(id)?.cache;
		let resident = 0;
		let lastExpiry = 0;
		for (const item of cache?.values() ?? []) {
			if (!cacheIsLive(item.expires, this.time * 1000)) continue;
			resident++;
			lastExpiry = Math.max(lastExpiry, item.expires);
		}
		const meter = this.cacheCounters.get(id);
		return { hits: meter?.hits ?? 0, misses: meter?.misses ?? 0, expired: meter?.expired ?? 0,
			evicted: meter?.evicted ?? 0, resident, lastExpiry };
	}
	private graph!: Connections;
	private get sharedPublication() {
		return this.offer.requireFreshReads || this.offer.sharedPublication || this.offer.id === 'blog' || this.offer.id === 'catalog';
	}
	private step(t: Trace, n: Machine, at: number, hop: Hop) {
		const s = this.state(n.id);
		s.arrivals++;
		const slot = reserveService({ processor: s }, at, serviceCapacity(n), t.start + maxQueueWaitMs, n.level, this.incident, n.id);
		if (typeof slot === 'string') {
			const second = this.time;
			if (s.rejections?.second === second) s.rejections.count++;
			else s.rejections = { second, count: 1 };
			t.steps.push({ name: n.label, node: n.id, kind: n.kind, wait: Math.round(Math.max(at, s.free) - at), rejected: true });
			t.failure = n.label + ' queue is full.';
			return this.finish(t, at, false);
		}
		const { start: begin, end } = slot;
		const fault = this.incident;
		if (
			fault?.kind === 'app-outage' &&
			fault.target === n.id &&
			at < fault.end * 1000 &&
			end > fault.start * 1000
		) {
			const failedAt = Math.max(at, fault.start * 1000);
			if (at < fault.start * 1000) s.free = Math.min(end, failedAt);
			t.steps.push({ name: n.label, node: n.id, kind: n.kind, wait: Math.round(Math.max(0, Math.min(begin, failedAt) - at)), operation: hop.reason });
			t.failure = n.label + ' was offline during signal loss.';
			this.world.schedule(failedAt, {kind: 'failed', trace: t});
			return;
		}
		s.processed++;
		t.steps.push({ name: n.label, node: n.id, kind: n.kind, wait: Math.round(begin - at), operation: hop.reason });
		this.world.schedule(end, { kind: 'processed', trace: t, hop });
	}
	private fail(t: Trace, at: number, reason: string) {
		t.failure = reason;
		this.finish(t, at, false);
	}
	private dispatch = (at: number, event: Scheduled) => {
		if (event.kind === 'start') {
			this.request(event.op, event.key, at, event.expected, event.manual, event.headline, event.probeAt, event.dataset, event.token, event.audienceAt);
			return;
		}
		if (event.kind === 'ingress') {
			const t = event.trace;
			const fiber = this.graph.machine(event.id);
			if (!fiber || this.offline(event.id, at)) return this.fail(t, at, 'Public fiber unavailable.');
			return this.web.forward(t, fiber, at);
		}
		if (event.kind === 'failed') { this.impact.faults++; this.finish(event.trace, at, false); return; }
		this.web.dispatch(at, event);
	};
	private finish(t: Trace, at: number, ok = true) {
		t.ms = Math.round(at - t.start);
		if (this.service.phase === 'offline') {
			ok = false;
			t.failure = t.committed ? 'Reply lost after commit. Outcome unknown to caller.' : 'Service offline.';
		}
		t.ok = ok;
		this.records.observeReply(t);
		const wrongDataset = !!t.expectedDataset && t.dataset !== t.expectedDataset;
		if (t.kind === 'read' && !t.manual && t.ok && t.cacheLookup?.outcome === 'expired') this.lastExpiredRead = t;
		if (!t.manual) this.workloadReplyObserved?.(t);
		if (t.kind === 'read' && t.stale && !t.manual) {
			this.lastStaleRead = t;
			if (this.surges.peak(t.start / 1000)) this.lastSurgeStaleRead = t;
		}
		if (t.ingressId) this.ingress?.complete(t.ingressId, ok);
		if (!t.manual && t.kind === 'read') {
			const fulfilled = ok && t.ms <= 200 && !wrongDataset && (!this.offer.requireFreshReads || !t.stale);
			this.recentAudience.resolve('public', t.start, t, fulfilled);
			const sample = this.publicSample;
			sample.completed++;
			if (t.stale) sample.stale++;
			if (!ok || t.ms > 200 || wrongDataset) {
				sample.missed++;
				if (!sample.slow || t.ms >= sample.slow.ms) sample.slow = t;
			} else if (!this.offer.requireFreshReads || !t.stale) sample.met++;
			this.audience.readers++;
			if (ok) {
				this.samples.push(t.ms);
				this.deliveredReads++;
				if (fulfilled) this.audience.happyReaders++;
			}
		}
		if (!t.manual && (t.kind === 'author' || (t.kind === 'edit' && !ok))) {
			this.audience.authors++;
			const fulfilled = ok && t.version >= t.expected && !wrongDataset && t.ms <= 200;
			if (fulfilled) this.audience.happyAuthors++;
			this.recentAudience.resolve('author', t.audienceAt ?? t.start, t, fulfilled);
		}
		this.completed++;
		if (!this.workload && ok && t.kind === 'read' && !t.manual) {
			if (this.surges.start === null)
				this.surges.schedule(Math.ceil(at / 1000) + 30, this.board, this.offer, this.forecastSeed);
			this.surges.delivered(t.start, t.ms, !!t.stale, wrongDataset);
		}
		if (
			t.kind === 'author' &&
			t.probeAt !== undefined &&
			this.surges.peak(t.probeAt / 1000) &&
			ok &&
			(t.version >= t.expected && (!t.expectedDataset || t.dataset === t.expectedDataset))
		)
			this.surges.counts.fresh++;
		this.recentDone++;
		if (!ok) {
			this.failed++;
			this.recentFailed++;
		}
		if (t.key === 0 && t.ok)
			t.headline = t.headline ?? this.defaultHeadline(t.version);
		if (t.manual && (t.kind !== 'edit' || !ok)) {
			this.lastCustomer = t;
			this.pendingJourneys = Math.max(0, this.pendingJourneys - 1);
			this.pendingCustomer = this.pendingJourneys > 0;
			this.practiceReplies.push(t);
			if (this.practiceReplies.length > 5) this.practiceReplies.shift();
		}
		if (this.incident && t.kind === 'read' && inWindow(this.incident, t.start)) {
			this.impact.reads++;
			if (ok && t.ms <= 200) this.impact.onTime++;
			if (
				!this.incidentExample ||
				(!ok && this.incidentExample.ok) ||
				(ok === this.incidentExample.ok && t.ms > this.incidentExample.ms)
			)
				this.incidentExample = t;
		}
		if (t.kind === 'read' && ok && t.ms <= 200) this.onTime++;
		if (t.kind === 'author') {
			this.authorReads++;
			if (!ok || t.version < t.expected || (!!t.expectedDataset && t.expectedDataset !== t.dataset)) this.stale++;
			this.lastAuthor = t;
			this.note(
				'AUTHOR',
				ok
					? 'Read version ' + t.version + ' after saving v' + t.expected + '.'
					: 'Author read failed.',
				t,
			);
		}
		if (
			t.kind === 'read' &&
			(!this.worst || (!ok && this.worst.ok) || (ok === this.worst.ok && t.ms > this.worst.ms))
		)
			this.worst = t;
		if (t.id % 23 === 0 || t.kind !== 'read') {
			this.traces.unshift(t);
			if (this.traces.length > 40) this.traces.pop();
		}
	}
	private sampleMonitor(event: Factory['incident']) {
		const time = this.time;
		const sample = this.publicSample;
		this.latestStale = sample.stale;
		this.latestPromise.met = sample.met;
		this.latestPromise.completed = sample.completed;
		const offline = this.service.phase === 'offline';
		if (offline) this.monitor.observe(time, {
			key: 'service', message: 'The public service is offline.',
			target: 'node:clients', critical: true,
		});
		else if (this.deliveredReads) this.monitor.resolve(time, 'service', 'The public service is serving reads again.');

		if (event?.target && time > event.start && time < event.end) this.monitor.observe(time, {
			key: 'incident',
			message: event.label + (event.kind === 'disk-pressure' ? ' is slowed by compaction.' : ' is offline.'),
			target: 'node:' + event.target, critical: true,
		});
		else if (event && time >= event.end) this.monitor.resolve(time, 'incident', event.label + ' recovered.');

		if (!offline && sample.missed && sample.slow) {
			const trace = sample.slow;
			this.lastDeadlineRead = trace;
			const longest = trace.steps.reduce((worst, step) => step.wait >= worst.wait ? step : worst, trace.steps[0]);
			const bottleneck = longest?.wait ? longest.node : undefined;
			this.monitor.observe(time, {
				key: 'deadline', message: sample.missed + ' of ' + sample.completed + ' public reads missed their 200 ms deadline.',
				target: bottleneck ? 'node:' + bottleneck : 'trace:slow',
				detail: trace.failure ?? (longest?.wait ? longest.name + ' · ' + longest.wait + ' ms waiting on the sampled read.' : undefined),
			});
		} else if (sample.completed && !sample.missed) this.monitor.resolve(time, 'deadline', 'All sampled public reads met their deadline.');
		if (sample.stale) this.monitor.observe(time, {
			key: 'freshness', message: sample.stale + ' of ' + this.deliveredReads + ' public replies returned stale data.',
			target: 'trace:stale', detail: this.lastStaleRead?.cacheLookup?.outcome === 'hit'
				? 'A cached copy was still within its lifetime. Inspect its version and time left.'
				: 'Compare the reply with the latest acknowledged version when the read began.',
		});
		else if (this.deliveredReads) this.monitor.resolve(time, 'freshness', 'All public replies in the last second were fresh.');
		sample.completed = sample.met = sample.missed = sample.stale = 0;
		sample.slow = null;
	}
	private links!: RequestLinks;
	private web!: WebRequests;
	private sendReplication = (source: string, target: string, at: number) => {
		const end = this.links.send(source, target, at, at + 5000);
		if (end !== null) {
			const cable = source + '>' + target;
			this.pendingFlow.set(cable, (this.pendingFlow.get(cable) ?? 0) + 1);
		}
		return end;
	};
	private advanceRecords(at: number) {
		this.records.advance(at, this.board, undefined, undefined, this.sendReplication);
	}
	private request(
		kind: Trace['kind'],
		key: number,
		at: number,
		expected = 1,
		manual = false,
		headline?: string,
		probeAt?: number,
		expectedDataset?: string,
		idempotencyKey?: string,
		audienceAt?: number,
	) {
		const t: Trace = {
			id: this.world.allocateId(), expectedDataset, idempotencyKey, audienceAt,
			probeAt,
			kind,
			key,
			start: at,
			steps: [],
			version: 0,
			expected,
			ms: 0,
			ok: false,
			manual,
			headline,
		};
		if (!manual && (kind === 'read' || kind === 'edit'))
			this.recentAudience.offer(kind === 'read' ? 'public' : 'author', at);
		if (kind === 'read') {
			this.records.trackRead(t, this.sharedPublication);
			this.reads++;
			if (!manual && !this.workload) this.surges.offered(at);
		}
		if (this.service.phase === 'offline') return this.finish(t, at, false);
		if (this.ingress) {
			const line = this.ingress.admit(at);
			if (!line) return this.fail(t, at, 'DNS unresolved or public fiber saturated or offline.');
			t.ingressId = line.id;
			const ingress = this.graph.machine(line.id);
			t.steps.push({ name: ingress?.label ?? line.id, node: line.id, kind: ingress?.kind, wait: Math.round(line.arrival - at) });
			this.world.schedule(line.arrival, { kind: 'ingress', trace: t, id: line.id });
			return;
		}
		const c = this.board.nodes.find((n) => n.kind === 'client');
		if (!c) return this.finish(t, at, false);
		t.steps.push({ name: c.label, node: c.id, kind: c.kind, wait: 0 });
		this.web.forward(t, c, at);
	}

	private faultGraph!: Connections;
	offline(id: string, at = this.time * 1000) {
		if (this.ingress?.offline(id, at)) return true;
		return (
			this.incident?.kind === 'app-outage' &&
			this.incident.target === id &&
			inWindow(this.incident, at)
		);
	}
	condition(id: string) {
		if (this.offline(id)) return 'Offline';
		if (
			this.incident?.kind === 'disk-pressure' &&
			this.incident.target === id &&
			inWindow(this.incident, this.time * 1000)
		)
			return 'Throttled';
		return '';
	}
	defaultHeadline(version: number) {
		const title =
			this.offer.id === 'blog' ? 'A field guide to the lunar coast' : 'Lunar field notebook';
		return version === 1 ? title : title + ' · Edition ' + version;
	}
	customer(kind: Trace['kind'], headline?: string, key = 0, token?: string, count: 1 | 5 = 1) {
		if (this.pendingCustomer) return;
		this.pendingCustomer = true;
		this.pendingJourneys = count;
		this.practiceReplies.length = 0;
		for (let i = 0; i < count; i++)
			this.world.apply({kind:'start', op:kind, key, manual:true, headline:headline?.trim(),
				token: count === 1 ? token : kind === 'edit' ? 'burst-' + this.arrivals + '-' + i : undefined});
	}
	tick(traffic: 'live' | 'manual' = 'live') {
		this.surges.activate(this.time, this.board);
		this.graph = new Connections(this.board);
		this.faultGraph = this.incident
			? new Connections(
					this.board,
					null,
					(id) => this.incident?.kind === 'app-outage' && this.incident.target === id,
				)
			: this.graph;
		const sec = this.time;
		this.ingress?.begin(this.board, node => this.graph.from(node.id).length > 0, sec);
		const event = this.incident;
		if (event?.target && sec === event.start)
			this.note('INCIDENT', event.label + (event.kind === 'disk-pressure'
				? ' entered compaction. Throughput at 25%.'
				: ' lost power. In-flight requests can fail.'));
		const peak = this.surges.peak(sec);
		const publicTraffic = this.service.phase !== 'preparing' && traffic === 'live';
		const count = publicTraffic ? (this.workload?.readsPerSecond() ?? rate(sec, this.offer, peak)) : 0;
		const hot = this.workload?.hot ?? this.offer.hot;
		this.surges.sampleCost(sec, this.board, true);
		for (let i = 0; i < count; i++) {
			const at = 1000 * (sec + i / count),
				key = this.world.random() < hot ? 0 : 1 + Math.floor(this.world.random() * this.offer.keys);
			this.world.schedule(at, { kind: 'start', op: 'read', key });
		}
		const offset = this.surges.start === null ? -1 : sec - this.surges.start;
		const author = this.workload
			? publicTraffic && !!this.workload.authorEvery && this.service.elapsed % this.workload.authorEvery === 0
			: offset === 5 || offset === 20;
		if (author) {
			const at = sec * 1000 + 40;
			this.world.schedule(at, {kind:'start', op:'edit', key:0, probeAt:this.workload ? undefined : at});
		}
		if (offset === 0) this.note('SURGE', 'Featured traffic has arrived.');
		if (offset === surgeLength) this.note('TRAFFIC', 'Traffic returned to baseline.');
		this.links = new RequestLinks(this.board, this.records.state.wires ??= {}, (sec + 1) * 1000);
		this.web = new WebRequests({
			board: this.board, graph: this.graph, links: this.links, records: this.records, receipts: this.receipts,
			sharedPublication: this.sharedPublication,
			route: at => event && at >= event.start * 1000 + 25 && at < event.end * 1000 + 25 ? this.faultGraph : this.graph,
			cursor: id => this.state(id).forwarded++,
			cache: id => this.state(id).cache, cacheMeter: id => this.cacheMeter(id),
			advanceRecords: at => this.advanceRecords(at), online: (id, at) => !this.offline(id, at), deadline: () => Infinity,
			schedule: (at, e) => this.world.schedule(at, e),
			process: (trace, node, at, hop) => this.step(trace, node, at, hop),
			finish: (trace, at, ok) => {
				this.finish(trace, at, ok);
				if (trace.committed && trace.ok) this.world.schedule(at + 4, { kind: 'start', op: 'author', key: trace.key,
					expected: trace.version, dataset: trace.dataset, manual: trace.manual, probeAt: trace.probeAt, audienceAt: trace.start });
			},
			sent: key => this.pendingFlow.set(key, (this.pendingFlow.get(key) ?? 0) + 1),
			replied: link => {
				const key = link.from + '>' + link.to;
				this.pendingReplies.set(key, (this.pendingReplies.get(key) ?? 0) + 1);
			},
			lookup: (trace, hit) => {
				if (trace.manual || trace.kind !== 'read') return;
				if (hit) this.lastCacheHit = trace;
				else if (this.surges.peak(trace.start / 1000)) this.surges.counts.cacheMisses++;
			},
			commit: (trace, replay) => this.note('WRITE', replay ? 'Returned the original commit.' : 'Author saved record v' + trace.version + '.', trace),
		});
		this.advanceRecords(sec * 1000);

		this.world.advanceBefore((sec + 1) * 1000);
		this.recentAudience.advance(this.time);
		if (event?.target && this.time === event.end)
			this.note('RECOVERY', event.label + ' returned to full service.');

		// Allow the final arrivals to reach their 200 ms deadline before scoring.
		if (offset === surgeLength && this.surges.start !== null) {
			this.surges.finish(this.offer);
			const missed = this.surges.last!.missed;
			this.note(
				'SURGE',
				missed.length ? 'Missed surge · ' + missed.join(' · ') : 'Scenario complete.',
			);
			this.surges.schedule(
				this.surges.start + 60,
				this.board,
				this.offer,
				this.forecastSeed + this.time,
			);
		}
		this.samples.sort((a, b) => a - b);
		this.p95 = this.samples[Math.ceil(this.samples.length * 0.95) - 1] ?? null;
		this.served = this.recentDone ? 100 * (1 - this.recentFailed / this.recentDone) : 0;
		this.lastRate = count;
		this.lastThroughput = this.deliveredReads;
		sampleService(this.service, this.deliveredReads);
		this.sampleMonitor(event);
		this.deliveredReads = 0;
		for (const state of this.states.values()) {
			state.incoming = state.arrivals;
			state.arrivals = 0;
		}
		this.history.push({
			rate: count,
			latency: this.p95,
			success: this.served,
			cost: hourly(this.board),
		});
		if (this.history.length > 60) this.history.shift();
		this.samples.length = 0;
		this.recentFailed = 0;
		this.recentDone = 0;
		const previousReplies = this.replyFlow;
		previousReplies.clear();
		this.replyFlow = this.pendingReplies;
		this.pendingReplies = previousReplies;
		const previousFlow = this.flow;
		previousFlow.clear();
		this.flow = this.pendingFlow;
		this.pendingFlow = previousFlow;
		if (sec % 8 === 0) this.note('TRAFFIC', count + ' requests/s entering the network.');
	}
}

const forecastSurgeStart = 5;
/** Yield the running simulator so a player can watch the same trial used for scoring. */
export function* measureFactory(board: Board, offer: Offer, seed: number, fault?: ForecastFault) {
	const factory = new Factory(board, offer, seed);
	factory.surges.schedule(forecastSurgeStart, board, offer, seed, fault);
	const primary = board.nodes.find((node) => node.kind === 'primary');
	const journal: RunEvent[] = [{ at: 0, kind: 'traffic', label: 'Traffic warming up' }];
	const monitor = new MonitorTransitions();
	const availability = new AvailabilityMonitor();
	let previous = factory.events[0];
	let database: ReturnType<Factory['machineSnapshot']> | null = null;
	const apps = board.nodes.filter(node => node.kind === 'app');
	let peakAppQueue = 0;
	while (!factory.surges.last) {
		factory.tick();
		const fresh: RunEvent[] = [];
		for (const entry of factory.events) {
			if (entry === previous) break;
			if (entry.tag === 'SURGE' && factory.surges.last) continue;
			if (['WRITE','AUTHOR','SURGE','INCIDENT','RECOVERY','TRAFFIC'].includes(entry.tag))
				fresh.push({ at: entry.time, kind: entry.tag === 'INCIDENT' ? 'device' : entry.tag === 'RECOVERY' ? 'recovery' : 'traffic',
					label: entry.text, critical: entry.tag === 'INCIDENT', target: entry.tag === 'INCIDENT' ? factory.incident?.target : undefined });
		}
		previous = factory.events[0];
		fresh.reverse();
		fresh.push(...monitor.read(factory.monitorSnapshot()));
		const detected = availability.sample(factory.time, factory.lastRate, factory.lastThroughput);
		if (detected) fresh.push(detected);
		fresh.sort((a,b) => a.at - b.at);
		factory.measureEvents = fresh;
		if (journal.length < 255) journal.push(...fresh.slice(0, 255 - journal.length));
		if (factory.surges.peak(factory.time - 1)) {
			if (primary) {
				const sample = factory.machineSnapshot(primary);
				if (!database || sample.waiting > database.waiting) database = sample;
			}
			for (const app of apps) peakAppQueue = Math.max(peakAppQueue, factory.queue(app));
		}
		yield factory;
	}
	return {
		journal: [...journal, { at: factory.time, kind: 'result' as const, label: factory.surges.last.passed ? 'Goals met' : 'Goals missed',
			detail: factory.surges.last.missed.join(' · ') || 'All measured promises met.' }],
		result: factory.surges.last,
		cost: hourly(board),
		database,
		peakAppQueue,
		slowest: factory.worst,
		author: factory.lastAuthor,
		cacheHit: factory.lastCacheHit,
		staleRead: factory.lastSurgeStaleRead,
		incidentExample: factory.incidentExample,
	};
}

export function forecastFactory(board: Board, offer: Offer, seed: number, fault?: ForecastFault) {
	const trial = measureFactory(board, offer, seed, fault);
	let step = trial.next();
	while (!step.done) step = trial.next();
	return step.value;
}

/** Qualify one unchanged design against every supported onset and active failure target. */
export function* measureFaultCases(board: Board, offer: Offer, seed: number) {
	if (!offer.hazard) return null;
	const targets = eligibleSurgeTargets(board, offer.hazard);
	const onsets = faultOnsets(offer.hazard);
	let passed = 0;
	let completed = 0;
	const tested = targets.length * onsets.length;
	const goals = { read: true, author: true, lease: true };
	let worst: ReturnType<typeof forecastFactory> | null = null;
	const outageRate = (run: NonNullable<typeof worst>) => {
		const metrics = run.result.metrics;
		return metrics?.incidentReads ? metrics.incidentMet / metrics.incidentReads : 0;
	};
	for (const target of targets) {
		for (const onset of onsets) {
			const run = forecastFactory(board, offer, seed, { target, onset });
			if (run.result.passed) passed++;
			const result = run.result.goals;
			goals.read &&= result?.read ?? run.result.passed;
			goals.author &&= result?.author ?? run.result.passed;
			goals.lease &&= result?.lease ?? run.result.passed;
			yield { run, passed, tested, completed: ++completed };
			if (!worst) { worst = run; continue; }
			const order = Number(run.result.passed) - Number(worst.result.passed)
				|| (offer.id === 'relay' ? outageRate(run) - outageRate(worst) : 0)
				|| run.result.score - worst.result.score;
			if (order < 0) worst = run;
		}
	}
	return { tested, passed, qualified: tested > 0 && passed === tested, worst, goals: tested ? goals : undefined };
}

export function qualifyFactory(board: Board, offer: Offer, seed: number) {
	const cases = measureFaultCases(board, offer, seed);
	let step = cases.next();
	while (!step.done) step = cases.next();
	return step.value;
}
