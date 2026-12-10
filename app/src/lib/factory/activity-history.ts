import { IntervalSystems } from '../game/runtime';
export interface Activity {
	id: number;
	user: number;
	at: number;
}

export type ConsumerGroup = 'history' | 'analytics';
type Consistency = 'ONE' | 'QUORUM';
const groups = ['history', 'analytics'] as const;
const partitions = 2;
const maxRecords = 96;

interface Partition {
	first: number;
	records: Activity[];
}

export class ActivityLog {
	private readonly logs: Partition[] = Array.from({ length: partitions }, () => ({ first: 0, records: [] }));
	private readonly consumers = {
		history: { offsets: [0, 0], consumed: [0, 0], skipped: 0, next: 0 },
		analytics: { offsets: [0, 0], consumed: [0, 0], skipped: 0, next: 0 },
	};
	online = true;

	constructor(private readonly retention = 20) {}

	expire(now: number, onExpire?: (event: Activity) => void) {
		for (const log of this.logs) {
			let expired = 0;
			while (log.records[expired]?.at <= now - this.retention) {
				onExpire?.(log.records[expired]);
				expired++;
			}
			if (expired) {
				log.records.splice(0, expired);
				log.first += expired;
			}
		}
	}

	append(event: Activity, key = event.user) {
		if (!this.online) return false;
		const log = this.logs[key % partitions];
		log.records.push(event);
		if (log.records.length > maxRecords) {
			log.records.shift();
			log.first++;
		}
		return true;
	}

	consume(group: ConsumerGroup, budget: number, accept: (event: Activity) => boolean) {
		if (!this.online) return 0;
		const consumer = this.consumers[group];
		let consumed = 0;
		let idle = 0;
		while (consumed < budget && idle < partitions) {
			const index = consumer.next++ % partitions;
			const log = this.logs[index];
			if (consumer.offsets[index] < log.first) {
				consumer.skipped += Math.max(0, log.first - Math.max(consumer.offsets[index], consumer.consumed[index]));
				consumer.offsets[index] = log.first;
			}
			const event = log.records[consumer.offsets[index] - log.first];
			if (!event || !accept(event)) {
				idle++;
				continue;
			}
			idle = 0;
			consumer.offsets[index]++;
			consumer.consumed[index] = Math.max(consumer.consumed[index], consumer.offsets[index]);
			consumed++;
		}
		return consumed;
	}

	replay(group: ConsumerGroup) {
		const consumer = this.consumers[group];
		for (const [i, log] of this.logs.entries()) {
			consumer.skipped += Math.max(0, log.first - Math.max(consumer.offsets[i], consumer.consumed[i]));
			consumer.offsets[i] = log.first;
		}
	}

	retainedIds() { return this.logs.flatMap(log => log.records.map(event => event.id)); }

	snapshot() {
		return {
			retained: this.logs.reduce((count, log) => count + log.records.length, 0),
			partitions: this.logs.map(log => ({ first: log.first, end: log.first + log.records.length })),
			groups: groups.map(group => {
				const { offsets, skipped } = this.consumers[group];
				const lag = this.logs.reduce((count, log, i) => count + log.first + log.records.length - offsets[i], 0);
				return { group, offsets: [...offsets], lag, skipped };
			}),
		};
	}
}

interface Replica {
	applied: number;
	rows: Map<number, Activity[]>;
	pending: Map<number, { event: Activity; due: number }>;
	downUntil: number;
}

export class HistoryStore {
	private readonly replicas: Replica[] = Array.from({ length: 3 }, () => ({
		rows: new Map(), pending: new Map(), downUntil: 0, applied: 0,
	}));
	private readonly acknowledged = new Map<number, number[]>();

	clearProjection() {
		this.acknowledged.clear();
		for (const replica of this.replicas) {
			replica.rows.clear();
			replica.pending.clear();
		}
	}

	private store(replica: Replica, event: Activity) {
		replica.pending.delete(event.id);
		const rows = replica.rows.get(event.user) ?? [];
		if (rows.some(row => row.id === event.id)) return;
		rows.push(event);
		rows.sort((a, b) => b.id - a.id);
		if (rows.length > 32) rows.pop();
		replica.rows.set(event.user, rows);
		replica.applied++;
	}

	write(event: Activity, consistency: Consistency, now: number) {
		const needed = consistency === 'ONE' ? 1 : 2;
		if (this.replicas.filter(replica => replica.downUntil <= now).length < needed) return false;
		let written = 0;
		for (const replica of this.replicas) {
			if (replica.downUntil <= now && written < needed) {
				this.store(replica, event);
				written++;
			} else if (!replica.rows.get(event.user)?.some(row => row.id === event.id)) {
				const due = Math.max(now + 3, replica.downUntil + 2);
				if (!replica.pending.has(event.id)) replica.pending.set(event.id, { event, due });
			}
		}
		const acknowledged = this.acknowledged.get(event.user) ?? [];
		if (!acknowledged.includes(event.id)) {
			acknowledged.push(event.id);
			acknowledged.sort((a, b) => b - a);
			if (acknowledged.length > 8) acknowledged.pop();
			this.acknowledged.set(event.user, acknowledged);
		}
		return true;
	}

