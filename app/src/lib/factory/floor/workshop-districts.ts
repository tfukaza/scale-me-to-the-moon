import { stackLabel } from '../stack-art';
import { ActivityTrial, type ActivityPolicy } from '../activity-history';
import { cases, designFor, type CaseBrief, type Design } from '../cases/catalog';
import { IncidentTrial } from '../cases/trial';
import { Clickstream, starterPipeline, type Pipeline } from '../clickstream';
import { ScalingTrial, initialPolicy, hasDatabaseChallenge, type Contract, type ScalingPolicy } from '../scaling';
import { RenderFarm, type Policy } from '../video';
import { fiberMount, machines, restoreBoardLayout, type Board, type Connection, type Kind, type Machine } from '../topology';
import {
	action, choice, noFlow, panel, playBySecond, playIntervals, type FloorSetting, type FloorTrial, type FloorView,
} from './trial';
import type { MountNames, TrafficView } from '../../game/traffic';

const seed = 7143;

function machine(id: string, kind: Kind, label: string, x: number, y: number, art?: Machine['art']): Machine {
	return { id, kind, label: stackLabel(label, art), x, y, level: 1, art };
}
const fiber = () => machine('clients', 'client', machines.client.name, fiberMount.x, fiberMount.y);
function deck(nodes: Machine[], links: Connection[], deckLength?: number): Board {
	const board = { nodes, links, deckLength, authorPrimary: true, replicaShare: 50 };
	restoreBoardLayout(board);
	return board;
}

abstract class Workshop implements FloorTrial {
	abstract readonly board: Board;
	abstract readonly time: number;
	abstract readonly now: number;
	abstract readonly done: boolean;
	readonly flow: ReadonlyMap<string, number> = noFlow;
	queue(_node: Machine) { return 0; }
	condition(_id: string) { return ''; }
	abstract advanceTo(ms: number): void;
	abstract view(): FloorView;
	abstract inspect(node: Machine): FloorView;
	abstract replay(keep: boolean): FloorTrial;
}

