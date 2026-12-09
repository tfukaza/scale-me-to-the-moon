import { endOfService, inWindow, planIncident, type Incident } from './incidents';
import { Connections } from './connections';
import { machines, hourly, type Board, type Machine, type Offer } from './topology';
import { rate, Timeline, type Trace, type Entry } from './workload';
interface Runtime {
	free: number;
	processed: number;
	cache: Map<number, { v: number; expires: number }>;
}
export class Factory {
	readonly incident: Incident | null;
	impact = { reads: 0, onTime: 0, faults: 0 };
	incidentExample: Trace | null = null;
	time = 0;
	arrivals = 0;
	reads = 0;
	onTime = 0;
	completed = 0;
	stale = 0;
	authorReads = 0;
	failed = 0;
	lastCustomer: Trace | null = null;
	pendingCustomer = false;
	private headlines = new Map<number, string>();
	lastRate = 0;
	p95 = 0;
	served = 100;
	active = true;
	events: Entry[] = [];
	traces: Trace[] = [];
	worst: Trace | null = null;
	lastAuthor: Trace | null = null;
	history: { rate: number; latency: number; success: number; cost: number }[] = [];
	flow = new Set<string>();
	private pendingFlow = new Set<string>();
	private timeline = new Timeline();
	private states = new Map<string, Runtime>();
	private seed = 7143;
	private versions = new Map<number, number>();
	private replica = new Map<number, number>();
	private samples: number[] = [];
	private recentFailed = 0;
	private recentDone = 0;
	constructor(
		public board: Board,
		public offer: Offer,
		public trial = false,
		seed = 7143,
	) {
		const targets = board.nodes.filter(
			(n) => n.kind === (offer.hazard === 'app-outage' ? 'app' : 'primary'),
		);
		this.incident = trial && offer.hazard ? planIncident(offer.hazard, seed, targets) : null;
		this.note(
			'SYSTEM',
			trial
				? 'Contract trial started. Forecast loaded.'
				: 'Factory online. Baseline traffic connected.',
		);
	}
	note(tag: string, text: string, trace?: Trace) {
		this.events.unshift({ time: this.time, tag, text, trace });
		this.events.length = Math.min(this.events.length, 80);
	}
	private random() {
		this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0;
		return this.seed / 4294967296;
	}
	private state(id: string) {
		let s = this.states.get(id);
		if (!s) {
			s = { free: 0, processed: 0, cache: new Map() };
			this.states.set(id, s);
		}
		return s;
	}
	queue(n: Machine) {
		return Math.max(
			0,
			Math.ceil(
				((this.state(n.id).free - this.time * 1000) * machines[n.kind].capacity * n.level) / 1000,
			) - 1,
		);
	}
	private graph!: Connections;
	private targets(n: Machine) {
		return this.graph.from(n.id);
	}
	private step(t: Trace, n: Machine, at: number, fn: (end: number) => void) {
		const s = this.state(n.id);
		const begin = Math.max(at, s.free);
		const end = endOfService(
			begin,
			1000 / (machines[n.kind].capacity * n.level),
			this.incident,
			n.id,
		);
		const fault = this.incident;
		if (
			fault?.kind === 'app-outage' &&
			fault.target === n.id &&
			at < fault.end * 1000 &&
			end > fault.start * 1000
		) {
			const failedAt = Math.max(at, fault.start * 1000);
			if (at < fault.start * 1000) s.free = Math.min(end, failedAt);
			this.timeline.schedule(failedAt, () => {
				t.steps.push({
					name: n.label,
					wait: Math.round(Math.max(0, Math.min(begin, failedAt) - at)),
				});
				t.failure = n.label + ' was offline during signal loss.';
				this.impact.faults++;
				this.finish(t, failedAt, false);
			});
			return;
		}
		s.free = end;
		s.processed++;
		t.steps.push({ name: n.label, wait: Math.round(begin - at) });
		this.timeline.schedule(end, () => fn(end));
	}
	private hop(t: Trace, a: Machine, b: Machine, at: number, fn: (end: number) => void) {
		this.pendingFlow.add(a.id + '>' + b.id);
		this.timeline.schedule(at + 4, () => this.step(t, b, at + 4, fn));
	}
	private finish(t: Trace, at: number, ok = true) {
		t.ms = Math.round(at - t.start + 6);
		t.ok = ok;
		this.completed++;
		this.recentDone++;
		if (!ok) {
			this.failed++;
			this.recentFailed++;
		}
		this.samples.push(t.ms);
		if (t.key === 0 && t.ok)
			t.headline = this.headlines.get(t.version) ?? this.defaultHeadline(t.version);
		if (t.manual && (t.kind !== 'edit' || !ok)) {
			this.lastCustomer = t;
			this.pendingCustomer = false;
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
			if (!ok || t.version < t.expected) this.stale++;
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
	private access(t: Trace, app: Machine, at: number) {
		const dest = this.targets(app),
			choose = (nodes: Machine[]) => nodes[t.id % nodes.length];
		const primary = dest.find((m) => m.kind === 'primary');
		const safe = t.kind === 'edit' || (t.kind === 'author' && this.board.authorPrimary);
		const cache = choose(dest.filter((m) => m.kind === 'cache'));
		const storage = (targets: Machine[]) => {
			const replica = choose(targets.filter((m) => m.kind === 'replica'));
			return !safe && replica && (t.id * 37) % 100 < this.board.replicaShare
				? replica
				: targets.find((m) => m.kind === 'primary');
		};
		const read = (source: Machine, db: Machine | undefined, start: number, fill?: Runtime) => {
			if (!db) return this.finish(t, start, false);
			this.hop(t, source, db, start, (end) => {
				if (t.kind === 'edit') {
					t.version = (this.versions.get(t.key) ?? 1) + 1;
					this.versions.set(t.key, t.version);
					if (t.headline) this.headlines.set(t.version, t.headline);
					const v = t.version;
					this.timeline.schedule(end + 2000, () => this.replica.set(t.key, v));
					this.note('WRITE', 'Author saved record v' + v + '.', t);
					this.timeline.schedule(end + 10, () =>
						this.request('author', t.key, end + 10, v, t.manual),
					);
				} else {
					t.version = (db.kind === 'replica' ? this.replica : this.versions).get(t.key) ?? 1;
					if (fill) {
						fill.cache.delete(t.key);
						fill.cache.set(t.key, { v: t.version, expires: end + 8000 });
						if (fill.cache.size > 32) fill.cache.delete(fill.cache.keys().next().value!);
					}
				}
				this.finish(t, end);
			});
		};
		if (!safe && cache) {
			this.hop(t, app, cache, at, (end) => {
				const s = this.state(cache.id),
					item = s.cache.get(t.key);
				if (item && item.expires > end) {
					s.cache.delete(t.key);
					s.cache.set(t.key, item);
					t.version = item.v;
					this.finish(t, end);
				} else read(cache, storage(this.targets(cache)), end, s);
			});
		} else read(app, safe ? primary : storage(dest), at);
	}
	private request(
		kind: Trace['kind'],
		key: number,
		at: number,
		expected = 1,
		manual = false,
		headline?: string,
	) {
		const t: Trace = {
			id: ++this.arrivals,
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
		if (kind === 'read') this.reads++;
		const c = this.board.nodes.find((n) => n.kind === 'client');
		if (!c) return this.finish(t, at, false);
		t.steps.push({ name: c.label, wait: 0 });
		const forward = (node: Machine, time: number) => {
			if (node.kind === 'app') return this.access(t, node, time);
			// Health checks use the instant this request reaches the forwarding node.
			const graph =
				this.incident && this.offline(this.incident.target, time) ? this.faultGraph : this.graph;
			const options = graph.next(node.id);
			const sequence =
				node.kind === 'client'
					? this.state(node.id).processed++
					: this.state(node.id).processed - 1;
			const next = options[sequence % options.length];
			if (!next) return this.finish(t, time, false);
			this.hop(t, node, next, time, (end) => forward(next, end));
		};
		forward(c, at);
	}
	private faultGraph!: Connections;
	offline(id: string, at = this.time * 1000) {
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
	customer(kind: Trace['kind'], headline?: string) {
		if (this.trial || this.pendingCustomer) return;
		this.pendingCustomer = true;
		const at = this.time * 1000;
		this.timeline.schedule(at, () =>
			this.request(kind, 0, at, this.versions.get(0) ?? 1, true, headline?.trim()),
		);
	}
	tick() {
		if (!this.active) return;
		this.graph = new Connections(this.board);
		this.faultGraph = this.incident
			? new Connections(
					this.board,
					null,
					(id) => this.incident?.kind === 'app-outage' && this.incident.target === id,
				)
			: this.graph;
		const sec = this.time;
		const event = this.incident;
		const count = rate(sec, this.offer, this.trial);
		for (let i = 0; i < count; i++) {
			const at = 1000 * (sec + i / count),
				key = this.random() < this.offer.hot ? 0 : 1 + Math.floor(this.random() * this.offer.keys);
			this.timeline.schedule(at, () => this.request('read', key, at));
		}
		if (sec % 30 === 24 && (this.trial || (!this.pendingCustomer && !this.lastCustomer))) {
			const at = sec * 1000 + 40;
			this.timeline.schedule(at, () => this.request('edit', 0, at));
		}
		if (this.trial && sec === 15) this.note('SURGE', 'Featured traffic has arrived.');
		if (this.trial && sec === 45) this.note('TRAFFIC', 'Traffic returned to baseline.');
		this.timeline.advance((sec + 1) * 1000);
		this.time++;
		if (event && this.time === event.start)
			this.note(
				'INCIDENT',
				event.label +
					(event.kind === 'disk-pressure'
						? ' entered compaction. Throughput at 25%.'
						: ' lost power. In-flight requests can fail.'),
			);
		if (event && this.time === event.end)
			this.note('RECOVERY', event.label + ' returned to full service.');

		if (this.trial && this.time === 60) {
			this.timeline.advance(Infinity);
			this.active = false;
		}
		this.samples.sort((a, b) => a - b);
		this.p95 = this.samples[Math.max(0, Math.ceil(this.samples.length * 0.95) - 1)] ?? 0;
		this.served = this.recentDone ? 100 * (1 - this.recentFailed / this.recentDone) : 0;
		this.lastRate = count;
		this.history.push({
			rate: count,
			latency: this.p95,
			success: this.served,
			cost: hourly(this.board),
		});
		if (this.history.length > 60) this.history.shift();
		this.samples = [];
		this.recentFailed = 0;
		this.recentDone = 0;
		this.flow = this.pendingFlow;
		this.pendingFlow = new Set();
		if (sec % 8 === 0) this.note('TRAFFIC', count + ' requests/s entering the network.');
	}
	result() {
		const score = this.reads ? (100 * this.onTime) / this.reads : 0;
		const cost = hourly(this.board);
		const incidentScore = this.impact.reads ? (100 * this.impact.onTime) / this.impact.reads : 0;
		return {
			score,
			cost,
			stale: this.stale,
			reads: this.reads,
			incidentScore,
			passed:
				(!this.incident || incidentScore >= 95) &&
				score >= 95 &&
				this.stale === 0 &&
				this.authorReads >= 2 &&
				cost <= this.offer.budget,
		};
	}
}