	read(user: number, consistency: Consistency, now: number) {
		const order = [1, 0, 2];
		const offset = Math.floor(now / 2);
		const selected: number[] = [];
		const needed = consistency === 'ONE' ? 1 : 2;
		for (let i = 0; i < order.length && selected.length < needed; i++) {
			const index = order[(i + offset) % order.length];
			if (this.replicas[index].downUntil <= now) selected.push(index);
		}
		if (selected.length < needed) return null;
		const rows = new Map<number, Activity>();
		for (const index of selected)
			for (const row of this.replicas[index].rows.get(user) ?? []) rows.set(row.id, row);
		const recent = [...rows.values()].sort((a, b) => b.id - a.id).slice(0, 8);
		const expected = this.acknowledged.get(user) ?? [];
		const returned = new Set(recent.map(row => row.id));
		const missing = expected.filter(id => !returned.has(id));
		return {
			missing,
			complete: !missing.length,
			replicas: selected.map(index => index + 1),
			recent,
			stale: (recent[0]?.id ?? 0) < (expected[0] ?? 0),
		};
	}

	isolate(now: number) {
		this.replicas[1].downUntil = this.replicas[2].downUntil = now + 10;
	}

	tick(now: number) {
		for (const replica of this.replicas) {
			replica.applied = 0;
			if (replica.downUntil > now) continue;
			for (const { event, due } of replica.pending.values())
				if (due <= now) this.store(replica, event);
		}
	}

	snapshot(now: number, user: number) {
		return this.replicas.map(replica => ({
			online: replica.downUntil <= now, pending: replica.pending.size, applied: replica.applied,
			latest: replica.rows.get(user)?.[0]?.id ?? 0,
		}));
	}
}

export interface ActivityPolicy {
	pipeline: 'direct' | 'log';
	read: Consistency;
	write: Consistency;
	workers: number;
	consumers?: number;
}

export class ActivityTrial {
	readonly log: ActivityLog;
	readonly store = new HistoryStore();
	readonly history = new Set<number>();
	readonly analytics = new Set<number>();
	private readonly clock = new IntervalSystems(1000);
	get time() { return this.clock.time; }
	offered = 0;
	accepted = 0;
	replayed = 0;
	incomplete = 0;
	private rebuildTarget = new Set<number>();
	rebuilt = 0;
	stale = 0;
	unavailable = 0;
	user = 1;
	pausedHistory = false;
	last = { produced: 0, saved: 0, counted: 0 };
	constructor(readonly policy: ActivityPolicy, retention = 20) { this.log = new ActivityLog(retention); this.clock.install(now => this.processEvents(now)); }

	get done() { return this.time >= 60; }
	get activeConsumers() { return Math.min(partitions, this.policy.consumers ?? partitions); }

	rebuild(rewind: boolean) {
		this.store.clearProjection();
		this.history.clear();
		this.rebuildTarget = new Set(this.log.retainedIds());
		this.rebuilt = 0;
		if (rewind) this.log.replay('history');
	}

	probe() {
		return this.store.read(this.user, this.policy.read, this.time);
	}

	tick() { if (!this.done) this.clock.advance(1); }

	testTraffic(count: 1 | 5) {
		const test = new ActivityTrial(this.policy);
		test.processEvents(0,count);
		return [test.accepted + '/' + count + ' accepted · ' + test.history.size + ' visible in history'];
	}
	private processEvents(now: number, volume = now >= 8 && now < 22 ? 12 : now >= 42 ? 0 : 4) {
		this.store.tick(now);
		this.log.expire(now);
		const persist = (event: Activity) => {
			if (!this.store.write(event, this.policy.write, now)) return false;
			if (this.history.has(event.id)) this.replayed++;
			this.history.add(event.id);
			if (this.rebuildTarget.delete(event.id)) this.rebuilt++;
			return true;
		};
		let produced = 0;
		let saved = 0;
		let counted = 0;
		for (let i = 0; i < volume; i++) {
			const id = ++this.offered;
			const event: Activity = { id, user: ((id - 1) % 4) + 1, at: now };
			if (this.policy.pipeline === 'log' ? this.log.append(event) : persist(event)) {
				produced++;
				if (this.policy.pipeline === 'direct') {
					saved++;
					counted++;
					this.analytics.add(id);
				}
			}
		}
		this.accepted += produced;
		if (this.policy.pipeline === 'log') {
			if (!this.pausedHistory) saved = this.log.consume('history', Math.min(this.policy.workers * 4, this.activeConsumers * 8), persist);
			counted = this.log.consume('analytics', 16, event => {
				this.analytics.add(event.id);
				return true;
			});
		}
		const read = this.probe();
		if (!read) this.unavailable++;
		else {
			if (read.stale) this.stale++;
			if (!read.complete) this.incomplete++;
		}
		this.last = { produced, saved, counted };
	}
}