export class RenderDistrict extends Workshop {
	readonly farm: RenderFarm;
	readonly board = deck([], []);
	readonly flow = new Map<string, number>();
	/** The farm's jobs as packets, as of the last step. The farm calls its queue `intake`. */
	traffic?: TrafficView;
	readonly trafficNames: MountNames = { node: id => id === 'intake' ? 'queue' : id };
	private readonly workerIds: string[] = [];
	constructor(workers = 2, policy: Policy = 'Arrival order') {
		super();
		this.farm = new RenderFarm(workers, policy);
		this.refresh();
	}
	get time() { return this.farm.time; }
	now = 0;
	/** The festival is over once the clock has caught up with the farm's last quarter second. */
	get done() { return this.farm.finished && this.now >= this.farm.time * 1000; }
	private refresh() {
		this.board.nodes = [fiber(), machine('queue', 'counter', 'Upload queue', 240, 178, 'rabbitmq'),
			machine('video', 'report', 'Playable copies', 865, 178, 's3')];
		this.board.links = [['clients', 'queue']];
		this.flow.clear();
		for (let index = 1; index <= this.farm.workers; index++) {
			const id = 'worker-' + index;
			this.board.nodes.push(machine(id, 'app', 'Worker ' + index, index < 3 ? 476 : 636, index % 2 ? 96 : 254, 'ffmpeg'));
			this.board.links.push(['queue', id], [id, 'video']);
			if (this.job(index)) this.flow.set('queue>' + id, 3);
		}
		restoreBoardLayout(this.board);
	}
	private job(worker: number) {
		return this.farm.jobs.find(job => job.worker === worker && job.done === null);
	}
	/** The farm works a quarter second at a time: each quarter is played as the clock enters it. */
	advanceTo(ms: number) {
		const before = this.farm.time;
		this.now = playIntervals(ms, this.reached, this.step);
		if (this.farm.time === before) return;
		this.refresh();
		this.workerIds.length = 0;
		for (let index = 1; index <= this.farm.workers; index++) this.workerIds.push('worker-' + index);
		this.traffic = this.farm.floorActivity(this.workerIds).traffic;
	}
	private readonly reached = () => this.farm.time * 1000;
	private readonly step = () => this.farm.step();
	queue(node: Machine) {
		return node.id === 'queue' ? this.farm.jobs.filter(job => job.worker === null).length : 0;
	}
	condition(id: string) {
		if (!id.startsWith('worker-')) return '';
		const job = this.job(Number(id.slice(7)));
		return job ? 'Film ' + job.upload + ' · ' + job.type : '';
	}
	view() {
		const { counts, checkpoint, workers, policy } = this.farm;
		return panel('Eight films enter together. Opening is at 6s.', [
			{ label: 'Previews ready', value: counts.previews, unit: '/8' },
			{ label: 'HD ready', value: counts.hd, unit: '/8' },
			{ label: 'Lease', value: '$' + workers * 8, unit: '/hr' },
		], [
			choice('Workers', workers, [1, 2, 3, 4], value => { this.farm.workers = Number(value); this.refresh(); }),
			choice('Scheduling policy', policy, ['Arrival order', 'Previews first', 'HD first'], value => {
				if (value === 'Arrival order' || value === 'Previews first' || value === 'HD first') this.farm.policy = value;
			}),
		], checkpoint ? 'At opening · ' + checkpoint.previews + ' previews · ' + checkpoint.hd + ' HD copies' : undefined);
	}
	results() {
		const { counts, checkpoint } = this.farm;
		return [
			{ label: 'Previews ready', value: counts.previews }, { label: 'HD ready', value: counts.hd },
			{ label: 'Previews at opening', value: checkpoint?.previews ?? '—' },
			{ label: 'HD at opening', value: checkpoint?.hd ?? '—' },
		];
	}
	inspect(node: Machine) {
		const job = node.id.startsWith('worker-') ? this.job(Number(node.id.slice(7))) : undefined;
		return job ? panel('Film ' + job.upload + ' · ' + job.type, [{ label: 'Time left', value: job.left, unit: ' s' }])
			: node.id === 'queue' ? panel('Upload queue', [{ label: 'Waiting jobs', value: this.queue(node) }])
			: node.id === 'video' ? this.view() : panel(node.kind === 'client' ? 'Festival uploads' : 'Worker idle');
	}
	replay(keep: boolean) {
		return keep ? new RenderDistrict(this.farm.workers, this.farm.policy) : new RenderDistrict();
	}
}

