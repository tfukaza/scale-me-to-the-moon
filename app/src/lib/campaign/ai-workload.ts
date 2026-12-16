import { ModuleLine, type ModuleStage, type ModuleInterval } from '../game/resources/module-line';
import { Engine } from '../game/engine/engine';
import { Reservations } from '../game/resources/reservations';
import { fill, lookup } from '../game/resources/cache';
import { messageHopMs as hop } from '../game/traffic';
import { defaultCachePolicy } from '../factory/cache-policy';
import type { FloorState } from '../factory/floor-state';

export type Work = 'search' | 'inference';
interface Source {
	id: string;
	lane: string;
	workers: string[];
}
export interface StoredAnswer {
	readonly key: number;
	readonly version: number;
	readonly expires: number;
}
export interface SearchVisit {
	readonly depart: number;
	readonly start: number;
	readonly finish: number;
	readonly returned: number;
}
// The application chooses which steps a hit, miss or refusal needs.
// An optional remote visit follows the CPU that requested it.
interface SearchStop {
	readonly cpu: number;
	readonly probe: boolean;
}
type SearchPath = readonly SearchStop[];
export interface SearchProgram {
	readonly stages: readonly ModuleStage[];
	readonly hit: SearchPath;
	readonly miss: SearchPath;
	readonly refusal: SearchPath;
}
const answerLookupMs = 12;
export interface SearchTiming {
	readonly localWork?: readonly ModuleInterval[];
	readonly appEnd: number;
	readonly cache?: SearchVisit;
	readonly source?: SearchVisit;
	readonly reply: number;
	readonly end: number;
}

/** The quoted lookup costs include both fiber legs. Cache admission is
 * decided from the request snapshot. Its result returns before a miss
 * goes to storage, and the final fill travels alongside the client reply. */
export function searchTiming(
	at: number,
	plan: { cache: boolean; index: boolean; checkHits: boolean },
	cached: boolean,
	denied: boolean,
	modules?: { program: SearchProgram; line: ModuleLine },
): SearchTiming {
	const visit = (depart: number, span: number): SearchVisit => ({
		depart,
		start: depart + hop,
		finish: depart + span - hop,
		returned: depart + span,
	});
	let localWork: ModuleInterval[] | undefined;
	let cache: SearchVisit | undefined;
	let appEnd: number;
	if (modules) {
		const { program, line } = modules;
		const path = denied ? program.refusal : cached ? program.hit : program.miss;
		localWork = [];
		appEnd = at + hop;
		for (const stop of path) {
			const step = line.reserveStage(stop.cpu, Math.max(appEnd, cache?.returned ?? 0));
			localWork.push(step);
			appEnd = step.end;
			if (stop.probe) cache = visit(appEnd, answerLookupMs);
		}
	} else {
		// A fixed-service API has a single quoted budget. Its response
		// window includes the lookup allowance even on an early refusal.
		appEnd = at + hop + 40;
		if (plan.cache) {
			if (denied && plan.checkHits) appEnd += answerLookupMs;
			else cache = visit(appEnd, answerLookupMs);
		}
	}
	const ready = Math.max(appEnd, cache?.returned ?? 0);
	const source = denied || cached ? undefined : visit(ready, plan.index ? 320 : 900);
	const reply = source?.returned ?? ready;
	return { appEnd, localWork, cache, source, reply, end: reply + hop };
}

// Optional observations carry the actual reservation and lookup result to replay.
// A reservation may extend past close. Only the finish callback confirms delivery.
export interface WorkObserver {
	arrive(id: number, at: number): void;
	lookup(
		id: number,
		revoked: boolean,
		denied: boolean,
		cached: boolean,
		revision: number,
		current: number,
		end: number,
		hit: StoredAnswer | undefined,
		timing: SearchTiming,
	): void;
	reserved(id: number, queue: string, worker: string, start: number, first: number, end: number): void;
	finish(id: number, end: number, stored?: StoredAnswer): void;
	purge?(key: number, at: number, removed?: StoredAnswer): void;
	lost(worker: string): void;
}
export interface Workload {
	observe?: WorkObserver;
	sources: Source[];
	index?: string;
	log?: string;
	resume: boolean;
	cache?: string;
	ttl: number;
	invalidate: boolean;
	duration: number;
	requests: readonly { at: number; key: number; label: string; archive: boolean; output: number }[];
	jitter: number;
	kind: Work;
	loseSlot: boolean;
	change?: { at: number; revoked: number; edited: number; lag: number };
	route: readonly string[];
	checkHits: boolean;
	localSearch?: SearchProgram;
	read: 'deny' | 'member' | 'open';
	slots: readonly string[];
	lease: number;
}
interface Result {
	id: number;
	label: string;
	start: number;
	first: number;
	end: number;
	correct: boolean;
	detail: string;
	generated?: { key: number; version: number; current: number };
}
type Event = { resume: () => void } | { request: number } | { result: Result } | { token: number };
const round = (n: number) => Math.round(n * 100) / 100;

