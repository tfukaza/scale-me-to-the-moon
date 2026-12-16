import { Engine } from '../engine/engine';
import type { TrafficStay } from '../traffic';
import { BrokerQueue } from '../resources/broker';
import { fifo } from '../work-queue';
import { jobMs, type MediaJob } from '../../factory/media-jobs';
import { RegionalNetwork, type Transit } from './regions';
import { ClusterController, type Instance } from './controller';
import { admit, ServiceDirectory, stepTime, type Visit } from './services';
import { unitsOf } from './capacity';
import type { Demand, Infrastructure, Requests } from './plan';

export type InfrastructureEvent =
	| { kind: 'request'; wave: Requests }
	| { kind: 'record'; record: NonNullable<Demand['records']>[number] }
	| { kind: 'finish'; id: number; job: MediaJob; attempt: number }
	| { kind: 'arrive' | 'processed' | 'reply' | 'interrupted'; visit: Visit };

const round = (n: number) => Math.round(n * 100) / 100;
/** Mounted by a scenario on its own Engine. The parent owns the clock and traffic meters. */
export type InfrastructurePort = Pick<Engine<InfrastructureEvent>, 'traffic' | 'now' | 'allocateId' | 'schedule'>;
type BlockedPath = 'public' | 'private';
export class InfrastructureRuntime {
	readonly network: RegionalNetwork;
	readonly controller: ClusterController;
	private readonly services: ServiceDirectory;
	private readonly queues = new Map<string, BrokerQueue<MediaJob>>();
	private served = 0;
	private total = 0;
	/** A failed web visit has no delivered version, even if a Pod started work. */
	onResponse?: (
		origin: number,
		at: number,
		version?: number,
		home?: string,
		logged?: boolean,
		want?: number,
		id?: number,
		cachedAddress?: string,
		blockedPath?: BlockedPath,
		entryWorkload?: string,
		refusedBy?: string,
	) => void;
	/** Each actual private call and its return share the public request ID. */
	onDependency?: (id: number, callerRegion: string, at: number, flight: Transit, reply: boolean, deadline: number) => void;
	/** Observe the original queue ID across delivery attempts. Observers own only their payloads. */
	onJob?: (
		event: 'queued' | 'assigned' | 'retry' | 'done',
		id: number,
		at: number,
		service: string,
		host?: string,
		pod?: number,
		start?: number,
		due?: number,
	) => void;
	/** A row stores the ID of its committed write. The application owns the payload for that ID. */
	onRecord?: (packet: number, committed: number) => void;
	/** CPU reservations exclude waiting and both fiber legs. */
	onService?: (pod: number, host: string, start: number, end: number) => void;
	/** A public request or one of its downstream visits reached a Pod.
	 * Read the stay immediately. Traffic recycles it after the retention window. */
	onAdmission?: (stay: Readonly<TrafficStay>, region: string, entry: boolean) => void;
	private updated = 0;
	private original = 0;
	private logged = 0;
	private reads = 0;
	private writes = 0;
	private completed = 0;
	private first = 0;
	private retries = 0;
	private readonly versions = new Map<string, number>();
	private readonly byVersion = new Map<number, number>();
	private readonly byRegion = new Map<string, number>();
	constructor(
		readonly plan: Infrastructure,
		readonly demand: Demand,
		readonly engine: InfrastructurePort,
	) {
		this.network = new RegionalNetwork(plan, demand.faults);
		for (const batch of demand.jobs ?? []) {
			const region = batch.region ?? plan.regions[0].id;
			if (!this.queues.has(region))
				this.queues.set(
					region,
					new BrokerQueue<MediaJob>({
						capacity: 1000,
						policy: fifo,
						ack: 'commit',
						deliveries: 5,
					}),
				);
		}
		this.controller = new ClusterController(
			plan,
			this.network,
			() => this.engine.allocateId(),
			(p, at) => {
				if (!p.job) return;
				const job = p.job;
				this.traffic.end(job.id, at, true);
				const region = p.node.spec.region;
				if (this.queues.get(region)!.fail(job, at) === 'retry') {
					this.retries++;
					this.onJob?.('retry', job.id, at, job.kind, p.node.spec.id);
					this.traffic.enqueue({ id: job.id, kind: 'job' }, 'queue-' + region, at);
				}
				p.job = undefined;
			},
			demand.prices,
		);
		this.services = new ServiceDirectory(this.controller);
		this.controller.step(0, this.depth);
		for (const record of demand.records ?? []) this.engine.schedule(record.at * 1000, { kind: 'record', record });
	}
	get traffic() {
		return this.engine.traffic;
	}
	get now() {
		return this.engine.now;
	}
	close() {
		this.controller.charge();
	}
	private readonly depth = (service: string, region: string) => {
		let count = 0;
		const queue = this.queues.get(region);
		if (!queue) return count;
		for (const job of queue.jobs) if (job.kind === service && job.state === 'waiting') count++;
		return count;
	};
	open(second: number) {
		const at = second * 1000;
		for (const batch of this.demand.jobs ?? [])
			if (second === batch.at) {
				const region = batch.region ?? this.plan.regions[0].id;
				const queue = this.queues.get(region)!;
				for (let i = 0; i < batch.count; i++) {
					const id = this.engine.allocateId();
					if (
						queue.admit({
							id,
							key: id,
							sizeMB: 1,
							origin: at,
							workMs: batch.workMs,
							eligible: at,
							attempts: 0,
							state: 'waiting',
							kind: batch.service,
							cls: batch.gpu ? 'gpu' : '',
						})
					) {
						this.traffic.enqueue({ id, kind: 'job' }, 'queue-' + region, at);
						this.onJob?.('queued', id, at, batch.service);
					}
				}
			}
		if (second > 0) this.controller.step(second, this.depth);
		for (const wave of this.demand.requests ?? [])
			if (second >= wave.at && second < wave.until)
				for (let i = 0; i < wave.rate; i++)
					this.engine.schedule(at + (i * 1000) / wave.rate, { kind: 'request', wave });
		this.dispatch(at);
	}
	private dispatch(at: number) {
		for (const p of this.controller.pods.values()) {
			const g = p.group,
				w = g.spec;
			if (w.image !== 'ffmpeg' || p.phase !== 'ready' || p.job) continue;
			const job = this.queues.get(w.region)?.take(at, (j) => j.kind === w.service && (j.cls !== 'gpu' || w.gpu));
			if (!job) continue;
			p.job = job;
			const packet = { id: job.id, kind: 'job' as const, key: job.key };
			this.traffic.dequeue(job.id, at);
			const start = at + 4;
			const end = start + Math.ceil(jobMs(job) / Math.sqrt(w.units));
			this.onJob?.('assigned', job.id, at, job.kind, p.node.spec.id, p.id, start, end);
			this.traffic.count('queue-' + w.region + '>' + p.node.spec.id);
			this.traffic.leg(packet, 'queue-' + w.region, p.node.spec.id, at, start);
			this.traffic.stay(packet, p.node.spec.id, start, start, end);
			this.engine.schedule(end, { kind: 'finish', id: p.id, job, attempt: job.attempts });
		}
	}
	private fail(v: Visit, at: number, blockedPath?: BlockedPath, refusedBy?: string) {
		this.traffic.end(v.id, at, true);
		if (!v.record)
			this.onResponse?.(v.origin, at, undefined, v.home, false, v.want, v.id, v.cachedAddress, blockedPath, v.entryWorkload, refusedBy);
	}
	private send(v: Visit, at: number, caller: Instance | undefined, callee: Instance, reply: boolean) {
		const home = caller?.group.spec.region ?? v.home;
		const target = callee.group.spec.region;
		const slot = stepTime(this.network, reply ? target : home, reply ? home : target, at, caller, callee);
		if (!slot) return this.fail(v, at, caller ? 'private' : 'public');
		// A future interruption or timeout must not turn the sender red before
		// dispatch. Traffic.end clips the attempted crossing on the actual tick.
		const flight = (slot.interrupted ?? slot.due) > v.deadline ? { ...slot, interrupted: v.deadline } : slot;
		const from = caller?.node.spec.id ?? 'fiber-' + v.home;
		const to = callee.node.spec.id;
		if (reply) this.traffic.countReply(from + '>' + to);
		else this.traffic.count(from + '>' + to);
		this.traffic.leg(v, from, to, at, flight.due, reply);
		if (caller && !v.record) this.onDependency?.(v.id, home, at, flight, reply, v.deadline);
		this.engine.schedule(flight.interrupted ?? flight.due, {
			kind: flight.interrupted !== undefined ? 'interrupted' : reply ? 'reply' : 'arrive',
			visit: v,
		});
	}
	private route(v: Visit, service: string, at: number, region: string) {
		const previous = v.path.at(-1)?.pod;
		const slash = service.indexOf('/');
		const target = slash < 0 ? region : service.slice(0, slash);
		const pod = this.services.select(target, service.slice(slash + 1));
		if (service === v.via) v.via = undefined;
		if (!pod || v.path.length >= 6 || v.path.some((s) => s.pod === pod)) return this.fail(v, at);
		if (!previous) v.entryWorkload = pod.group.spec.id;
		v.path.push({ pod, epoch: pod.epoch });
		this.send(v, at, previous, pod, false);
	}
	private entry = '';
	private readonly healthy = (region: string) => this.services.ready(region, this.entry);
	handle(at: number, e: InfrastructureEvent) {
		if (e.kind === 'finish') {
			const p = this.controller.pods.get(e.id);
			// A restarted container can receive the same job again on the same Pod.
			if (!p || p.job !== e.job || e.attempt !== e.job.attempts) return;
			this.queues.get(p.node.spec.region)!.settle(e.job);
			p.job = undefined;
			p.finished++;
			p.group.completed++;
			this.traffic.end(e.job.id, at, false);
			this.completed++;
			if (!this.first) this.first = at;
			if (p.group.batch) this.controller.remove(p, at);
			// Observers see the released slot before any other job is assigned.
			this.onJob?.('done', e.job.id, at, e.job.kind, p.node.spec.id, p.id);
			this.dispatch(at);
			return;
		}
		if (e.kind === 'request' || e.kind === 'record') {
			const record = e.kind === 'record' ? e.record : undefined;
			const wave = e.kind === 'request' ? e.wave : undefined;
			if (!record) this.total++;
			this.entry = record?.service ?? wave!.service;
			const home = record?.region ?? this.network.ingress(at, this.healthy, this.entry);
			if (!home) {
				if (!record) this.onResponse?.(at, at, undefined, undefined, false, wave?.version, undefined, this.network.cachedAddress);
				return;
			}
			const v: Visit = {
				id: this.engine.allocateId(),
				kind: record?.action === 'write' ? 'edit' : 'read',
				origin: at,
				deadline: at + (wave?.deadline ?? 900),
				home,
				cachedAddress: record ? undefined : this.network.cachedAddress,
				want: wave?.version,
				via: wave?.via,
				record: record?.action,
				key: record?.key,
				path: [],
			};
			this.route(v, record?.service ?? wave!.service, at, home);
			return;
		}
		const v = e.visit;
		if (e.kind === 'interrupted' || at > v.deadline) return this.fail(v, at);
		const last = v.path.at(-1);
		if (!last) {
			if (v.via || !this.network.publicUp(v.home, at)) return this.fail(v, at);
			this.traffic.end(v.id, at, false);
			if (v.record === 'read') this.reads++;
			else if (v.record === 'write') this.writes++;
			else {
				this.served++;
				this.onResponse?.(v.origin, at, v.version, v.home, v.logged, v.want, v.id, v.cachedAddress, undefined, v.entryWorkload);
				if (v.logged) this.logged++;
				if (v.want === 2 && v.version === v.want) this.updated++;
				if (v.want === 1 && v.version === v.want) this.original++;
				this.byVersion.set(v.version!, 1 + (this.byVersion.get(v.version!) ?? 0));
				this.byRegion.set(v.home, 1 + (this.byRegion.get(v.home) ?? 0));
			}
			return;
		}
		const p = last.pod,
			w = p.group.spec;
		if (!this.controller.pods.has(p.id) || p.epoch !== last.epoch) return this.fail(v, at);
		if (e.kind === 'arrive') {
			const slot = admit(p, at, v.deadline);
			const stay = this.traffic.stay(
				v, p.node.spec.id, at, slot?.start ?? at, slot?.end ?? at, slot ? undefined : { rejected: true },
			);
			if (!v.record) this.onAdmission?.(stay, w.region, v.path.length === 1);
			if (!slot) {
				return this.fail(v, at, undefined, w.id);
			}
			this.onService?.(p.id, p.node.spec.id, slot.start, slot.end);
			this.engine.schedule(slot.end, { kind: 'processed', visit: v });
			return;
		}
		if (e.kind === 'processed') {
			v.version ??= p.version;
			if (w.sidecar || this.agent(p)) v.logged = true;
			if (w.calls) return this.route(v, w.calls, at, w.region);
			if (v.record) {
				if (w.image !== 'postgresql') return this.fail(v, at);
				const key = JSON.stringify([w.region, w.service, v.key]);
				if (v.record === 'write') {
					if (!p.disk?.write(key, v.id, at)) return this.fail(v, at);
					this.versions.set(key, v.id);
					this.onRecord?.(v.id, v.id);
				} else {
					const stored = p.disk?.read(key);
					if (stored === undefined || stored !== this.versions.get(key)) return this.fail(v, at);
					this.onRecord?.(v.id, stored);
				}
			}
		}
		v.path.pop();
		const caller = v.path.at(-1)?.pod;
		this.send(v, at, caller, p, true);
	}
	private agent(p: Instance) {
		for (const g of this.controller.groups)
			if (g.spec.image === 'otel')
				for (const a of g.pods.values()) if (a.node === p.node && a.phase === 'ready') return true;
		return false;
	}
	/** Job observers only need depth, including between controller ticks. */
	get waiting() {
		let depth = 0;
		for (const queue of this.queues.values()) depth += queue.depth;
		return depth;
	}
	snapshot() {
		const c = this.controller,
			l = c.ledger;
		let pending = 0,
			ready = 0,
			desired = 0,
			used = 0,
			capacity = 0;
		const groups = c.groups.map((g) => {
			pending += g.pending.length;
			ready += g.ready;
			desired += g.desired;
			return {
				id: g.spec.id,
				desired: g.desired,
				ready: g.ready,
				version: g.version,
				completed: g.completed,
				pending: g.pending.length,
				reason: g.pending[0] ?? '',
				volume: g.disk && {
					zone: g.disk.zone,
					size: g.disk.size,
					capacity: g.disk.capacity,
					attached: g.disk.attached,
				},
			};
		});
		const nodes = c.nodes.map((n) => {
			used += n.used;
			if (n.phase === 'ready') capacity += n.managed ? n.used : n.size;
			const pods = [];
			let offset = 0;
			for (const p of c.pods.values())
				if (p.node === n) {
					pods.push({
						id: p.id,
						group: p.group.spec.id,
						offset,
						image: p.group.spec.image,
						phase: p.phase,
						units: unitsOf(p.group.spec),
						sidecar: p.group.spec.sidecar,
						version: p.version,
						busy: !!p.job || p.processor.free > this.now,
						restarts: p.restarts,
						createdAt: p.createdAt,
						restartedAt: p.restartedAt,
					});
					offset += unitsOf(p.group.spec);
				}
			return {
				id: n.spec.id,
				region: n.spec.region,
				phase: n.phase,
				signalAt: n.signalAt,
				acknowledgedAt: n.acknowledgedAt,
				taint: n.taint,
				seconds: n.phase === 'starting' ? Math.ceil((n.until - this.now) / 1000) : 0,
				ingress: this.traffic.flow.get('fiber-' + n.spec.region + '>' + n.spec.id) ?? 0,
				dispatched: this.traffic.flow.get('queue-' + n.spec.region + '>' + n.spec.id) ?? 0,
				used: n.used,
				size: n.size,
				managed: n.managed,
				pods,
			};
		});
		const districts = this.plan.regions.map((r) => ({
			id: r.id,
			waiting: this.queues.get(r.id)?.depth,
			up: !this.network.down('region', r.id, this.now),
			fiber: this.network.publicUp(r.id, this.now),
			served: this.byRegion.get(r.id) ?? 0,
		}));
		return {
			now: this.now,
			waiting: this.waiting,
			prices: { ...l.prices },
			groups,
			nodes,
			districts,
			links: this.plan.links.map((l) => this.network.available(l, this.now)),
			used,
			capacity,
			ready,
			desired,
			pending,
			peakPending: c.maxPending,
			completed: this.completed,
			first: this.first,
			served: this.served,
			total: this.total,
			updated: this.updated,
			original: this.original,
			logged: this.logged,
			service: this.total ? (100 * this.served) / this.total : 0,
			versions: Object.fromEntries(this.byVersion),
			reads: this.reads,
			writes: this.writes,
			replacements: c.replacements,
			crashes: c.crashes,
			retries: this.retries,
			cost: round(l.total(this.network)),
			rent: round(l.rent),
			purchase: round(l.purchase),
			idle: round(l.idle),
			managed: round(l.managed),
			storage: round(l.storage),
			transfer: round(this.network.cost),
			crossings: this.network.transfers,
		};
	}
}
/** Default standalone adapter for infrastructure chapters. No additional clock when embedded. */
export class InfrastructureRun extends InfrastructureRuntime {
	declare readonly engine: Engine<InfrastructureEvent>;
	constructor(plan: Infrastructure, demand: Demand, seed = 7143) {
		const engine = new Engine<InfrastructureEvent>(
			{
				open: (second) => {
					this.open(second);
					return undefined;
				},
				close: () => {
					this.close();
					this.traffic.roll();
				},
				handle: (at, event) => this.handle(at, event),
			},
			seed,
			{ durationMs: demand.duration * 1000 },
		);
		super(plan, demand, engine);
	}
	advanceTo(at: number) {
		this.engine.advanceTo(at);
	}
}
export type InfrastructureFrame = ReturnType<InfrastructureRun['snapshot']>;