export class ClickDistrict extends Workshop {
	readonly sim: Clickstream;
	readonly board = deck([], []);
	readonly flow = new Map<string, number>();
	constructor(config: Pipeline = { ...starterPipeline(), mirror: false }) {
		super();
		this.sim = new Clickstream({ ...config }, seed, 10);
		this.refresh();
	}
	private refresh() {
		this.board.nodes = [fiber(), machine('redirect', 'app', 'Redirect service', 245, 178, 'nodejs'),
			machine('workers', 'counter', 'Click workers', 510, 178, 'celery'), machine('sink', 'report', 'Reporting store', 800, 120, 'clickhouse')];
		this.board.links = [['clients', 'redirect'], ['redirect', 'workers'], ['workers', 'sink']];
		if (this.sim.config.mirror) {
			this.board.nodes.push(machine('mirror', 'report', 'Reporting mirror', 800, 267, 'clickhouse'));
			this.board.links.push(['workers', 'mirror']);
		}
		restoreBoardLayout(this.board);
	}
	get time() { return this.sim.time; }
	now = 0;
	/** The trial is over once the clock has caught up with the pipeline's last second. */
	get done() { return this.sim.done && this.now >= this.sim.reached; }
	get traffic() { return this.sim.traffic; }
	get downLink() { return this.sim.offline ? 'workers>sink' : null; }
	/** The pipeline plans a second's visitors as it opens: each second is played as the clock enters it. */
	advanceTo(ms: number) {
		this.now = playIntervals(ms, this.reached, this.step);
	}
	private readonly reached = () => this.sim.reached;
	private readonly step = () => {
		const { acknowledged, arrived } = this.sim;
		this.sim.tick();
		this.flow.set('clients>redirect', this.sim.arrived - arrived);
		this.flow.set('redirect>workers', this.sim.acknowledged - acknowledged);
		this.flow.set('workers>sink', this.sim.lastPrimaryCounts);
		this.flow.set('workers>mirror', this.sim.lastMirrorCounts);
	};
	queue(node: Machine) { return node.id === 'workers' ? this.sim.backlog : 0; }
	condition(id: string) { return id === 'sink' && this.sim.offline ? 'Reporting link down' : ''; }
	view() {
		const sim = this.sim;
		const cfg = sim.config;
		return panel('Redirects have 200 ms. Clicks count toward the target through 01:00, then workers have 10s to drain the buffer.', [
			{ label: 'Within 200 ms', value: sim.onTime },
			{ label: 'Late redirects', value: sim.lateRedirects },
			{ label: 'Missing redirects', value: sim.missing },
			{ label: 'Redirects pending', value: sim.pendingRedirects },
			{ label: 'Counted by 01:00', value: sim.countedByClose },
			{ label: 'Durable buffer', value: sim.backlog },
		], [
			choice('Delivery', cfg.mode, ['inline', 'buffered'], value => { cfg.mode = value === 'inline' ? 'inline' : 'buffered'; }),
			choice('Workers', cfg.workers, [1, 2, 3, 4], value => { cfg.workers = Number(value); }),
			choice('Buffer (events)', cfg.buffer, [8, 40, 80, 160, 240], value => { cfg.buffer = Number(value); }),
			choice('Reporting mirror', cfg.mirror ? 'Wired' : 'Off', ['Off', 'Wired'], value => {
				sim.setMirror(value === 'Wired');
				this.refresh();
			}),
			action('Cut reporting link', () => sim.cutLink(), sim.offline || this.done),
			action('Repeat last receipt', () => sim.retryLastReceipt(), sim.lastReceipt === null),
		], sim.late + ' late settlements · ' + sim.duplicateReceipts + ' duplicate receipts ignored');
	}
	results() {
		const sim = this.sim;
		return [
			{ label: 'Within 200 ms', value: sim.onTime }, { label: 'Late redirects', value: sim.lateRedirects },
			{ label: 'Missing redirects', value: sim.missing },
			{ label: 'Counted by 01:00', value: sim.countedByClose }, { label: 'Late settlements', value: sim.late },
			{ label: 'Peak backlog', value: sim.peakBacklog },
		];
	}
	inspect(node: Machine) {
		return node.id === 'redirect' || node.kind === 'client'
			? panel('Public redirects', [{ label: 'Offered', value: this.sim.arrived }, { label: 'Within 200 ms', value: this.sim.onTime }])
			: this.view();
	}
	replay(keep: boolean) {
		return new ClickDistrict(keep ? this.sim.config : undefined);
	}
}