/** Fixed evaluation set. Service reservations use simulated milliseconds, including the wait for earlier jobs. */
export class AIWorkload {
	private readonly engine: Engine<Event>;
	private readonly readings: Record<string, number> = {
		'Correct outcomes': 0,
		Tokens: 0,
		'Private passages': 0,
		'Stale citations': 0,
		'Correct decisions (%)': 0,
		Summaries: 0,
		Chats: 0,
		'First token p95 (ms)': 0,
		'Latency p95 (ms)': 0,
		'GPU busy (%)': 0,
		'Decode tokens/s': 0,
	};
	private readonly rows: string[][] = [];
	private readonly delays: number[] = [];
	private readonly first: number[] = [];
	private readonly lanes = new Reservations<number>();
	private readonly modules?: { program: SearchProgram; line: ModuleLine };

	private readonly busyWindows: { start: number; end: number }[] = [];
	private outputTokens = 0;
	private decodeMs = 0;
	private hits = 0;
	private readonly answers = new Map<number, StoredAnswer>();
	private version = 1;
	private indexed = 1;
	private readonly counts = new Map<string, number>();
	private readonly fleet: string[];
	constructor(
		private readonly plan: Workload,
		seed: number,
	) {
		this.engine = new Engine<Event>(
			{
				open: () => undefined,
				close: () => {},
				handle: (at, event) => {
					if ('resume' in event) event.resume();
					else if ('request' in event) this.arrive(at, event.request);
					else if ('token' in event) this.percentile(this.first, event.token, 'First token p95 (ms)');
					else this.finish(event.result);
				},
			},
			seed,
			{ durationMs: plan.duration },
		);
		if (plan.kind === 'search' && plan.localSearch)
			this.modules = { program: plan.localSearch, line: new ModuleLine(plan.localSearch.stages) };
		this.fleet = plan.slots.slice();
		for (const id of this.fleet) this.counts.set(id, (this.counts.get(id) ?? 0) + 1);
		if (plan.loseSlot && this.fleet.length) {
			const lost = this.fleet.reduce((a, b) => (this.counts.get(a)! >= this.counts.get(b)! ? a : b));
			this.fleet.splice(this.fleet.indexOf(lost), 1);
			this.counts.set(lost, this.counts.get(lost)! - 1);
			plan.observe?.lost(lost);
		}
		const change = plan.change;
		if (change)
			this.engine.schedule(change.at, {
				resume: () => {
					this.version++;
					if (plan.invalidate && plan.cache) {
						const removed = lookup(this.answers, change.edited, change.at, true);
						this.answers.delete(change.edited);
						plan.observe?.purge?.(change.edited, change.at, removed);
					}
					if (plan.log && plan.index && plan.route[1]) {
						const packet = { id: 99, kind: 'edit' as const };
						this.traffic.leg(packet, plan.route[1], plan.log, change.at, change.at + 4);
						this.traffic.stay(packet, plan.log, change.at + 4, change.at + 4, change.at + change.lag);
						if (plan.resume) {
							this.traffic.leg(packet, plan.log, plan.index, change.at + change.lag, change.at + change.lag + 4);
							this.engine.schedule(change.at + change.lag + 4, { resume: () => (this.indexed = this.version) });
						}
					}
				},
			});

		this.readings['Lease ($/hr)'] = plan.lease;
		// A search samples the source and cache at admission. At equal
		// times apply the scheduled edit and completed fills before reads.
		for (let i = 0; i < plan.requests.length; i++)
			this.engine.schedule(
				plan.requests[i].at + Math.floor(this.engine.random() * plan.jitter),
				{ request: i },
				plan.kind === 'search' ? 'sample' : 'delivery',
			);
	}
	get traffic() {
		return this.engine.traffic;
	}
	advanceTo(ms: number) {
		this.engine.advanceTo(ms);
	}
	private percentile(list: number[], v: number, key: string) {
		list.push(v);
		list.sort((a, b) => a - b);
		this.readings[key] = list[Math.ceil(list.length * 0.95) - 1];
	}
	private sourceRevision(key: number) {
		return key === this.plan.change?.edited ? this.version : 1;
	}
	private finish(r: Result) {
		const answer = r.generated;
		let stored: StoredAnswer | undefined;
		// A purge fences generations already in flight for this key. Compare
		// the source at admission, not the revision a lagging index returned.
		if (answer && (!this.plan.invalidate || answer.current === this.sourceRevision(answer.key))) {
			stored = { key: answer.key, version: answer.version, expires: r.end + this.plan.ttl };
			fill(this.answers, answer.key, stored, r.end, defaultCachePolicy.entries);
			if (this.modules && this.plan.cache)
				this.traffic.leg({ id: r.id + 1, kind: 'job' }, this.plan.route[1], this.plan.cache, r.end - hop, r.end);
		}
		this.plan.observe?.finish(r.id, r.end, stored);
		const m = this.readings;
		if (r.correct) m['Correct outcomes']++;
		if (r.label === 'Chat') m.Chats++;
		if (r.label === 'Archive') m.Summaries++;
		this.percentile(this.delays, r.end - r.start, 'Latency p95 (ms)');
		this.rows.push([String(r.id + 1), r.label, r.detail, String(r.end - r.start)]);
	}
	private arrive(at: number, i: number) {
		this.plan.observe?.arrive(i, at);
		const { route, kind, change } = this.plan;
		const [fiber, app, target] = route;
		const pool = kind === 'inference';
		if (!target || (pool && !this.fleet.length)) return;
		const packet = { id: i + 1, kind: 'job' as const };
		const t = this.traffic,
			m = this.readings;
		t.leg(packet, fiber, app, at, at + hop);
		if (pool) t.stay(packet, app, at + hop, at + hop, at + 44);
		const { archive, output, label, key } = this.plan.requests[i];
		const r: Result = { id: i, start: at, end: at + 48, first: 0, label: '', detail: '', correct: true };
		if (kind === 'search') {
			const revoked = !!change && key === change.revoked && at >= change.at;
			const { cache, index } = this.plan;
			const blocked = this.plan.read === 'deny' || (revoked && this.plan.read === 'member');
			const copy = cache && !(blocked && this.plan.checkHits) ? lookup(this.answers, key, at) : undefined;
			const cached = !!copy;
			const deny = blocked && (this.plan.checkHits || !cached);
			const timing = searchTiming(
				at,
				{ cache: !!cache, index: !!index, checkHits: this.plan.checkHits },
				cached,
				deny,
				this.modules,
			);
			r.label = label;
			if (timing.localWork) {
				// Record only the visits that actually ran, even when a
				// refusal short-circuits both remote destinations.
				let arrival = at + hop;
				for (const { start, end } of timing.localWork) {
					t.stay(packet, app, arrival, start, end);
					arrival = end;
					const probe = timing.cache;
					if (cache && probe?.depart === end)
						arrival = t.visit(packet, app, cache, end, probe.finish - probe.start);
				}
				const origin = timing.source;
				if (origin) t.visit(packet, app, index ?? target, origin.depart, origin.finish - origin.start);
				t.leg(packet, fiber, app, timing.reply, timing.end, true);
			} else {
				// The installed equipment simulator records one-way service
				// budgets. Keep its original traffic journal for old replays.
				t.stay(packet, app, at + hop, at + hop, at + 44);
				t.leg(packet, app, target, at + 44, at + 48);
				const sourceAt = timing.source ? timing.source.start : timing.end;
				if (cache) {
					t.leg(packet, app, cache, r.end, r.end + hop);
					t.stay(packet, cache, r.end + hop, r.end + hop, sourceAt);
				}
				if (timing.source && index) {
					t.leg(packet, app, index, sourceAt, sourceAt + hop);
					t.stay(packet, index, sourceAt + hop, sourceAt + hop, timing.end);
				}
				t.stay(packet, target, at + 48, at + 48, at + 48 + (index || cached ? 0 : 900));
			}
			r.end = timing.end;
			const current = this.sourceRevision(key);
			const version = cached ? copy.version : key === change?.edited && index ? this.indexed : current;
			if (timing.source) {
				m.Tokens += 400;
				if (cache) r.generated = { key, version, current };
			}
			this.plan.observe?.lookup(i, revoked, deny, cached, version, current, r.end, copy, timing);
			if (revoked && !deny) m['Private passages']++;
			if (!deny && version !== current) m['Stale citations']++;
			r.correct = revoked ? deny : !deny && version === current;
			if (r.correct) m['Correct decisions (%)'] = round((++this.hits * 100) / this.plan.requests.length);
			r.detail = deny
				? 'Denied'
				: revoked
					? 'Private draft'
					: (cached ? 'Cache' : index ? 'Index' : 'Scan') + ' v' + version;
		} else {
			const source = this.source(!archive);
			if (!source) return;
			t.leg(packet, app, source.id, at + 44, at + 48);
			const slot = this.slot(source);
			if (slot < 0) return;
			const batch = this.counts.get(this.fleet[slot])! >= 2;

			const prefill = (archive ? 300 : 80) + (batch ? 100 : 0);
			const decode = output * (batch ? 7 : 12);
			r.label = archive ? 'Archive' : 'Chat';
			r.end = this.reserve(i + 100, r.end, prefill + decode, source, slot);
			r.first = r.end - decode;
			this.plan.observe?.reserved(i, source.id, this.fleet[slot], r.first - prefill - 4, r.first, r.end);
			if (!archive) this.engine.schedule(r.first, { token: r.first - at });
			m.Tokens += output + (archive ? 1200 : 100);
			this.outputTokens += output;
			this.decodeMs += decode;
			m['Decode tokens/s'] = round((this.outputTokens * 1000) / this.decodeMs);
			r.detail = 'First +' + (r.first - at) + ' ms';
		}
		this.engine.schedule(r.end, { result: r });
	}
	private source(urgent: boolean) {
		for (const q of this.plan.sources)
			if (q.lane === 'All jobs' || q.lane === (urgent ? 'Urgent' : 'Routine')) return q;
	}
	private slot(source: Source) {
		let best = -1;
		for (let i = 0; i < this.fleet.length; i++)
			if (source.workers.includes(this.fleet[i]) && (best < 0 || this.lanes.free(i) < this.lanes.free(best)))
				best = i;
		return best;
	}
	private reserve(id: number, arrival: number, length: number, source: Source, slot: number) {
		const start = this.lanes.reserve(slot, arrival, 4 + length);
		const end = start + 4 + length;

		this.busyWindows.push({ start: start + 4, end });
		const p = { id, kind: 'job' as const },
			q = source.id,
			worker = this.fleet[slot];
		this.traffic.stay(p, q, arrival, arrival, start);
		this.traffic.leg(p, q, worker, start, start + 4);
		this.traffic.stay(p, worker, start + 4, start + 4, end);
		return end;
	}
	liveMetrics() {
		const sample = this.metrics();
		if (!this.first.length) delete sample['First token p95 (ms)'];
		if (!this.delays.length) delete sample['Latency p95 (ms)'];
		return sample;
	}
	metrics(): Record<string, number> {
		const m = this.readings;
		const common = {
			'Correct outcomes': m['Correct outcomes'],
			'Lease ($/hr)': m['Lease ($/hr)'],
			'Latency p95 (ms)': m['Latency p95 (ms)'],
			Tokens: m.Tokens,
		};
		switch (this.plan.kind) {
			case 'search':
				return {
					...common,
					'Correct decisions (%)': m['Correct decisions (%)'],
					'Stale citations': m['Stale citations'],
					'Private passages': m['Private passages'],
				};
			case 'inference': {
				const now = this.engine.now;
				let busy = 0;
				for (const w of this.busyWindows) busy += Math.max(0, Math.min(w.end, now) - w.start);
				return {
					...common,
					Chats: m.Chats,
					Summaries: m.Summaries,
					'First token p95 (ms)': m['First token p95 (ms)'],
					'Decode tokens/s': m['Decode tokens/s'],
					'GPU busy (%)': round((100 * busy) / Math.max(1, this.fleet.length * now)),
				};
			}
		}
	}
	evidence() {
		const metrics = this.metrics();
		return [
			{
				title: 'Interview measurements',
				columns: ['Metric', 'Reading'],
				rows: Object.entries(metrics).map(([label, value]) => [label, String(value)]),
			},
			{
				title: 'Request trace',
				columns: ['ID', 'Input', 'Outcome', 'ms'],
				rows: this.rows,
				issue: !this.plan.route[2]
					? 'Missing route from public fiber through Node.js to the service.'
					: !this.rows.length
						? 'No work finished. Check the queue, worker cables and surviving capacity.'
						: undefined,
			},
		];
	}
	floor(board: FloorState['board']): FloorState {
		const traffic = this.traffic;
		return {
			board,
			traffic,
			flow: traffic.flow,
			replyFlow: traffic.replyFlow,
			queue: (node) => {
				let queued = 0;
				for (const stay of traffic.stays)
					if (
						stay.node === node.id &&
						stay.arrive <= traffic.now &&
						stay.end > traffic.now &&
						node.kind === 'balance'
					)
						queued++;
				return queued;
			},
			condition: () => '',
		};
	}
}
