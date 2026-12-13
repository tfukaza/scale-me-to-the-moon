import { Engine } from '../game/engine/engine';
import { Log, logPartitions as partitions } from '../game/resources/log';
import { messageHopMs, type Packet } from '../game/traffic';
export interface Activity {
	id: number;
	user: number;
	at: number;
}

type Consistency = 'ONE' | 'QUORUM';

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
	/** Told each time a replica stores an event: at once for a write it takes, later for one it missed. */
	onStore?: (replica: number, event: Activity) => void;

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
		this.onStore?.(this.replicas.indexOf(replica), event);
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

/** How long each machine holds a message in the packet record. The model itself decides a second at a time. */
const handleMs = 6;

/**
 * Activity events on their way to the history. The model decides a second at a time; its packet record spreads
 * that second's events, deliveries and copies over the second, each on the machines it really passes:
 * `clients` → `api` → `kafka` → `history` and `analytics`, and `history` → `cassandra-1`…`3`. Without the log the
 * API writes to `history` and `analytics` itself.
 */
export class ActivityTrial {
	readonly log: Log<Activity>;
	readonly store = new HistoryStore();
	readonly history = new Set<number>();
	readonly analytics = new Set<number>();
	/**
	 * The trial's clock. Each second opens with one round: replicas catch up, the log expires old records, the
	 * second's events are produced, the consumer groups poll and a reader probes the history.
	 */
	private readonly engine = new Engine<never>({
		open: second => {
			this.processEvents(second);
			return undefined;
		},
		close() {},
		handle() {},
	}, 7143, { durationMs: 60_000 });
	get time() { return this.engine.now / 1000; }
	get traffic() { return this.engine.traffic; }
	/** When the write under way reaches the history writer, for the record of the copies it makes. */
	private writeAt = 0;
	/** Ids for what is not a visitor's own request: a delivery from the log, a copy to a replica. */
	private nextMessage = -1;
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
	constructor(readonly policy: ActivityPolicy, retention = 20) {
		this.log = new Log<Activity>(retention);
		this.store.onStore = (replica, event) => {
			const to = 'cassandra-' + (replica + 1), arrives = this.writeAt + messageHopMs;
			const copy: Packet = { id: this.nextMessage--, kind: 'background', key: event.id };
			this.traffic.leg(copy, 'history', to, this.writeAt, arrives);
			this.traffic.stay(copy, to, arrives, arrives, arrives + handleMs);
		};
	}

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

	/** Plays the next second. */
	tick() { if (!this.done) this.engine.advanceTo(this.engine.now + 1000); }

	testTraffic(count: 1 | 5) {
		const test = new ActivityTrial(this.policy);
		test.processEvents(0,count);
		return [test.accepted + '/' + count + ' accepted · ' + test.history.size + ' visible in history'];
	}
	private processEvents(now: number, volume = now >= 8 && now < 22 ? 12 : now >= 42 ? 0 : 4) {
		const traffic = this.traffic, base = now * 1000, direct = this.policy.pipeline === 'direct';
		/** When the second's `index`th event leaves its visitor, and when it has reached the log. */
		const sentAt = (index: number) => base + Math.floor(1000 * index / volume);
		const loggedAt = (index: number) => sentAt(index) + 2 * messageHopMs + handleMs;
		const first = this.offered + 1;
		// Replicas that were away take the writes they missed as the second opens.
		this.writeAt = base;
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
			// The event's copies leave the history writer once it has handled the write.
			this.writeAt = loggedAt(i) + handleMs;
			const accepted = direct ? persist(event) : this.log.append(event, event.user);
			// The visitor's request goes to the API and on to the log or the writer; a refused one ends there.
			traffic.trip({ id, kind: 'edit', key: event.user }, direct ? directPath : logPath, sentAt(i), handleMs, !accepted);
			if (accepted) {
				produced++;
				if (direct) {
					saved++;
					counted++;
					this.analytics.add(id);
					this.deliver('api', 'analytics', event, loggedAt(i) - messageHopMs, true);
				}
			}
		}
		this.accepted += produced;
		if (this.policy.pipeline === 'log') {
			// A consumer group's deliveries are spread over the second. One for an event of this second follows it.
			const due = (event: Activity, turn: number, budget: number) => Math.max(base + Math.floor(1000 * turn / budget),
				event.at === now && event.id >= first ? loggedAt(event.id - first) + handleMs : base);
			const historyBudget = Math.min(this.policy.workers * 4, this.activeConsumers * 8);
			let turn = 0;
			if (!this.pausedHistory) saved = this.log.consume('history', historyBudget, event => {
				const at = due(event, turn++, historyBudget);
				this.writeAt = at + messageHopMs + handleMs;
				const stored = persist(event);
				this.deliver('kafka', 'history', event, at, stored);
				return stored;
			});
			turn = 0;
			counted = this.log.consume('analytics', 16, event => {
				this.analytics.add(event.id);
				this.deliver('kafka', 'analytics', event, due(event, turn++, 16), true);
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
	/** One event handed from `from` to a consumer at `at`. A consumer that cannot store it turns it back. */
	private deliver(from: string, to: string, event: Activity, at: number, taken: boolean) {
		const message: Packet = { id: this.nextMessage--, kind: 'job', key: event.id }, arrives = at + messageHopMs;
		this.traffic.leg(message, from, to, at, arrives);
		this.traffic.stay(message, to, arrives, arrives, taken ? arrives + handleMs : arrives, taken ? undefined : rejected);
	}
}
const logPath = ['clients', 'api', 'kafka'], directPath = ['clients', 'api', 'history'];
const rejected = { rejected: true };