export class ActivityDistrict extends Workshop {
	readonly sim: ActivityTrial;
	readonly board = deck([], []);
	readonly flow = new Map<string, number>();
	constructor(policy: ActivityPolicy = { pipeline: 'log', read: 'ONE', write: 'QUORUM', workers: 2 }) {
		super();
		this.sim = new ActivityTrial({ ...policy });
		this.refresh();
	}
	private refresh() {
		const buffered = this.sim.policy.pipeline === 'log';
		this.board.nodes = [fiber(), machine('api', 'app', 'Activity API', 175, 178, 'nodejs'),
			machine('history', 'counter', buffered ? 'History consumer' : 'History writer', 525, 94),
			machine('analytics', 'report', buffered ? 'Analytics consumer' : 'Inline analytics', 525, 279)];
		for (let i = 1; i <= 3; i++)
			this.board.nodes.push(machine('cassandra-' + i, 'primary', 'Apache Cassandra ' + i, 790 + (i - 1) * 64, 55 + (i - 1) * 103, 'cassandra'));
		this.board.links = [['clients', 'api']];
		if (buffered) {
			this.board.nodes.push(machine('kafka', 'report', 'Apache Kafka · Activity topic', 344, 178, 'kafka'));
			this.board.links.push(['api', 'kafka'], ['kafka', 'history'], ['kafka', 'analytics']);
		} else this.board.links.push(['api', 'history'], ['api', 'analytics']);
		for (let i = 1; i <= 3; i++) this.board.links.push(['history', 'cassandra-' + i]);
		restoreBoardLayout(this.board);
	}
	get time() { return this.sim.time; }
	now = 0;
	/** The trial is over once the clock has caught up with the history's last second. */
	get done() { return this.sim.done && this.now >= this.sim.time * 1000; }
	get traffic() { return this.sim.traffic; }
	/** A second's events are produced and consumed in one round as it opens: each second is played as the clock enters it. */
	advanceTo(ms: number) {
		this.now = playIntervals(ms, this.reached, this.step);
	}
	private readonly reached = () => this.sim.time * 1000;
	private readonly step = () => {
		const { sim } = this;
		const before = sim.offered;
		sim.tick();
		this.flow.set('clients>api', sim.offered - before);
		this.flow.set('api>kafka', sim.last.produced);
		const producer = sim.policy.pipeline === 'log' ? 'kafka' : 'api';
		this.flow.set(producer + '>history', sim.last.saved);
		this.flow.set(producer + '>analytics', sim.last.counted);
		for (const [i, replica] of sim.store.snapshot(sim.time, sim.user).entries())
			this.flow.set('history>cassandra-' + (i + 1), replica.applied);
	};
	condition(id: string) {
		if (id === 'history' && this.sim.policy.pipeline === 'log' && this.sim.pausedHistory) return 'Consumer paused';
		if (id.startsWith('cassandra-') && !this.sim.store.snapshot(this.time, this.sim.user)[Number(id.at(-1)) - 1].online)
			return 'Isolated';
		return '';
	}
	view() {
		const { sim } = this;
		const policy = sim.policy;
		const read = sim.probe();
		return panel('Produce activity events, then open a user’s recent history while the consumer or its replicas are unavailable.', [
			{ label: 'Accepted', value: sim.accepted },
			{ label: 'Materialized', value: sim.history.size },
			{ label: 'Analytics', value: sim.analytics.size },
		], [
			{
				kind: 'choice', label: 'Write path', value: policy.pipeline,
				choices: [{ value: 'direct', label: 'Direct write' }, { value: 'log', label: 'Kafka event log' }],
				disabled: this.time > 0,
				detail: 'Replay to change the write path.',
				change: value => { policy.pipeline = value === 'log' ? 'log' : 'direct'; this.refresh(); },
			},
			choice('User history', sim.user, [1, 2, 3, 4], value => { sim.user = Number(value); }),
			choice('Read consistency', policy.read, ['ONE', 'QUORUM'], value => { policy.read = value === 'ONE' ? 'ONE' : 'QUORUM'; }),
			choice('Write consistency', policy.write, ['ONE', 'QUORUM'], value => { policy.write = value === 'ONE' ? 'ONE' : 'QUORUM'; }),
			action('Isolate replicas 2 and 3', () => sim.store.isolate(sim.time), this.done),
		], !read ? 'History unavailable · quorum cannot be reached'
			: 'User ' + sim.user + ' · events ' + (read.recent.map(event => '#' + event.id).join(', ') || 'empty') +
				' · read from ' + read.replicas.join(' + ') + (read.stale ? ' · latest event missing' : ' · latest event current') +
				(read.complete ? ' · complete history' : ' · missing ' + read.missing.map(id => '#' + id).join(', ')));
	}
	inspect(node: Machine) {
		const { sim } = this;
		if (sim.policy.pipeline === 'direct' && (node.id === 'history' || node.id === 'analytics')) return this.view();
		if (node.id === 'kafka' || node.id === 'history' || node.id === 'analytics') {
			const log = sim.log.snapshot();
			return panel(node.id === 'kafka' ? 'Two partitions · 20s retention · keyed by user' : 'Independent consumer offsets', [
				{ label: 'Retained', value: log.retained },
				...log.groups.flatMap(group => [
					{ label: group.group + ' lag', value: group.lag },
					{ label: group.group + ' offsets', value: group.offsets.join(' / ') },
					{ label: group.group + ' expired', value: group.skipped },
				]),
				{ label: 'Replayed writes', value: sim.replayed },
				{ label: 'Active history consumers', value: sim.activeConsumers },
			], sim.policy.pipeline === 'log' ? [
				action(sim.pausedHistory ? 'Resume history consumer' : 'Pause history consumer',
					() => { sim.pausedHistory = !sim.pausedHistory; }, this.done),
				action('Replay retained history', () => sim.log.replay('history'), this.done),
				choice('History consumers', sim.policy.consumers ?? 2, [1, 2, 3, 4], value => { sim.policy.consumers = Number(value); }),
				choice('Downstream history workers', sim.policy.workers, [1, 2, 3, 4], value => { sim.policy.workers = Number(value); }),
			] : [], 'Available offsets · ' + log.partitions.map(part => part.first + '–' + part.end).join(' / '));
		}
		if (node.id.startsWith('cassandra-')) {
			const replica = sim.store.snapshot(this.time, sim.user)[Number(node.id.at(-1)) - 1];
			return panel(replica.online ? 'Replica online' : 'Replica isolated', [
				{ label: 'Latest for user ' + sim.user, value: replica.latest || '—' },
				{ label: 'Replication pending', value: replica.pending },
				{ label: 'Stale reads', value: sim.stale },
				{ label: 'Unavailable reads', value: sim.unavailable },
			], this.view().settings.filter(setting => setting.label !== 'Write path'));
		}
		return this.view();
	}
	results() {
		return [...this.view().stats, { label: 'Stale reads', value: this.sim.stale },
			{ label: 'Unavailable reads', value: this.sim.unavailable }];
	}
	replay(keep: boolean) {
		return new ActivityDistrict(keep ? this.sim.policy : undefined);
	}
}

