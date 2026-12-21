import { missedDeadline } from '../resources/deadline';
import type { RequestClass, Trace } from '../service/workload';

/** The live readings a level can promise. Each is measured the same way on every level. */
export const meterInfo = {
	uptime: { label: 'Uptime', unit: '%' },
	satisfaction: { label: 'Satisfaction', unit: '' },
	balance: { label: 'Balance', unit: '$' },
	revenueRate: { label: 'Revenue', unit: '$/s' },
	rentRate: { label: 'Rent', unit: '$/s' },
	profitRate: { label: 'Profit', unit: '$/s' },
	p95: { label: 'p95 reply', unit: 'ms' },
	failed: { label: 'Failed', unit: '' },
	stale: { label: 'Stale replies', unit: '' },
	wrong: { label: 'Wrong replies', unit: '' },
	costRate: { label: 'Lease', unit: '$/hr' },
	backlog: { label: 'Jobs waiting', unit: '' },
	lag: { label: 'Oldest waiting work', unit: 'ms' },
	deadLetters: { label: 'Dead letters', unit: '' },
} as const;
export type MeterId = keyof typeof meterInfo;
export const meterIds = Object.keys(meterInfo) as MeterId[];

/** Money on a level. Rent follows the floor's lease, charged per simulated second. */
export interface Economy {
	readonly startCash: number;
	/** Paid for each reply that keeps its promise. */
	readonly pricePerReply: number;
	/** Turns the floor's lease ($/hr) into rent per simulated second. */
	readonly rentScale: number;
}

/** How the meters read the service. Defaults suit every level; a level may set its own as data. */
export interface MeterProfile {
	/** The trailing window rate meters (uptime, p95, failed, stale, revenue) read, in simulated ms. */
	readonly windowMs?: number;
	/** Satisfaction reports the least happy customer group, or the average of all of them. */
	readonly satisfaction?: 'lowest' | 'average';
}

/** How fast a group's mood follows what it got: it sours faster than it recovers. */
const moodDrop = 0.12, moodRise = 0.04, moodStart = 80;
const defaultWindowMs = 100;
/** Reply times kept per sample for the percentile, so a flood never grows the record without bound. */
const latencyCap = 512;
/** Distinct reasons for a broken promise kept per sample. */
const reasonCap = 6;
const lateReason = 'Answered too late.', staleReason = 'The reply was older than what was saved.';

interface Bucket {
	resolved: number;
	onTime: number;
	failed: number;
	stale: number;
	wrong: number;
	/** Why promises broke in this sample: per request class and reason, how many. Keyed by class index and reason. */
	reasons: Record<string, number>;
	revenue: number;
	rent: number;
	/** Jobs a queue set aside for good. */
	dead: number;
	latencies: number[];
}
const bucket = (): Bucket => ({ resolved: 0, onTime: 0, failed: 0, stale: 0, wrong: 0, reasons: {}, revenue: 0, rent: 0, dead: 0, latencies: [] });
function clear(b: Bucket) {
	b.resolved = b.onTime = b.failed = b.stale = b.wrong = b.revenue = b.rent = b.dead = 0;
	b.reasons = {};
	b.latencies.length = 0;
}

/** Whether a finished request kept its promise: it succeeded, was fresh, was what its customer asked for, and replied in time. */
export function keptPromise(t: Trace, promiseMs: number) {
	return !!t.ok && !t.stale && !t.wrong && !missedDeadline(t.start + t.ms, t.start + promiseMs);
}

/** One reason promises broke in the window: which requests, why, and how many. */
export interface Problem {
	readonly label: string;
	readonly reason: string;
	readonly count: number;
}

export interface MeterSave {
	next: number;
	buckets: Bucket[];
	moods: number[];
	groupOutcomes: [number, number][];
	balance: number;
	seen: boolean;
	values: Partial<Record<MeterId, number | null>>;
}

/**
 * The service's live readings. The model reports each finished request and closes a sample every `sampleMs`;
 * readings change only when a sample closes, so they are the same whatever the frame rate or speed.
 */
export class Meters {
	private readonly windowSamples: number;
	private buckets: Bucket[];
	private next = 0;
	/** Mood per request class, from 0 to 100. */
	private moods: number[];
	/** Per class, what it got in the sample under way: kept promises and resolved requests. */
	private groupOutcomes: [number, number][];
	private readonly classIndex = new Map<string, number>();
	balance: number;
	/** Whether any request has finished yet. Before one has, uptime and satisfaction have nothing to say. */
	private seen = false;
	private values: Partial<Record<MeterId, number | null>> = {};
	private readonly sorted: number[] = [];

	constructor(private readonly classes: readonly RequestClass[], readonly sampleMs: number,
		private readonly profile: MeterProfile = {}, readonly economy?: Economy) {
		this.windowSamples = Math.max(1, Math.round((profile.windowMs ?? defaultWindowMs) / sampleMs));
		this.buckets = Array.from({ length: this.windowSamples }, bucket);
		this.moods = classes.map(() => moodStart);
		this.groupOutcomes = classes.map(() => [0, 0]);
		classes.forEach((c, i) => this.classIndex.set(c.id, i));
		this.balance = economy?.startCash ?? 0;
		this.read(0);
	}

