import { Engine } from '../game/engine/engine';
import { Reservations } from '../game/resources/reservations';
import { fill, lookup } from '../game/resources/cache';
import { defaultCachePolicy } from '../factory/cache-policy';
import type { FloorState } from '../factory/floor-state';

export type Work = 'search' | 'inference';
interface Source {
	id: string;
	lane: string;
	workers: string[];
}
// Optional observations carry the actual reservation and lookup result to replay.
// A reservation may extend past close. Only the finish callback confirms delivery.
export interface WorkObserver {
	arrive(id: number, at: number): void;
	lookup(id: number, revoked: boolean, denied: boolean, cached: boolean, revision: number, current: number, end: number): void;
	reserved(id: number, queue: string, worker: string, start: number, first: number, end: number): void;
	finish(id: number, end: number): void;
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

	private readonly busyWindows: { start: number; end: number }[] = [];
	private outputTokens = 0;
	private decodeMs = 0;
	private hits = 0;
	private readonly answers = new Map<number, { expires: number; version: number }>();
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
					if (plan.invalidate) this.answers.delete(change.edited);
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
		for (let i = 0; i < plan.requests.length; i++)
			this.engine.schedule(plan.requests[i].at + Math.floor(this.engine.random() * plan.jitter), { request: i });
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
	private finish(r: Result) {
		this.plan.observe?.finish(r.id, r.end);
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
		t.leg(packet, fiber, app, at, at + 4);
		t.stay(packet, app, at + 4, at + 4, at + 44);
		const { archive, output, label, key } = this.plan.requests[i];
		const input = kind === 'inference' ? this.source(!archive)?.id : target;
		if (!input) return;
		t.leg(packet, app, input, at + 44, at + 48);
		const r: Result = { id: i, start: at, end: at + 48, first: 0, label: '', detail: '', correct: true };
		if (kind === 'search') {
			const revoked = !!change && key === change.revoked && at > change.at;
			const { cache, index, ttl } = this.plan;
			const copy = cache ? lookup(this.answers, key, at) : undefined;
			const cached = !!copy;
			const check = !cached || this.plan.checkHits;
			const deny = check && (this.plan.read === 'deny' || (revoked && this.plan.read === 'member'));
			r.label = label;
			if (cache) {
				t.leg(packet, app, cache, r.end, r.end + 4);
				t.stay(packet, cache, r.end + 4, r.end + 4, r.end + 12);
				r.end += 12;
			}
			const current = key === change?.edited ? this.version : 1;
			const version = cached ? copy.version : key === change?.edited && index ? this.indexed : current;
			if (!deny && !cached) {
				if (index) {
					t.leg(packet, app, index, r.end, r.end + 4);
					t.stay(packet, index, r.end + 4, r.end + 4, r.end + 320);
				}
				r.end += index ? 320 : 900;
				m.Tokens += 400;
				if (cache) fill(this.answers, key, { expires: r.end + ttl, version }, at, defaultCachePolicy.entries);
			}
			this.plan.observe?.lookup(i, revoked, deny, cached, version, current, r.end);
			if (revoked && !deny) m['Private passages']++;
			if (!deny && version !== current) m['Stale citations']++;
			r.correct = revoked ? deny : !deny && version === current;
			if (r.correct) m['Correct decisions (%)'] = round((++this.hits * 100) / this.plan.requests.length);
			r.detail = deny
				? 'Denied'
				: revoked
					? 'Private draft'
					: (cached ? 'Cache' : index ? 'Index' : 'Scan') + ' v' + version;
			t.stay(packet, target, at + 48, at + 48, at + 48 + (index || cached ? 0 : 900));
		} else {
			const source = this.source(!archive);
			if (!source) return;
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