const storagePath = ['storage'], servicePath = ['service'];
export class ComputeDistrict extends Workshop {
	// Reserve a fixed column for four Pods plus a rollout surge Pod.
	readonly baySize = { columns: 5, rows: 4 };
	readonly policy: ScalingPolicy;
	readonly board = deck([], []);
	readonly flow = new Map<string, number>();
	readonly replyFlow = new Map<string, number>();
	sim: ScalingTrial;
	get traffic() { return this.sim.traffic; }
	/** The trial sends from `client` to `app0`… and from `apps` to its stores; the bay draws one host, a Service and a pool. */
	readonly trafficNames: MountNames = {
		node: id => id === 'client' ? 'clients' : id.startsWith('app') ? 'app-host' : id === 'primary' ? 'writer'
			: id.startsWith('replica') ? 'reader-' + id.slice(7) : undefined,
		between: from => from === 'apps' ? storagePath : this.stack === 'kubernetes' ? servicePath : undefined,
	};

	constructor(private stack: 'monolith' | 'kubernetes' = 'kubernetes', automatic = false, private target = 2, readonly contract: Contract = 'feature') {
		super();
		this.policy = initialPolicy(contract);
		this.policy.app.columns = 2;
		this.policy.app.rows = 2;
		this.policy.app.maximum = 4;
		if (hasDatabaseChallenge(contract)) {
			Object.assign(this.policy.replica, { columns: 2, rows: 1, minimum: 1, maximum: 2 });
			this.policy.readRoute = 'public';
		}
		this.policy.app.auto = automatic;
		this.sim = new ScalingTrial(this.contract, this.policy, this.stack);
		if (stack === 'kubernetes') this.sim.setDesired(target);
		this.refresh();
	}