	/** A request finished. */
	observe(t: Trace) {
		const ci = t.cls === undefined ? -1 : this.classIndex.get(t.cls) ?? -1;
		if (ci < 0) return;
		const b = this.buckets[this.next];
		const kept = keptPromise(t, this.classes[ci].promiseMs);
		this.seen = true;
		b.resolved++;
		if (kept) {
			b.onTime++;
			if (this.economy) b.revenue += this.economy.pricePerReply;
		}
		if (!t.ok) b.failed++;
		else if (b.latencies.length < latencyCap) b.latencies.push(t.ms);
		if (t.stale) b.stale++;
		if (t.wrong) b.wrong++;
		if (!kept) {
			const key = ci + '|' + (t.failure ?? t.wrong ?? (t.stale ? staleReason : lateReason));
			if (key in b.reasons) b.reasons[key]++;
			else if (Object.keys(b.reasons).length < reasonCap) b.reasons[key] = 1;
		}
		const outcome = this.groupOutcomes[ci];
		outcome[0] += kept ? 1 : 0;
		outcome[1]++;
	}

	/**
	 * Closes the sample under way. `leasePerHour` is what the floor costs now. `work` is what waits behind the
	 * replies: the jobs in its queues, how long the oldest job or uncounted view has waited, and the jobs its queues
	 * gave up on during the sample.
	 */
	close(leasePerHour: number, work: { readonly backlog: number; readonly lag: number; readonly dead: number } = { backlog: 0, lag: 0, dead: 0 }) {
		const b = this.buckets[this.next];
		b.dead = work.dead;
		if (this.economy) b.rent = leasePerHour * this.economy.rentScale * this.sampleMs / 1000;
		this.balance += b.revenue - b.rent;
		for (let i = 0; i < this.moods.length; i++) {
			const [kept, resolved] = this.groupOutcomes[i];
			if (!resolved) continue;
			const target = 100 * kept / resolved, mood = this.moods[i];
			this.moods[i] = mood + (target - mood) * (target < mood ? moodDrop : moodRise);
			this.groupOutcomes[i][0] = this.groupOutcomes[i][1] = 0;
		}
		this.read(leasePerHour);
		this.values.backlog = work.backlog;
		this.values.lag = work.lag;
		this.next = (this.next + 1) % this.windowSamples;
		clear(this.buckets[this.next]);
	}

	private read(leasePerHour: number) {
		let resolved = 0, onTime = 0, failed = 0, stale = 0, wrong = 0, revenue = 0, rent = 0, dead = 0;
		const sorted = this.sorted;
		sorted.length = 0;
		for (const b of this.buckets) {
			resolved += b.resolved; onTime += b.onTime; failed += b.failed; stale += b.stale; wrong += b.wrong ?? 0;
			revenue += b.revenue; rent += b.rent; dead += b.dead ?? 0;
			for (const ms of b.latencies) sorted.push(ms);
		}
		sorted.sort((a, b) => a - b);
		const seconds = this.windowSamples * this.sampleMs / 1000;
		const v = this.values;
		// An empty window keeps the last reading: a quiet moment is neither an outage nor a recovery.
		if (resolved) v.uptime = 100 * onTime / resolved;
		else if (!this.seen) v.uptime = null;
		v.satisfaction = this.seen ? this.satisfaction() : null;
		v.p95 = sorted.length ? sorted[Math.ceil(sorted.length * 0.95) - 1] : (v.p95 ?? null);
		v.failed = failed;
		v.stale = stale;
		v.wrong = wrong;
		v.deadLetters = dead;
		v.balance = this.economy ? this.balance : null;
		v.revenueRate = this.economy ? revenue / seconds : null;
		v.rentRate = this.economy ? rent / seconds : null;
		v.profitRate = this.economy ? (revenue - rent) / seconds : null;
		v.costRate = leasePerHour;
	}
	private satisfaction() {
		if (!this.moods.length) return null;
		if (this.profile.satisfaction === 'average') return this.moods.reduce((a, b) => a + b, 0) / this.moods.length;
		return Math.min(...this.moods);
	}

	/** The reading of meter `id` at the last closed sample, or null while it has nothing to read. */
	value(id: MeterId): number | null {
		return this.values[id] ?? null;
	}
	/** Why promises broke in the window, commonest first, at most `limit` reasons. */
	problems(limit = 3): Problem[] {
		const total = new Map<string, number>();
		for (const b of this.buckets)
			for (const key in b.reasons) total.set(key, (total.get(key) ?? 0) + b.reasons[key]);
		return [...total].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, limit).map(([key, count]) => {
			const cut = key.indexOf('|'), c = this.classes[Number(key.slice(0, cut))];
			return { label: c.endpoint ?? c.label, reason: key.slice(cut + 1), count };
		});
	}
	/** Mood per request class, for the customers window. */
	groups() {
		return this.classes.map((c, i) => ({ id: c.id, label: c.label, mood: this.moods[i] }));
	}

	save(): MeterSave {
		return structuredClone({ next: this.next, buckets: this.buckets, moods: this.moods, groupOutcomes: this.groupOutcomes,
			balance: this.balance, seen: this.seen, values: this.values });
	}
	restore(s: MeterSave) {
		if (s.buckets.length !== this.windowSamples || s.moods.length !== this.moods.length) throw new Error('Invalid saved meters');
		const c = structuredClone(s);
		this.next = c.next; this.buckets = c.buckets; this.moods = c.moods; this.groupOutcomes = c.groupOutcomes;
		this.balance = c.balance; this.seen = c.seen; this.values = c.values;
	}
}
