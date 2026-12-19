import { ModuleLine, type ModuleStage, type ModuleInterval } from '../game/resources/module-line';
import { Engine } from '../game/engine/engine';
import { Reservations } from '../game/resources/reservations';
import { fill, lookup } from '../game/resources/cache';
import { messageHopMs as hop, type Packet, type TrafficLeg } from '../game/traffic';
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
	readonly check?: boolean;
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

/** Quoted service spans include both fiber legs. */
function visit(depart: number, span: number): SearchVisit {
	return { depart, start: depart + hop, finish: depart + span - hop, returned: depart + span };
}

/** A fixed-rate decode reserves a GPU through the final send. Every token
 * travels independently, so the next job can start while the last is in flight. */
export class InferenceStream {
	readonly firstSent: number;
	readonly firstReceived: number;
	readonly lastSent: number;
	readonly lastReceived: number;
	readonly #close: number;

	constructor(prefillEnd: number, readonly period: number, readonly count: number, close: number) {
		if (!Number.isSafeInteger(count) || count <= 0 || !Number.isFinite(period) || period <= 0)
			throw new RangeError('A stream needs a positive token count and decode period.');
		this.firstSent = prefillEnd + period;
		this.firstReceived = this.firstSent + hop;
		this.lastSent = prefillEnd + count * period;
		this.lastReceived = this.lastSent + hop;
		this.#close = close;
		Object.freeze(this);
	}