	private refresh() {
		const snap = this.sim.snapshot();
		this.board.nodes = [machine('clients', 'client', machines.client.name, 48, 336)];
		this.board.links = [];
		this.flow.clear();
		this.replyFlow.clear();
		const kubernetes = this.stack === 'kubernetes';
		if (kubernetes) {
			const service = machine('service', 'balance', 'Kubernetes Service', 64, 240);
			service.art = 'kube-service';
			this.board.nodes.push(service);
			this.board.links.push(['clients', 'service']);
			this.flow.set('clients>service', snap.demand);
			this.replyFlow.set('clients>service', snap.replies);
		}
		const host = machine('app-host', 'app', kubernetes ? 'Compute node' : 'Monolith', 112, 64, kubernetes ? undefined : 'nodejs');
		if (kubernetes) {
			host.art = 'node-server';
			host.cluster = { kind: 'host', pods: snap.apps.map(copy => ({
				id: copy.id, workload: 'web', revision: copy.revision, remaining: copy.remaining, startProgress: copy.startProgress,
				phase: copy.readinessFailed ? 'failed' : copy.phase,
			})) };
		}
		this.board.nodes.push(host);
		const from = kubernetes ? 'service' : 'clients';
		const requests = snap.apps.reduce((sum, copy) => sum + copy.requests, 0);
		this.board.links.push([from, host.id]);
		this.flow.set(from + '>' + host.id, requests);
		this.replyFlow.set(from + '>' + host.id, snap.replies);
		if (hasDatabaseChallenge(this.contract)) {
			this.board.nodes.push(machine('storage', 'balance', 'Connection pool', 208, 64, 'pgbouncer'),
				machine('writer', 'primary', 'SQL writer', 320, 64, 'postgresql'));
			this.board.links.push([host.id, 'storage']);
			this.flow.set(host.id + '>storage', requests);
			this.replyFlow.set(host.id + '>storage', snap.replies);
			this.board.links.push(['storage','writer']);
			this.flow.set('storage>writer',snap.primaryRequests);
			this.replyFlow.set('storage>writer',snap.primaryReplies);
			for (const c of snap.replicas) {
				const offset = (c.slot + 1) * 96;
				const n = machine('reader-' + c.slot, 'replica', 'Read replica ' + (c.slot + 1), 320 + offset, 64 + offset, 'postgresql-replica');
				n.instancePhase = c.phase;
				this.board.nodes.push(n);
				this.board.links.push(['storage',n.id]);
				this.flow.set('storage>' + n.id,c.requests);
				this.replyFlow.set('storage>' + n.id,c.replies);
			}
		}
	}
	get time() { return this.sim.time; }
	get now() { return this.sim.now; }
	get done() { return this.sim.done; }
	/** The trial plays by the ms. The bay's drawing and its meters are read again as each second closes. */
	advanceTo(ms: number) {
		playBySecond(this, ms, this.play, this.closed);
	}
	private readonly play = (until: number) => this.sim.advanceTo(until);
	private readonly closed = () => this.refresh();
	condition(id: string) {
		return id === 'app-host' && this.sim.snapshot().apps.some(copy => copy.readinessFailed) ? 'Readiness failed' : '';
	}
	view() {
		const snap = this.sim.snapshot();
		const kubernetes = this.stack === 'kubernetes';
		return panel(kubernetes ? 'The Service admits traffic only to ready Pods. Scale before the 12s surge or enable the HPA.'
			: 'One app serves the same surge with the capacity of two Pods.',
		[
			{ label: 'On time', value: snap.percent.toFixed(1), unit: '%' },
			{ label: kubernetes ? 'Ready / desired' : 'Running instances',
				value: kubernetes ? snap.apps.filter(copy => copy.phase === 'ready').length + ' / ' + this.sim.desiredPods : snap.apps.length },
			{ label: 'Queue', value: snap.appQueue },
		], [
			{
				kind: 'choice', label: 'Stack', value: this.stack,
				choices: [{ value: 'monolith', label: 'Monolith' }, { value: 'kubernetes', label: 'Kubernetes' }],
				detail: 'Replay to compare another stack.',
				disabled: this.time > 0,
				change: value => {
					this.stack = value === 'monolith' ? 'monolith' : 'kubernetes';
					this.policy.app.auto = false;
					this.sim = new ScalingTrial(this.contract, this.policy, this.stack);
					this.sim.setDesired(this.target);
					this.refresh();
				},
			},
			...(kubernetes ? [
				{ ...choice('Reserved slots', snap.reserved, [0,1,2,3,4], v => { this.policy.committed = Number(v); }),
					disabled: this.time > 0 },
				...(hasDatabaseChallenge(this.contract) ? [
					choice('Read route', this.policy.readRoute, ['primary','public','all'], v => {
						this.policy.readRoute = v === 'all' ? 'all' : v === 'public' ? 'public' : 'primary';
					}),
					choice('Writer level', this.policy.primaryLevel, [1,2,3,4], v => { this.policy.primaryLevel = Number(v); }),
				] : []),
				choice('Scaling', this.policy.app.auto ? 'HPA' : 'Manual', ['Manual', 'HPA'], value => {
					this.policy.app.auto = value === 'HPA';
					if (!this.policy.app.auto) this.sim.setDesired(this.target);
				}),
				{
					...choice('Manual desired replicas', this.target, [1, 2, 3, 4], value => {
						this.target = Number(value);
						this.sim.setDesired(this.target);
						this.refresh();
					}),
					disabled: this.policy.app.auto,
				},
				action('Kill a ready Pod', () => { this.sim.crashApp(); this.refresh(); }, this.done),
				action('Deploy failing revision', () => this.sim.deploy(false), this.done),
				action('Deploy healthy revision', () => this.sim.deploy(true), this.done),
			] : []),
		], kubernetes ? snap.decision : snap.trace);
	}
	inspect(node: Machine) {
		if (node.id !== 'app-host' || this.stack !== 'kubernetes') return this.view();
		return panel('Compute node', this.sim.snapshot().apps.map(copy => ({
			label: 'Web Pod ' + copy.id + ' · v' + copy.revision,
			value: (copy.readinessFailed ? 'Readiness failed' : copy.phase) + (copy.remaining ? ' · ' + copy.remaining + 's' : ''),
		})));
	}
	results() {
		const snap = this.sim.snapshot();
		return [
			{ label: 'On time', value: snap.percent.toFixed(1), unit: '%' },
			{ label: 'Ready instances', value: snap.apps.filter(copy => copy.phase === 'ready').length },
			{ label: 'Lease credits', value: snap.cost.toFixed(1) },
		];
	}
	replay(keep: boolean) {
		return keep ? new ComputeDistrict(this.stack, this.policy.app.auto, this.target, this.contract) : new ComputeDistrict('kubernetes', false, 2, this.contract);
	}
}

