import { IntervalSystems } from '../game/runtime';
import { messageHopMs, Traffic, type PacketKind, type TrafficView } from '../game/traffic';
import { CustomerMonitor } from './monitor';
import { reserveConnection, beginPoolSecond, newPool } from './database-pool';
import { machines } from './topology';
import { recordTiming, type TimingHistogram } from './scorecard';

export type Contract = 'feature' | 'lease' | 'readers' | 'editors';
export const contracts = {
	feature: {
		name: 'Front-page feature',
		brief: 'A publisher links to your blog at 12s. A second feature follows at 42s.',
		budget: 34,
	},
	lease: {
		name: 'The hosting bill',
		brief: 'The publisher returns with the same crowd and a tighter hosting allowance.',
		budget: 17.8,
	},
	readers: {
		name: 'The old headline',
		brief:
			'Readers open a featured story while its author changes the headline. Deliver the author’s latest edit.',
		budget: 96,
	},
	editors: {
		name: 'The editing rush',
		brief: 'Editors now generate four out of five requests. Keep the publishing desk on time.',
		budget: 96,
	},
} as const;
export const duration = 60;
export const maxScalingSlots = 6;
type Phase = 'starting' | 'ready' | 'draining';
interface Copy {
	id: number;
	slot: number;
	phase: Phase;
	until: number;
	freeAt: number;
	queueOverloaded: boolean;
	finishedAt: number;
	requests: number;
	pendingOnTime: number;
	replies: number;
	pendingReplies: number;
	pendingTimings: number[];
	pool: ReturnType<typeof newPool>;
	revision: number;
	passesReadiness: boolean;
}
export interface GroupPolicy {
	columns: number;
	rows: number;
	minimum: number;
	maximum: number;
	auto: boolean;
}
export interface ScalingPolicy {
	app: GroupPolicy;
	replica: GroupPolicy;
	committed: number;
	primaryLevel: number;
	readRoute: 'primary' | 'public' | 'all';
}
export const hasDatabaseChallenge = (contract: Contract) =>
	contract === 'readers' || contract === 'editors';
export function initialPolicy(contract: Contract): ScalingPolicy {
	const apps = hasDatabaseChallenge(contract) ? 3 : 1;
	return {
		app: { columns: 1, rows: apps, minimum: apps, maximum: apps, auto: false },
		replica: { columns: 0, rows: 0, minimum: 0, maximum: 0, auto: true },
		committed: 0,
		primaryLevel: 1,
		readRoute: 'primary',
	};
}