	/** Engine measurements exclude sends at the exact sampling boundary. */
	sentBefore(now: number) {
		const elapsed = Math.min(now, this.#close) - this.firstSent;
		return Math.max(0, Math.min(this.count, Math.ceil(elapsed / this.period)));
	}

	/** Replay includes the token at the cursor, but never a delivery past close. */
	receivedAt(now: number) {
		if (now >= this.#close) return this.sentBefore(this.#close - hop);
		return Math.max(0, Math.min(this.count, 1 + Math.floor((now - this.firstReceived) / this.period)));
	}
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
	blocked?(id: number, at: number, queue?: string): void;
	reserved(
		id: number, queue: string, worker: string, start: number, prefillEnd: number,
		end: number, workerSlot: number, stream: InferenceStream,
	): void;
	finish(id: number, end: number, stored?: StoredAnswer): void;
	purge?(key: number, at: number, removed?: StoredAnswer): void;
	published?(append: Readonly<TrafficLeg>, until: number, index: string, delivery?: Readonly<TrafficLeg>): void;
	lost(worker: string): void;
}
export interface Workload {
	observe?: WorkObserver;
	sources: Source[];
	index?: string;
	log?: string;
	/** The application publishes by default. Change capture publishes at the source database. */
	logSource?: string;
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
	};
	private readonly rows: string[][] = [];
	private readonly delays: number[] = [];
	private readonly first: number[] = [];
	private readonly lanes = new Reservations<number>();
	private readonly modules?: { program: SearchProgram; line: ModuleLine };

	private readonly busyWindows: { start: number; prompt: number; stream: InferenceStream }[] = [];
	private hits = 0;
	private readonly answers = new Map<number, StoredAnswer>();
	private version = 1;
	private indexed = 1;
	private readonly counts = new Map<string, number>();
	private readonly fleet: string[];
	private readonly localSlots: number[];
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
		// The observer needs the socket within the selected host, including
		// after a slot loss. Preserve the scheduler's existing lane order.
		const next = new Map<string, number>();
		this.localSlots = this.fleet.map(host => {
			const slot = next.get(host) ?? 0;
			next.set(host, slot + 1);
			return slot;
		});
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
					const source = plan.logSource ?? plan.route[1];
					if (plan.log && plan.index && source) {
						const packet: Packet = { id: 99, kind: 'edit', key: change.edited };
						const append = this.traffic.leg(packet, source, plan.log, change.at, change.at + hop);
						const until = change.at + change.lag;
						this.traffic.stay(packet, plan.log, append.t1, append.t1, until);
						const delivery = plan.resume
							? this.traffic.leg(packet, plan.log, plan.index, until, until + hop) : undefined;
						if (delivery) this.engine.schedule(delivery.t1, { resume: () => (this.indexed = this.version) });
						plan.observe?.published?.(append, until, plan.index, delivery);
					}
				},
			});

		this.readings['Lease ($/hr)'] = plan.lease;
		// All search samples run after same-time edits and deliveries.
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
		// the source at lookup, not the revision a lagging index returned.
		if (answer && (!this.plan.invalidate || answer.current === this.sourceRevision(answer.key))) {
			stored = { key: answer.key, version: answer.version, expires: r.end + this.plan.ttl };
			fill(this.answers, answer.key, stored, r.end, defaultCachePolicy.entries);
			if (this.modules && this.plan.cache)
				this.traffic.leg({ id: r.id + 1, kind: 'job' }, this.plan.route[1], this.plan.cache, r.end - hop, r.end);
		}
		this.plan.observe?.finish(r.id, r.end, stored);
		const m = this.readings;
		if (r.correct) m['Correct outcomes']++;
		if (this.plan.kind === 'inference') {
			if (this.plan.requests[r.id].archive) m.Summaries++;
			else m.Chats++;
		}
		this.percentile(this.delays, r.end - r.start, 'Latency p95 (ms)');
		this.rows.push([String(r.id + 1), r.label, r.detail, String(r.end - r.start)]);
	}
	private arrive(at: number, i: number) {
		this.plan.observe?.arrive(i, at);
		const { route, kind } = this.plan;
		const [fiber, app, target] = route;
		if (!target) return;
		const packet = { id: i + 1, kind: 'job' as const };
		this.traffic.leg(packet, fiber, app, at, at + hop);
		const { archive, output, label, key } = this.plan.requests[i];
		const r: Result = { id: i, start: at, end: at + 48, label, detail: '', correct: true };
		if (kind === 'search') return this.search(r, packet, key);
		this.infer(r, packet, archive, output);
	}
	private infer(r: Result, packet: Packet, archive: boolean, output: number) {
		const { route, observe, duration } = this.plan;
		const [fiber, app] = route;
		const t = this.traffic;
		const queueAt = r.end, appEnd = queueAt - hop;
		t.stay(packet, app, r.start + hop, r.start + hop, appEnd);
		const source = this.source(!archive);
		if (!source) return observe?.blocked?.(r.id, appEnd);
		t.leg(packet, app, source.id, appEnd, queueAt);
		const slot = this.slot(source);
		if (slot < 0) return observe?.blocked?.(r.id, queueAt, source.id);

		const worker = this.fleet[slot];
		const batch = this.counts.get(worker)! >= 2;
		const prefill = (archive ? 300 : 80) + (batch ? 100 : 0);
		const period = batch ? 7 : 12;
		const start = this.lanes.reserve(slot, queueAt, hop + prefill + output * period);
		const prefillEnd = start + hop + prefill;
		const stream = new InferenceStream(prefillEnd, period, output, duration);
		this.busyWindows.push({ start: start + hop, prompt: archive ? 1200 : 100, stream });
		t.stay(packet, source.id, queueAt, queueAt, start);
		t.leg(packet, source.id, worker, start, start + hop);
		t.stay(packet, worker, start + hop, start + hop, stream.lastSent);
		// Journal the bounds of the reply. Intermediate tokens use the same
		// measured cadence without a traffic entry or clock event per token.
		if (stream.firstSent < duration)
			t.leg(packet, fiber, worker, stream.firstSent, stream.firstReceived, true);
		if (stream.count > 1 && stream.lastSent < duration)
			t.leg(packet, fiber, worker, stream.lastSent, stream.lastReceived, true);
		observe?.reserved(r.id, source.id, worker, start, prefillEnd, stream.lastSent, this.localSlots[slot], stream);

		const first = stream.firstReceived - r.start;
		if (!archive) this.engine.schedule(stream.firstReceived, { token: first });
		r.label = archive ? 'Archive' : 'Chat';
		r.end = stream.lastReceived;
		r.detail = 'First +' + first + ' ms';
		this.engine.schedule(r.end, { result: r });
	}
	private search(r: Result, packet: Packet, key: number) {
		const { cache, index, change, read, checkHits, route, observe } = this.plan;
		const [fiber, app, target] = route;
		const t = this.traffic;
		const modules = this.modules;
		const localWork: ModuleInterval[] | undefined = modules ? [] : undefined;
		const restricted = (at: number) => !!change && key === change.revoked && at >= change.at;
		const sample = (at: number, resume: () => void) => this.engine.schedule(at, { resume }, 'sample');
		let revoked = restricted(r.start);
		const blocked = () => read === 'deny' || (revoked && read === 'member');
		let appEnd = r.start + hop;
		let probe: SearchVisit | undefined;
		let hit: StoredAnswer | undefined;
		let checkedRevision: number | undefined;

		const resolve = (timing: SearchTiming, denied: boolean) => {
			const m = this.readings;
			const current = checkedRevision ?? this.sourceRevision(key);
			const version = hit?.version ?? (key === change?.edited && index ? this.indexed : current);
			r.end = timing.end;
			if (timing.source) {
				m.Tokens += 400;
				if (cache) r.generated = { key, version, current };
			}
			observe?.lookup(r.id, revoked, denied, !!hit, version, current, r.end, hit, timing);
			if (revoked && !denied) m['Private passages']++;
			if (!denied && version !== current) m['Stale citations']++;
			r.correct = revoked ? denied : !denied && version === current;
			if (r.correct) m['Correct decisions (%)'] = round((++this.hits * 100) / this.plan.requests.length);
			r.detail = denied
				? 'Denied'
				: revoked
					? 'Private draft'
					: (hit ? 'Cache' : index ? 'Index' : 'Scan') + ' v' + version;
			this.engine.schedule(r.end, { result: r });
		};
		const respond = () => {
			const denied = blocked() && (checkHits || !hit);
			const ready = Math.max(appEnd, probe?.returned ?? 0);
			const source = denied || hit ? undefined : visit(ready, index ? 320 : 900);
			const reply = source?.returned ?? ready;
			const timing = { appEnd, localWork, cache: probe, source, reply, end: reply + hop };
			if (modules) {
				if (source) t.visit(packet, app, index ?? target, source.depart, source.finish - source.start);
				t.leg(packet, fiber, app, reply, timing.end, true);
			} else {
				// Keep the installed equipment simulator's one-way traffic journal.
				const sourceAt = source?.start ?? timing.end;
				if (cache && probe) {
					t.leg(packet, app, cache, r.end, r.end + hop);
					t.stay(packet, cache, r.end + hop, r.end + hop, sourceAt);
				}
				if (source && index) {
					t.leg(packet, app, index, sourceAt, sourceAt + hop);
					t.stay(packet, index, sourceAt + hop, sourceAt + hop, timing.end);
				}
				t.stay(packet, target, r.end, r.end, r.end + (index || hit ? 0 : 900));
			}
			if (source) sample(source.start, () => resolve(timing, denied));
			else resolve(timing, denied);
		};

		// Only reserve the common prefix before the probe. Later stages
		// compete for their CPUs when the real miss returns to the host.
		const lookupAnswer = (server: string) => {
			const remote = visit(appEnd, answerLookupMs);
			probe = remote;
			if (modules) t.visit(packet, app, server, appEnd, remote.finish - remote.start);
			sample(remote.start, () => {
				hit = lookup(this.answers, key, remote.start);
				// An answer already on the return fiber survives a purge.
				if (hit) checkedRevision = this.sourceRevision(key);
				if (modules) sample(remote.returned, () => next(remote.returned));
				else respond();
			});
		};
		const next = (arrival: number) => {
			if (!modules || !localWork) return respond();
			const { program, line } = modules;
			const path = hit ? program.hit : blocked() ? program.refusal : program.miss;
			const stop = path[localWork.length];
			if (!stop) return respond();
			const step = line.reserveStage(stop.cpu, arrival);
			localWork.push(step);
			appEnd = step.end;
			t.stay(packet, app, arrival, step.start, step.end);
			if (stop.check) sample(step.start, () => (revoked = restricted(step.start)));
			if (stop.probe && cache) lookupAnswer(cache);
			else sample(step.end, () => next(step.end));
		};
		if (modules) return next(appEnd);

		// Fixed-service APIs include the lookup allowance on an early refusal.
		appEnd += 40;
		t.stay(packet, app, r.start + hop, r.start + hop, appEnd);
		t.leg(packet, app, target, appEnd, appEnd + hop);
		if (cache && !(blocked() && checkHits)) return lookupAnswer(cache);
		if (cache) appEnd += answerLookupMs;
		respond();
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
				let busy = 0, prompts = 0, output = 0, decodeMs = 0;
				for (const { start, prompt, stream } of this.busyWindows) {
					busy += Math.max(0, Math.min(stream.lastSent, now) - start);
					// GPU accounting covers completed work before the sample time,
					// even when its last token is still in flight to the client.
					if (now <= stream.firstSent - stream.period) continue;
					prompts += prompt;
					const sent = stream.sentBefore(now);
					output += sent;
					decodeMs += sent * stream.period;
				}
				return {
					...common,
					Tokens: prompts + output,
					Chats: m.Chats,
					Summaries: m.Summaries,
					'First token p95 (ms)': m['First token p95 (ms)'],
					'Decode tokens/s': decodeMs ? round((output * 1000) / decodeMs) : 0,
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