/** The record's name for the public, whose requests enter the bay at its fiber. */
const publicTraffic = 'traffic';

/**
 * The bay of an incident: the public's fiber, one machine for every monitor and one for every part no monitor
 * names. A part that sends requests of its own stands at a fiber socket, like the public.
 */
function incidentBoard(sim: IncidentTrial) {
	const monitors = sim.circuit.monitors, visitors = fiber();
	const nodes: Machine[] = [visitors];
	const partNodes = new Map<string, Machine[]>([[publicTraffic, [visitors]]]);
	let placed = 0, sockets = 1;
	const place = (id: string, kind: Kind, label: string) => {
		const index = placed++;
		const node = machine(id, kind, label, 125 + Math.floor(index / 2) * 212, index % 2 ? 267 : 85);
		node.art = monitorArt[label];
		return node;
	};
	for (const part of sim.brief.recipe.parts) {
		const own = monitors.filter(({ id }) => id.split('.')[0] === part.id).map(({ id, monitor }) =>
			place(id, monitor.art in monitorKinds ? monitorKinds[monitor.art as keyof typeof monitorKinds] : 'app', monitor.name));
		if (!own.length && sim.circuit.starts(part.id))
			own.push({ ...machine(part.id, 'client', part.label ?? part.id, 0, 0), fiberSlot: sockets++ });
		else if (!own.length) own.push(place(part.id, 'app', part.label ?? part.id));
		nodes.push(...own);
		partNodes.set(part.id, own);
	}
	const wires = new Map<string, Connection>();
	for (const part of sim.brief.recipe.parts) {
		const target = partNodes.get(part.id)?.[0];
		// A machine that sends requests of its own is cabled to what it sends them to, and to nothing else.
		if (!target || target.kind === 'client') continue;
		for (const input of Object.values(part.inputs)) {
			if (typeof input !== 'string') continue;
			const source = partNodes.get(input.split('.')[0])?.[0];
			if (source && source.id !== target.id) wires.set(source.id + '>' + target.id, [source.id, target.id]);
		}
	}
	return deck(nodes, [...wires.values()], Math.max(1000, Math.ceil(placed / 2) * 212));
}
const monitorArt: Record<string, NonNullable<Machine['art']>> = {
	'Authoritative DNS': 'dish', 'Producer log': 'log', 'Regional index': 'search', 'Regional placement': 'object-store',
	'Independent cell': 'vault', 'Upload staging': 'object-store', 'Consumers': 'worker', 'Peer membership': 'chat',
};
const monitorKinds = { router: 'router', app: 'app', primary: 'primary', replica: 'replica', cache: 'cache', balance: 'balance' } as const;