class CopyGroup {
	readonly copies: Copy[] = [];
	private busy = 0;
	private quiet = 0;
	private cursor = 0;
	private nextId = 0;
	private readonly slots = new Set<number>();
	desired: number;
	revision = 1;
	private healthyRevision = 1;
	private rolloutHealthy = true;
	constructor(
		readonly policy: GroupPolicy,
		private readonly startup: number,
		private readonly noun: string,
		prewarmed = true,
	) {
		this.desired = policy.minimum;
		for (let i = 0; i < policy.minimum; i++) this.add(0, prewarmed);
	}
	add(now: number, warm = false, revision = this.healthyRevision, passesReadiness = true, surge = false) {
		if (this.copies.length >= this.policy.maximum + Number(surge)) return false;
		let slot = 0;
		while (this.slots.has(slot)) slot++;
		this.slots.add(slot);
		this.copies.push({
			id: ++this.nextId, slot,
			phase: warm ? 'ready' : 'starting',
			until: now + this.startup,
			freeAt: 0,
			queueOverloaded: false,
			finishedAt: 0,
			requests: 0,
			pendingOnTime: 0,
			replies: 0, pendingReplies: 0,
			pendingTimings: [],
			pool: newPool(),
			revision,
			passesReadiness,
		});
		return true;
	}
	crash(now: number, id?: number) {
		const index = this.copies.findIndex(c => c.phase === 'ready' && (id === undefined || c.id === id));
		if (index < 0) return;
		const copy = this.copies[index];
		this.copies.splice(index, 1);
		this.slots.delete(copy.slot);
		if (this.copies.length < this.policy.minimum) this.add(now);
		return copy;
	}
	advanceLifecycle(now: number) {
		for (let i = this.copies.length - 1; i >= 0; i--) {
			const c = this.copies[i];
			if (c.phase === 'draining' && now >= c.until && now * 1000 >= c.finishedAt) {
				this.slots.delete(c.slot);
				this.copies.splice(i, 1);
			} else if (c.phase === 'starting' && c.passesReadiness && now >= c.until) c.phase = 'ready';
		}
	}
	deploy(healthy: boolean) {
		this.revision++;
		this.rolloutHealthy = healthy;
		// Superseded candidates never served traffic and can be removed immediately.
		for (let i = this.copies.length - 1; i >= 0; i--) {
			const copy = this.copies[i];
			if (copy.phase !== 'starting' || copy.revision === this.healthyRevision) continue;
			this.slots.delete(copy.slot);
			this.copies.splice(i, 1);
		}
	}
	private drain(copy: Copy, now: number) {
		copy.phase = 'draining';
		copy.until = now + 1;
	}
	setDesired(count: number, now: number) {
		this.desired = Math.max(1, Math.min(count, this.policy.maximum));
		const active = this.copies.filter(c => c.phase !== 'draining' && c.passesReadiness);
		for (let i = active.length; i < this.desired; i++) this.add(now);
		for (let i = active.length - 1; i >= this.desired; i--) this.drain(active[i], now);
	}
	canDrain() {
		return this.copies.reduce((ready, copy) => ready + Number(copy.phase === 'ready'), 0) > this.policy.minimum;
	}
	drainOne(now: number) {
		if (!this.canDrain()) return false;
		const copy = this.copies.findLast(copy => copy.phase === 'ready')!;
		this.drain(copy, now);
		return true;
	}
	manage(load: number, capacity: number, now: number) {
		const ready = this.copies.filter(copy => copy.phase === 'ready');
		const pending = this.copies.some(copy => copy.phase === 'starting' && copy.passesReadiness);
		const rolling = this.healthyRevision !== this.revision;
		if (this.policy.auto && !pending && !rolling) {
			this.busy = load >= this.desired * capacity * 0.85 ? this.busy + 1 : 0;
			this.quiet = load < (this.desired - 1) * capacity * 0.65 ? this.quiet + 1 : 0;
			if (this.busy >= 2 && this.desired < this.policy.maximum) {
				this.desired++;
				this.busy = 0;
			} else if (this.quiet >= 5 && this.desired > 1) {
				this.desired--;
				this.quiet = 0;
			}
		}
		const active = this.copies.filter(copy => copy.phase !== 'draining' && copy.passesReadiness);
		const old = ready.find(copy => copy.revision !== this.revision);
		if (active.length < this.desired && !pending) {
			if (this.add(now, false, this.healthyRevision, true, rolling)) return 'Starting a Pod to reach the desired count.';
		}
		if (ready.length > this.desired) {
			this.drain(old ?? ready[ready.length - 1], now);
			return 'Draining a Pod. The Service stopped sending it new traffic.';
		}
		if (!rolling || pending || ready.length < this.desired) return;
		if (!old) {
			this.healthyRevision = this.revision;
			return 'Rollout complete. All ready Pods are on revision ' + this.revision + '.';
		}
		const candidate = this.copies.find(copy => copy.revision === this.revision && copy.phase === 'starting');
		if (candidate) return now >= candidate.until ? 'Readiness failed. Previous revision stays in service.' : undefined;
		if (this.add(now, false, this.revision, this.rolloutHealthy, true)) return 'Starting a Pod on revision ' + this.revision + '.';
	}
	begin(now: number, timings?: TimingHistogram) {
		for (const c of this.copies) {
			c.requests = 0;
			c.queueOverloaded = false;
			c.replies = c.pendingReplies;
			c.pendingReplies = 0;
			c.pendingOnTime = 0;
			if (timings) for (const sample of c.pendingTimings) recordTiming(timings, sample);
			c.pendingTimings.length = 0;
			beginPoolSecond(c.pool, now * 1000);
		}
	}
	next() {
		const size = this.copies.length;
		for (let i = 0; i < size; i++) {
			this.cursor = (this.cursor + 1) % size;
			const copy = this.copies[this.cursor];
			if (copy.phase === 'ready') return copy;
		}
	}
	reconcile(load: number, capacity: number, now: number) {
		if (!this.policy.auto) return;
		const ready = this.copies.reduce((n, c) => n + Number(c.phase === 'ready'), 0);
		this.busy = load >= ready * capacity * 0.85 && load > 0 ? this.busy + 1 : 0;
		this.quiet =
			ready > this.policy.minimum && load < (ready - 1) * capacity * 0.65 ? this.quiet + 1 : 0;
		if (this.busy >= 2 && !this.copies.some((c) => c.phase === 'starting') && this.add(now)) {
			this.busy = 0;
			return 'Starting a ' + this.noun + ' after two busy seconds.';
		}
		if (this.quiet >= 5) {
			const copy = this.copies.filter((c) => c.phase === 'ready').pop()!;
			copy.phase = 'draining';
			copy.until = now + 1;
			this.quiet = 0;
			return 'Draining a ' + this.noun + ' after five quiet seconds.';
		}
	}
	view(now: number, visibleVersion?: number) {
		return this.copies.map((c) => ({
			id: c.id, slot: c.slot,
			version: c.phase === 'starting' ? undefined : visibleVersion,
			phase: c.phase,
			revision: c.revision,
			startProgress: c.phase === 'starting' ? 1 - Math.max(0, c.until - now) / this.startup : undefined,
			readinessFailed: !c.passesReadiness && now >= c.until,
			remaining: c.phase === 'ready' ? 0 : Math.max(0, c.until - now, c.phase === 'draining' ? Math.ceil(c.finishedAt / 1000) - now : 0),
			requests: c.requests,
			overloaded: c.queueOverloaded || c.pool.timeouts > 0,
			replies: c.replies,
		}));
	}
}

