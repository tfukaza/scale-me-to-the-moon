import { Engine } from '../game/engine/engine';
import { CopyGroup, type ControlStep, type GroupLimits } from '../game/resources/copies';
import { messageHopMs, type PacketKind, type TrafficView } from '../game/traffic';
import { CustomerMonitor } from './monitor';
import { ConnectionPool, defaultPoolWaitMs, flatQueryMs } from './connection-pool';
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
/** What the trial keeps for each copy: its queue, its database connections and this second's counters. */
interface Served {
	freeAt: number;
	queueOverloaded: boolean;
	requests: number;
	pendingOnTime: number;
	replies: number;
	pendingReplies: number;
	pendingTimings: number[];
	/** A read replica's connections. An app copy has none in use. */
	pool: ConnectionPool;
}
const served = (): Served => ({
	freeAt: 0, queueOverloaded: false, requests: 0, pendingOnTime: 0, replies: 0, pendingReplies: 0, pendingTimings: [],
	pool: new ConnectionPool(machines.replica.capacity / 10, defaultPoolWaitMs),
});
type Group = CopyGroup<Served>;
export interface GroupPolicy extends GroupLimits {
	columns: number;
	rows: number;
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

const second = 1000;
/** Clears a group's counters for the second that begins at `at` ms and moves the replies that crossed into it. */
function beginSecond(group: Group, at: number, timings?: TimingHistogram) {
	for (const { state } of group.copies) {
		state.requests = 0;
		state.queueOverloaded = false;
		state.replies = state.pendingReplies;
		state.pendingReplies = 0;
		state.pendingOnTime = 0;
		if (timings) for (const sample of state.pendingTimings) recordTiming(timings, sample);
		state.pendingTimings.length = 0;
		state.pool.beginWindow(at);
	}
}
/** The group's copies as the floor shows them at `at` ms. */
function view(group: Group, at: number, visibleVersion?: number) {
	return group.copies.map(({ id, slot, phase, revision, until, busyUntil, passesReadiness, state }) => ({
		id, slot,
		version: phase === 'starting' ? undefined : visibleVersion,
		phase,
		revision,
		startProgress: phase === 'starting' ? 1 - Math.max(0, until - at) / group.startupMs : undefined,
		readinessFailed: !passesReadiness && at >= until,
		/** Whole seconds until the copy is ready or gone. */
		remaining: phase === 'ready' ? 0 : Math.max(0, (until - at) / second, phase === 'draining' ? Math.ceil(busyUntil / second) - at / second : 0),
		requests: state.requests,
		overloaded: state.queueOverloaded || state.pool.timeouts > 0,
		replies: state.replies,
	}));
}

/** What the plain autoscaler says when it acts; `%` is the kind of copy. */
const scaleText: Readonly<Partial<Record<'grow' | 'shrink' | 'none', string>>> = {
	grow: 'Starting a % after two busy seconds.',
	shrink: 'Draining a % after five quiet seconds.',
};

export function demandAt(time: number) {
	if (time >= 12 && time < 30) return 225;
	if (time >= 42 && time < 52) return 148;
	return 42;
}

export class ScalingTrial {
	private readonly monitor = new CustomerMonitor();
	/**
	 * The trial's clock. Each second opens with that second's requests, each reserving its place on a copy as it
	 * arrives, and closes with the groups' control period: copies become ready or leave, then each group decides
	 * whether to start or drain one.
	 */
	private readonly engine: Engine<never>;
	/**
	 * Every request: client → its app copy → (the database tier, cable `apps>primary` or `apps>replicaN`) → back.
	 * Node ids match the floor's: `client`, `app0`, `replica0`, `primary`.
	 */
	get traffic() { return this.engine.traffic; }
	private readonly apps: Group;
	private readonly replicas: Group;
	/** How many requests the next second carries when a caller asks for other than the contract's crowd. */
	private volume?: number;
	private replicaDemand = 0;
	private offered = 0;
	private onTimeBefore = 0;
	private readonly primary = new ConnectionPool(machines.primary.capacity / 10, defaultPoolWaitMs);
	private headlineCommittedAt = 0;
	private authorEdit = false;
	private burstSeconds = 0;
	private unusedSeconds = 0;
	private dbSeconds = 0;
	private committedAtStart: number | undefined;
	readonly replyTimings: TimingHistogram = {};
	readonly changes: { at: number; action: string }[] = [];
	private practice = false;
	/** The simulated clock in ms. */
	get now() { return this.engine.now; }
	/** The second the clock stands in: whole seconds played. */
	get time() { return Math.floor(this.engine.now / second); }
	private get done() { return this.engine.done; }
	/** When the second the clock stands in began. What the player does during a second counts from here. */
	private get secondStart() { return this.time * second; }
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
		this.apps = new CopyGroup(policy.app, 5 * second, served);
		this.replicas = new CopyGroup(policy.replica, 7 * second, served, false);
		this.engine = new Engine<never>({
			open: index => this.open(index),
			close: () => this.close(),
			handle() {},
		}, 7143, { durationMs: duration * second });
	}
	deploy(healthy: boolean) {
		if (this.stack !== 'kubernetes' || this.done) return;
		this.apps.deploy(healthy);
		this.decision = 'Deployment requested revision ' + this.apps.revision + '.';
	}
	get desiredPods() { return this.apps.desired; }
	setDesired(count: number) {
		if (this.stack === 'kubernetes') this.apps.setDesired(count, this.secondStart);
	}
	expandGroup(which: 'app' | 'replica', columns: number, rows: number) {
		if (this.done || !Number.isInteger(columns) || !Number.isInteger(rows)) return;
		const group = which === 'app' ? this.apps : this.replicas;
		// The group holds this same policy and reads its limits as it runs.
		const p = this.policy[which];
		const maxRows = columns === 1 ? maxScalingSlots : 2;
		if (columns < Math.max(1, p.columns) || rows < Math.max(1, p.rows) || columns > 3 || rows > maxRows)
			return;
		Object.assign(p, { columns, rows, maximum: columns * rows, minimum: Math.max(1, p.minimum) });
		if (!group.copies.length) group.add(this.secondStart);
		this.changes.push({ at: this.time, action: 'Expanded ' + which + ' capacity to ' + p.maximum + ' slots' });
	}
	crashApp(id?: number) {
		if (this.done) return;
		const copy = this.apps.crash(this.secondStart, id);
		if (!copy) return;
		this.practice = true;
		this.changes.push({ at: this.time, action: 'Injected app crash' });
		this.onTime -= copy.state.pendingOnTime;
		this.decision = 'App copy ' + (copy.slot + 1) + ' crashed. In-flight replies were lost.';
		return copy.state.pendingReplies;
	}
	addCopy() {
		if (!this.done && this.apps.add(this.secondStart)) {
			this.changes.push({ at: this.time, action: 'Started app copy' });
			this.decision = 'Manual start. The new server needs five seconds to become ready.';
		}
	}
	drainApp() {
		if (this.done || !this.apps.drainOne(this.secondStart)) return;
		this.changes.push({ at: this.time, action: 'Drained app copy' });
		this.decision = 'Draining an app copy. It stops taking new requests and remains billed until its work finishes.';
	}
	/** Plays to the end of the second the clock stands in. `volumeOverride` replaces the contract's crowd for a second that opens on the way. */
	tick(volumeOverride?: number) {
		if (this.done) return;
		this.volume = volumeOverride;
		this.engine.advanceTo(this.secondStart + second);
		this.volume = undefined;
	}
	/** Plays up to `ms`, at any granularity: a second opens as the clock enters it and closes as the clock reaches its end. */
	advanceTo(ms: number) {
		this.engine.advanceTo(ms);
	}
	/** Second `now` begins: every request of the second reserves its place on a copy and at the database. */
	private open(now: number): undefined {
		const db = hasDatabaseChallenge(this.contract);
		this.onTimeBefore = this.onTime;
		const demand = this.offered = this.volume ?? demandAt(now);
		const committed = this.committedAtStart ??= this.policy.committed;
		beginSecond(this.apps, now * second, this.replyTimings);
		beginSecond(this.replicas, now * second);
		this.primary.beginWindow(now * 1000);
		this.primary.resize((machines.primary.capacity * this.policy.primaryLevel) / 10);
		const rented = this.apps.copies.length - committed;
		this.burstSeconds += Math.max(0, rented);
		this.unusedSeconds += Math.max(0, -rented);
		if (db) this.dbSeconds += this.policy.primaryLevel + this.replicas.copies.length;
		this.replicaDemand = 0;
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
			const queued = Math.max(0, Math.ceil((app.state.freeAt - at) / serviceMs) - 1);
			this.appQueue = Math.max(this.appQueue, queued);
			const appEnd = Math.max(at, app.state.freeAt) + serviceMs;
			if (appEnd - at > 200) {
				traffic.stay(packet, appId, arrived, arrived, arrived, { rejected: true }); traffic.end(packet.id, arrived, true);
				app.state.queueOverloaded = true;
				this.appMisses++;
				this.trace = 'A reader timed out in the app queue before a worker could start.';
				continue;
			}
			app.state.freeAt = appEnd;
			app.busyUntil = Math.max(app.busyUntil, appEnd);
			app.state.requests++;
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
				if (eligible) this.replicaDemand++;
				const reader = eligible ? this.replicas.next() : undefined;
				const pool = reader?.state.pool ?? this.primary;
				const store = reader ? 'replica' + reader.slot : 'primary';
				if (write) packet.kind = 'edit';
				traffic.leg(packet, 'apps', store, appEnd, appEnd + messageHopMs);
				if (reader) reader.state.requests++;
				else this.primaryRequests++;
				const grant = pool.reserve(appEnd);
				if (!grant) {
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
				end = grant.start + flatQueryMs;
				pool.commit(grant, end);
				traffic.stay(packet, store, appEnd + messageHopMs, Math.max(appEnd + messageHopMs, grant.start), end);
				traffic.leg(packet, 'apps', store, end, end + messageHopMs, true);
				shown = end + messageHopMs;
				app.busyUntil = Math.max(app.busyUntil, end);
				if (reader) reader.busyUntil = Math.max(reader.busyUntil, end);
				if (end <= (now + 1) * 1000) {
					if (reader) reader.state.replies++;
					else this.primaryReplies++;
				} else if (reader) reader.state.pendingReplies++;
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
				app.state.replies++;
				recordTiming(this.replyTimings, end - at);
			} else {
				app.state.pendingReplies++;
				app.state.pendingTimings.push(end - at);
			}
			if (end - at <= 200) {
				this.onTime++;
				if (end > (now + 1) * 1000) app.state.pendingOnTime++;
			}
		}
		this.replies = this.apps.copies.reduce((sum, app) => sum + app.state.replies, 0);
	}
	/** The second ends: copies become ready or leave, the monitor hears how it went, and each group decides its size. */
	private close() {
		const at = this.engine.now, demand = this.offered;
		this.apps.advance(at);
		this.replicas.advance(at);
		const missed = demand - (this.onTime - this.onTimeBefore);
		if (missed > 0) this.monitor.observe(this.time, { key: 'deadline', target: 'log',
			message: missed + ' requests missed the 200 ms deadline this second.', detail: this.trace });
		else this.monitor.resolve(this.time, 'deadline', 'Every request met the 200 ms deadline this second.');
		if (this.stale) this.monitor.observe(this.time, { key: 'author', target: 'log',
			message: 'The author saw the previous headline after saving an edit.', detail: this.authorTrace });

		if (this.done) return;
		const appDecision = this.stack === 'kubernetes'
			? this.controlText(this.apps.control(demand, machines.app.capacity, at))
			: scaleText[this.apps.autoscale(demand, machines.app.capacity, at) ?? 'none']?.replace('%', 'server');
		const dbDecision = scaleText[this.replicas.autoscale(this.replicaDemand, machines.replica.capacity, at) ?? 'none']?.replace('%', 'read replica');
		if (dbDecision || appDecision) this.decision = [appDecision, dbDecision].filter(Boolean).join(' ');
	}
	private controlText(step: ControlStep | undefined) {
		switch (step) {
			case 'start': return 'Starting a Pod to reach the desired count.';
			case 'drain': return 'Draining a Pod. The Service stopped sending it new traffic.';
			case 'rolled': return 'Rollout complete. All ready Pods are on revision ' + this.apps.revision + '.';
			case 'unready': return 'Readiness failed. Previous revision stays in service.';
			case 'surge': return 'Starting a Pod on revision ' + this.apps.revision + '.';
		}
	}
	snapshot() {
		const reserved = this.committedAtStart ?? this.policy.committed;
		const commitment = reserved * 6;
		const burst = this.burstSeconds / 5;
		const storage = this.dbSeconds / 5;
		const cost = (reserved * 30 + this.burstSeconds + this.dbSeconds) / 5;
		const percent = this.total ? (100 * this.onTime) / this.total : 0;
		const metTerms = this.done &&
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
			done: this.done,
			practice: this.practice,
			canDrainApp: !this.done && this.apps.canDrain(),
			apps: view(this.apps, this.secondStart),
			primaryVersion: this.authorEdit && this.time * 1000 >= this.headlineCommittedAt ? 2 : 1,
			replicas: view(this.replicas, this.secondStart, this.authorEdit && this.time * 1000 >= this.headlineCommittedAt + 2000 ? 2 : 1),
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