export class IncidentDistrict extends Workshop {
	readonly brief: CaseBrief;
	private sim: IncidentTrial;
	readonly board: Board;
	constructor(id: string, design: Design = {}) {
		super();
		const brief = cases.find(item => item.id === id);
		if (!brief) throw Error('Unknown floor incident ' + id);
		this.brief = brief;
		this.sim = new IncidentTrial(brief, design, seed);
		this.board = incidentBoard(this.sim);
		for (const node of this.board.nodes) {
			const part = node.id === 'clients' ? publicTraffic : node.id.split('.')[0];
			if (!this.places.has(part)) this.places.set(part, node.id);
		}
	}
	get time() { return this.sim.time; }
	get now() { return this.sim.now; }
	get done() { return this.sim.done; }
	get traffic() { return this.sim.traffic; }
	/**
	 * The trial names its parts and the public; the bay draws a machine for each monitor, so a part's packets show
	 * at the first of its machines and the public's at the fiber.
	 */
	readonly trafficNames: MountNames = { node: id => this.places.get(id) };
	private readonly places = new Map<string, string>();
	advanceTo(ms: number) { this.sim.advanceTo(ms); }
	/** The requests a part holds wait at the first of its machines. */
	queue(node: Machine) {
		const part = node.id.split('.')[0];
		return this.places.get(part) === node.id ? this.sim.queued(part) : 0;
	}
	condition(id: string) {
		const status = this.sim.stages?.[id];
		return status?.up === false ? 'Offline' : '';
	}
	view() {
		const sim = this.sim;
		const stats = sim.brief.recipe.promises.map((promise, index) => ({
			label: promise.counter ?? promise.label, value: sim.result.scores[index].toFixed(0), unit: '%',
		}));
		stats.push({ label: 'Lease', value: '$' + sim.cost, unit: '' });
		const settings: FloorSetting[] = this.brief.dials.map(dial => {
			const first = dial.min ?? 0;
			return {
				kind: 'choice', label: dial.label, value: String(sim.design[dial.key]), detail: dial.detail,
				disabled: this.time > 0,
				choices: Array.from({ length: Math.floor((dial.max - first) / dial.step) + 1 }, (_, index) => {
					const amount = first + index * dial.step;
					return { value: String(amount), label: dial.options?.[index] ?? (amount + (dial.unit ? ' ' + dial.unit : '')) };
				}),
				change: value => { this.sim = new IncidentTrial(this.brief, { ...this.sim.design, [dial.key]: Number(value) }, seed); },
			};
		});
		const frame = sim.frames.at(-1);
		return panel(this.brief.brief, stats, settings, frame?.phase ?? 'Fault scheduled for ' + sim.start + 's');
	}
	inspect(node: Machine) {
		const status = this.sim.frames.at(-1)?.stages[node.id];
		const idle = this.sim.circuit.monitors.find(item => item.id === node.id)?.monitor.idle;
		return panel(status?.detail ?? idle ?? this.brief.brief);
	}
	replay(keep: boolean) {
		return new IncidentDistrict(this.brief.id, keep ? this.sim.design : designFor(this.brief));
	}
}