export function demandAt(time: number) {
	if (time >= 12 && time < 30) return 225;
	if (time >= 42 && time < 52) return 148;
	return 42;
}

export class ScalingTrial {
	private readonly monitor = new CustomerMonitor();
	/**
	 * Every request: client → its app copy → (the database tier, cable `apps>primary` or `apps>replicaN`) → back.
	 * Node ids match the floor's: `client`, `app0`, `replica0`, `primary`.
	 */
	readonly traffic = new Traffic();
	private readonly apps: CopyGroup;
	private readonly replicas: CopyGroup;
	private primary = newPool();
	private headlineCommittedAt = 0;
	private authorEdit = false;
	private burstSeconds = 0;
	private unusedSeconds = 0;
	private dbSeconds = 0;
	private committedAtStart: number | undefined;
	readonly replyTimings: TimingHistogram = {};
	readonly changes: { at: number; action: string }[] = [];
	private practice = false;
	private readonly clock = new IntervalSystems(1000);
	get time() { return this.clock.time; }
	total = 0;
	onTime = 0;
	stale = 0;
	authorReads = 0;
	appMisses = 0;
	appQueue = 0;
	dbMisses = 0;
	primaryRequests = 0;
	private primaryReplies = 0;
	private pendingPrimaryReplies = 0;
	private replies = 0;
	trace = '';
	authorTrace = '';
	decision = 'One stable address serves the group.';
	constructor(
		readonly contract: Contract,
		readonly policy: ScalingPolicy,
		private readonly stack?: 'monolith' | 'kubernetes',
	) {
		this.clock.install(time => { this.apps.advanceLifecycle(time); this.replicas.advanceLifecycle(time); }, 'end');
		this.apps = new CopyGroup(policy.app, 5, 'server');
		this.replicas = new CopyGroup(policy.replica, 7, 'read replica', false);
	}
	deploy(healthy: boolean) {
		if (this.stack !== 'kubernetes' || this.time >= duration) return;
		this.apps.deploy(healthy);
		this.decision = 'Deployment requested revision ' + this.apps.revision + '.';
	}
	get desiredPods() { return this.apps.desired; }
	setDesired(count: number) {
		if (this.stack === 'kubernetes') this.apps.setDesired(count, this.time);
	}
	expandGroup(which: 'app' | 'replica', columns: number, rows: number) {
		if (this.time >= duration || !Number.isInteger(columns) || !Number.isInteger(rows)) return;
		const group = which === 'app' ? this.apps : this.replicas;
		const p = group.policy;
		const maxRows = columns === 1 ? maxScalingSlots : 2;
		if (columns < Math.max(1, p.columns) || rows < Math.max(1, p.rows) || columns > 3 || rows > maxRows)
			return;
		Object.assign(p, { columns, rows, maximum: columns * rows, minimum: Math.max(1, p.minimum) });
		if (!group.copies.length) group.add(this.time);
		this.changes.push({ at: this.time, action: 'Expanded ' + which + ' capacity to ' + p.maximum + ' slots' });
	}
	crashApp(id?: number) {
		if (this.time >= duration) return;
		const copy = this.apps.crash(this.time, id);
		if (!copy) return;
		this.practice = true;
		this.changes.push({ at: this.time, action: 'Injected app crash' });
		this.onTime -= copy.pendingOnTime;
		this.decision = 'App copy ' + (copy.slot + 1) + ' crashed. In-flight replies were lost.';
		return copy.pendingReplies;
	}
	addCopy() {
		if (this.time < duration && this.apps.add(this.time)) {
			this.changes.push({ at: this.time, action: 'Started app copy' });
			this.decision = 'Manual start. The new server needs five seconds to become ready.';
		}
	}
	drainApp() {
		if (this.time >= duration || !this.apps.drainOne(this.time)) return;
		this.changes.push({ at: this.time, action: 'Drained app copy' });
		this.decision = 'Draining an app copy. It stops taking new requests and remains billed until its work finishes.';
	}
	tick(volumeOverride?: number) {
		if (this.time >= duration) return;
		const db = hasDatabaseChallenge(this.contract);
		const now = this.time;
		const previousOnTime = this.onTime;
		const demand = volumeOverride ?? demandAt(now);
		const committed = this.committedAtStart ??= this.policy.committed;
		this.apps.begin(now, this.replyTimings);
		this.replicas.begin(now);
		beginPoolSecond(this.primary, now * 1000);
		this.primary.limit = (machines.primary.capacity * this.policy.primaryLevel) / 10;
		const rented = this.apps.copies.length - committed;
		this.burstSeconds += Math.max(0, rented);
		this.unusedSeconds += Math.max(0, -rented);
		if (db) this.dbSeconds += this.policy.primaryLevel + this.replicas.copies.length;
		let replicaDemand = 0;
		this.primaryRequests = 0;
		this.primaryReplies = this.pendingPrimaryReplies;
		this.pendingPrimaryReplies = 0;
		this.appQueue = 0;
		const traffic = this.traffic;
		for (let i = 0; i < demand; i++) {
			const at = now * 1000 + (i * 1000) / demand;
			this.total++;
			const app = this.apps.next();
			const packet: { id: number; kind: PacketKind } = { id: this.total, kind: 'read' };
			if (!app) {
				this.trace = '503 · No ready app copies.';
				this.appMisses++;
				traffic.stay(packet, 'client', at, at, at, { rejected: true }); traffic.end(packet.id, at, true);
				continue;
			}
			const appId = 'app' + app.slot, arrived = at + messageHopMs;
			traffic.leg(packet, 'client', appId, at, arrived);
			const serviceMs = 1000 / (machines.app.capacity * (this.stack === 'monolith' ? 2 : 1));
			const queued = Math.max(0, Math.ceil((app.freeAt - at) / serviceMs) - 1);
			this.appQueue = Math.max(this.appQueue, queued);
			const appEnd = Math.max(at, app.freeAt) + serviceMs;
			if (appEnd - at > 200) {
				traffic.stay(packet, appId, arrived, arrived, arrived, { rejected: true }); traffic.end(packet.id, arrived, true);
				app.queueOverloaded = true;
				this.appMisses++;
				this.trace = 'A reader timed out in the app queue before a worker could start.';
				continue;
			}
			app.freeAt = appEnd;
			app.finishedAt = Math.max(app.finishedAt, appEnd);
			app.requests++;
			traffic.stay(packet, appId, arrived, Math.max(arrived, appEnd - serviceMs), appEnd);
			let end = appEnd;
			/** When the reply leaves the app on screen: after the database's reply has crossed back. */
			let shown = appEnd;
			if (db) {
				const edit = now === 23 && i === 0;
				const author = now === 24 && i === 0 && this.authorEdit;
				const write = edit || (!author && i % 5 < (this.contract === 'editors' ? 4 : 0));
				const eligible =
					!write && this.policy.readRoute !== 'primary' && (!author || this.policy.readRoute === 'all');
				if (eligible) replicaDemand++;
				const reader = eligible ? this.replicas.next() : undefined;
				const pool = reader?.pool ?? this.primary;
				const store = reader ? 'replica' + reader.slot : 'primary';
				if (write) packet.kind = 'edit';
				traffic.leg(packet, 'apps', store, appEnd, appEnd + messageHopMs);
				if (reader) {
					pool.limit = machines.replica.capacity / 10;
					reader.requests++;
				} else this.primaryRequests++;
				const lease = reserveConnection(pool, 1, appEnd);
				if (!lease) {
					traffic.stay(packet, store, appEnd + messageHopMs, appEnd + messageHopMs, appEnd + messageHopMs, { rejected: true }); traffic.end(packet.id, appEnd + messageHopMs, true);
					this.dbMisses++;
					if (edit) this.authorTrace = 'The author’s edit timed out before it could be saved.';
					if (author)
						this.authorTrace = 'The author’s reread timed out waiting for a database connection.';
					this.trace =
						'Request #' +
						this.total +
						' · app ' +
						Math.round(appEnd - at) +
						' ms · ' +
						(reader ? 'replica' : 'primary') +
						' connection wait exceeded 150 ms.';
					continue;
				}
				traffic.stay(packet, store, appEnd + messageHopMs, Math.max(appEnd + messageHopMs, lease.start), lease.end);
				traffic.leg(packet, 'apps', store, lease.end, lease.end + messageHopMs, true);
				end = lease.end;
				shown = end + messageHopMs;
				app.finishedAt = Math.max(app.finishedAt, end);
				if (reader) reader.finishedAt = Math.max(reader.finishedAt, end);
				if (end <= (now + 1) * 1000) {
					if (reader) reader.replies++;
					else this.primaryReplies++;
				} else if (reader) reader.pendingReplies++;
				else this.pendingPrimaryReplies++;
				if (edit) {
					this.headlineCommittedAt = end;
					this.authorEdit = true;
				}
				if (author) {
					this.authorReads++;
					const stale = reader && this.headlineCommittedAt + 2000 > appEnd;
					if (stale) this.stale++;
					this.authorTrace = stale
						? 'The author saw “Launch planned” on a replica still copying the edit.'
						: 'The author saw the saved headline “Liftoff confirmed”.';
				}
			}
			traffic.leg(packet, 'client', appId, shown, shown + messageHopMs, true);
			traffic.end(packet.id, shown + messageHopMs, false);
			if (end <= (now + 1) * 1000) {
				app.replies++;
				recordTiming(this.replyTimings, end - at);
			} else {
				app.pendingReplies++;
				app.pendingTimings.push(end - at);
			}
			if (end - at <= 200) {
				this.onTime++;
				if (end > (now + 1) * 1000) app.pendingOnTime++;
			}
		}
		this.replies = this.apps.copies.reduce((sum, app) => sum + app.replies, 0);
		traffic.advance(now * 1000);
		this.clock.advance(1);
		const missed = demand - (this.onTime - previousOnTime);
		if (missed > 0) this.monitor.observe(this.time, { key: 'deadline', target: 'log',
			message: missed + ' requests missed the 200 ms deadline this second.', detail: this.trace });
		else this.monitor.resolve(this.time, 'deadline', 'Every request met the 200 ms deadline this second.');
		if (this.stale) this.monitor.observe(this.time, { key: 'author', target: 'log',
			message: 'The author saw the previous headline after saving an edit.', detail: this.authorTrace });

		const appDecision = this.time < duration && (this.stack === 'kubernetes'
			? this.apps.manage(demand, machines.app.capacity, this.time)
			: this.apps.reconcile(demand, machines.app.capacity, this.time));
		const dbDecision =
			this.time < duration &&
			this.replicas.reconcile(replicaDemand, machines.replica.capacity, this.time);
		if (dbDecision || appDecision) this.decision = [appDecision, dbDecision].filter(Boolean).join(' ');
	}
	snapshot() {
		const reserved = this.committedAtStart ?? this.policy.committed;
		const commitment = reserved * 6;
		const burst = this.burstSeconds / 5;
		const storage = this.dbSeconds / 5;
		const cost = (reserved * 30 + this.burstSeconds + this.dbSeconds) / 5;
		const percent = this.total ? (100 * this.onTime) / this.total : 0;
		const metTerms = this.time === duration &&
			percent >= 95 && cost <= contracts[this.contract].budget &&
			(!hasDatabaseChallenge(this.contract) || (this.authorReads === 1 && this.stale === 0));
		return {
			time: this.time,
			traffic: this.traffic as TrafficView,
			monitor: this.monitor.snapshot([
				{ id: 'served', label: 'Within 200 ms', value: this.onTime + ' / ' + this.total },
				{ id: 'affected', label: 'Requests over deadline or lost', value: this.total - this.onTime },
				{ id: 'ready', label: 'Ready app copies', value: this.apps.copies.filter(copy => copy.phase === 'ready').length },
				{ id: 'queue', label: 'Longest app queue this second', value: this.appQueue },
			], this.time),
			demand: this.time ? demandAt(this.time - 1) : 0,
			total: this.total,
			onTime: this.onTime,
			appQueue: this.appQueue,
			primaryRequests: this.primaryRequests,
			primaryOverloaded: this.primary.timeouts > 0,
			primaryReplies: this.primaryReplies,
			replies: this.replies,
			percent,
			cost,
			commitment,
			reserved,
			burst,
			storage,
			unused: this.unusedSeconds / 10,
			done: this.time === duration,
			practice: this.practice,
			canDrainApp: this.time < duration && this.apps.canDrain(),
			apps: this.apps.view(this.time),
			primaryVersion: this.authorEdit && this.time * 1000 >= this.headlineCommittedAt ? 2 : 1,
			replicas: this.replicas.view(this.time, this.authorEdit && this.time * 1000 >= this.headlineCommittedAt + 2000 ? 2 : 1),
			decision: this.decision,
			trace: this.trace,
			authorTrace: this.authorTrace,
			appMisses: this.appMisses,
			dbMisses: this.dbMisses,
			metTerms,
			passed: metTerms && !this.practice,
		};
	}
}
