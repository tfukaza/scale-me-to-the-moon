import { Engine } from '../engine/engine';
import type { TrafficLeg, TrafficStay } from '../traffic';
import { BrokerQueue } from '../resources/broker';
import { fill, lookup } from '../resources/cache';
import { fifo } from '../work-queue';
import { jobMs, type MediaJob } from '../../factory/media-jobs';
import { RegionalNetwork, type AddressLookup, type Transit } from './regions';
import { ClusterController, type Instance, type PodCopy } from './controller';
import { admit, ServiceDirectory, stepTime, type RecordWork, type RefusalProbe, type Visit } from './services';
import { unitsOf } from './capacity';
import type { Demand, Infrastructure, Requests } from './plan';

export type InfrastructureEvent =
	| { kind: 'request'; wave: Requests }
	| { kind: 'record'; record: NonNullable<Demand['records']>[number] }
	| { kind: 'finish'; id: number; job: MediaJob; attempt: number }
	| { kind: 'waitDeadline'; leader: number; visit: Visit }
	| { kind: 'arrive' | 'processed' | 'reply' | 'interrupted' | 'packet-loss'; visit: Visit };

const round = (n: number) => Math.round(n * 100) / 100;
/** Mounted by a scenario on its own Engine. The parent owns the clock and traffic meters. */
export type InfrastructurePort = Pick<Engine<InfrastructureEvent>, 'traffic' | 'now' | 'allocateId' | 'schedule'> &
	Partial<Pick<Engine<InfrastructureEvent>, 'linkLoss'>>;
type BlockedPath = 'public' | 'private';
interface SharedRead {
	id: number;
	pod: Instance;
	target: string;
	key: string;
	waiters?: Set<Visit>;
}
/** Requests can reach the same deadline through different faults. Record
 * the event that actually ended service, independently of configuration. */
export type VisitMiss = 'skipped' | 'interrupted' | 'deadline' | 'offline' | 'empty';
export type CopyFailure = 'unavailable' | 'refused' | 'interrupted' | 'offline' | 'deadline';
export class InfrastructureRuntime {
	readonly network: RegionalNetwork;
	readonly controller: ClusterController;
	private readonly services: ServiceDirectory;
	private readonly queues = new Map<string, BrokerQueue<MediaJob>>();
	private readonly byCaller = new WeakMap<Instance, Map<string, SharedRead>>();
	private readonly byLeader = new Map<number, SharedRead>();
	private served = 0;
	private total = 0;
	/** After placement and before servicing requests in this interval. */
	onPlacement?: (at: number) => void;
	/** The actual wire reservation. Copy any fields needed after Traffic recycles the leg. */
	onLeg?: (leg: Readonly<TrafficLeg>, flight: Transit, copy?: boolean, payload?: number) => void;
	/** One public read at dispatch. A lookup can fail before it acquires
	 * a packet ID. The chosen Pod can refuse or disappear before admission. */
	onDispatch?: (at: number, due: number, service: string, id?: number, host?: string, pod?: number,
		request?: Pick<Visit, 'key' | 'want' | 'via'>) => void;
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
		lookup?: AddressLookup,
		miss?: VisitMiss,
		failedService?: string,
	) => void;
	/** Each actual private call and its return share the public request ID. */
	onDependency?: (id: number, callerRegion: string, at: number, flight: Transit, reply: boolean, deadline: number) => void;
	/** Observe the original queue ID across delivery attempts. Observers own only their payloads. */
	onJob?: (
		event: 'queued' | 'assigned' | 'retry' | 'discarded' | 'done',
		id: number,
		at: number,
		service: string,
		host?: string,
		pod?: number,
		start?: number,
		due?: number,
	) => void;
	/** Keep simultaneous reads of the same key distinct, even without a route. */
	onRecordDispatch?: (record: NonNullable<Demand['records']>[number], deadline: number,
		packet?: number, pod?: number, work?: Readonly<RecordWork>) => void;
	/** A row stores the ID of its committed write. The application owns the payload for that ID. */
	onRecord?: (packet: number, committed: number, at: number, pod: Instance, key: string) => void;
	/** Storage completion and delivery to the writer are different events. */
	onRecordReply?: (packet: number, at: number) => void;
	onRecordFailure?: (packet: number, at: number, cause: string, service?: string) => void;
	onRecordAdmission?: (stay: Readonly<TrafficStay>, pod: number, lane?: number) => void;
	refusals?: RefusalProbe;
	/** The caller resolved a key locally or selected a service before admission. */
	onLookupRead?: (packet: number, at: number, caller: Instance, target: string | undefined, copy?: Readonly<PodCopy>,
		leader?: number) => void;
	/** A joined caller stops waiting on success, failure or its own deadline. */
	onWaitEnd?: (at: number, caller: Instance) => void;
	/** The reply actually reached the caller. A disabled cache has no local copy. */
	onLookupReturn?: (packet: number, at: number, key: string, copy?: Readonly<PodCopy>) => void;
	/** Replication owns a separate packet. It never acknowledges the writer. */
	onCopy?: (stage: 'publish' | 'apply' | 'failed', id: number, at: number, key: string, revision?: number,
		owner?: number, failure?: CopyFailure) => void;
	/** CPU reservations exclude waiting and both fiber legs. */
	onService?: (pod: number, host: string, start: number, end: number) => void;
	/** A public request or one of its downstream visits reached a Pod.
	 * Read the stay immediately. Traffic recycles it after the retention window. */
	onAdmission?: (stay: Readonly<TrafficStay>, region: string, entry: boolean, pod: number, lane?: number) => void;
	private updated = 0;
	private original = 0;
	private logged = 0;
	private reads = 0;
	private writes = 0;
	private completed = 0;
	private first = 0;
	private retries = 0;
	private readonly versions = new Map<string, { write: number; revision?: number }>();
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
				const reads = this.byCaller.get(p);
				if (reads) for (const read of reads.values()) this.release(read.id, at, undefined, 'offline');
				if (!p.job) return;
				const job = p.job;
				this.traffic.end(job.id, at, true);
				const region = p.node.spec.region;
				const retry = this.queues.get(region)!.fail(job, at) === 'retry';
				if (retry) this.retries++;
				// Even a final loss releases the worker. Observers must cut
				// its reservation without recording another broker admission.
				this.onJob?.(retry ? 'retry' : 'discarded', job.id, at, job.kind, p.node.spec.id, p.id);
				if (retry) this.traffic.enqueue({ id: job.id, kind: 'job' }, 'queue-' + region, at);
				p.job = undefined;
			},
			demand.prices,
		);
		this.controller.step(0, this.depth);
		this.services = new ServiceDirectory(this.controller);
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
		if (second > 0) {
			this.controller.step(second, this.depth);
			this.services.refresh();
		}
		this.onPlacement?.(at);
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
	/** The physical read owns one reservation, one reply and at most one
	 * fill. Waiters retain their own return stacks, deadlines and targets. */
	private release(id: number, at: number, version?: number, miss?: VisitMiss, refusedBy?: string, failedService?: string) {
		const read = this.byLeader.get(id);
		if (!read) return;
		this.byLeader.delete(id);
		this.byCaller.get(read.pod)!.delete(read.key);
		if (!read.waiters) return;
		for (const v of read.waiters) {
			this.onWaitEnd?.(at, read.pod);
			if (at >= v.deadline) this.fail(v, at, undefined, undefined, 'deadline');
			else if (version === undefined) this.fail(v, at, undefined, refusedBy, miss, failedService);
			else {
				this.traffic.dequeue(v.id, at);
				v.version = version;
				v.path.pop();
				this.send(v, at, v.path.at(-1)?.pod, read.pod, true);
			}
		}
	}
	private fail(v: Visit, at: number, blockedPath?: BlockedPath, refusedBy?: string, miss?: VisitMiss, missing?: string) {
		if (v.reading) this.release(v.id, at, undefined, miss, refusedBy, missing ?? v.path.at(-1)?.pod.group.spec.service);
		this.traffic.end(v.id, at, true);
		if (v.work) {
			v.work.cause ??= missing || !v.entryWorkload ? 'unrouted' : miss === 'deadline' ? 'deadline' : 'interrupted';
			v.work.causeAt = at;
		}
		if (v.publisher) this.onCopy?.('failed', v.id, at, String(v.key), v.revision, undefined,
			missing || miss === 'skipped' || miss === 'empty' ? 'unavailable' : miss ?? (blockedPath ? 'interrupted' : 'refused'));
		else if (v.record) this.onRecordFailure?.(v.id, at, v.work?.cause ?? 'interrupted',
			missing ?? v.path.at(-1)?.pod.group.spec.service);
		if (!v.record)
			this.onResponse?.(v.origin, at, undefined, v.home, false, v.want, v.id, v.cachedAddress,
				blockedPath, v.entryWorkload, refusedBy, v.lookup, miss, missing ?? v.path.at(-1)?.pod.group.spec.service);
	}
	private send(v: Visit, at: number, caller: Instance | undefined, callee: Instance, reply: boolean) {
		const home = caller?.group.spec.region ?? v.home;
		const target = callee.group.spec.region;
		const slot = stepTime(this.network, reply ? target : home, reply ? home : target, at, caller, callee);
		if (!slot) return this.fail(v, at, caller ? 'private' : 'public');
		// A future interruption or timeout must not turn the sender red before
		// dispatch. Traffic.end clips the attempted crossing on the actual tick.
		const timed = (slot.interrupted ?? slot.due) > v.deadline ? { ...slot, interrupted: v.deadline } : slot;
		const from = caller?.node.spec.id ?? 'fiber-' + v.home;
		const to = callee.node.spec.id;
		const dropped = this.engine.linkLoss?.drops(reply ? to : from, reply ? from : to) && timed.interrupted === undefined;
		const flight = dropped ? { ...timed, interrupted: timed.due } : timed;
		if (reply) this.traffic.countReply(from + '>' + to);
		else this.traffic.count(from + '>' + to);
		const leg = this.traffic.leg(v, from, to, at, flight.due, reply);
		// A ticket carries its address. Only a save, a publication or
		// a resolved read carries the data itself. Never use v.want here.
		const payload = v.record === 'write' ? (reply ? undefined : v.revision)
			: reply && v.key !== undefined ? v.version : undefined;
		this.onLeg?.(leg, flight, !!v.publisher, payload);
		if (caller && !v.record) this.onDependency?.(v.id, home, at, flight, reply, v.deadline);
		this.engine.schedule(flight.interrupted ?? flight.due, {
			kind: dropped ? 'packet-loss' : flight.interrupted !== undefined ? 'interrupted' : reply ? 'reply' : 'arrive',
			visit: v,
		});
	}
	private route(v: Visit, service: string, at: number, region: string) {
		const previous = v.path.at(-1)?.pod ?? v.publisher;
		const slash = service.indexOf('/');
		const target = slash < 0 ? region : service.slice(0, slash);
		const name = service.slice(slash + 1);
		const pod = this.services.select(target, name);
		if (!v.record && !v.path.length)
			this.onDispatch?.(at, v.deadline, name, v.id, pod?.node.spec.id, pod?.id, v);
		if (service === v.via) v.via = undefined;
		if (!pod || v.path.length >= 6 || v.path.some((s) => s.pod === pod))
			return this.fail(v, at, undefined, undefined, undefined, name);
		if (!previous) v.entryWorkload = pod.group.spec.id;
		v.path.push({ pod, epoch: pod.epoch });
		this.send(v, at, previous, pod, false);
	}
	private publish(p: Instance, service: string, write: Visit, at: number) {
		const copy: Visit = {
			id: this.engine.allocateId(), kind: 'edit', record: 'write', origin: at, deadline: at + 900,
			key: write.key, revision: write.revision, publisher: p, home: p.group.spec.region, path: [],
		};
		this.onCopy?.('publish', copy.id, at, String(copy.key), copy.revision, write.id);
		this.route(copy, service, at, copy.home);
	}
	private entry = '';
	private readonly healthy = (region: string) => this.services.ready(region, this.entry);
	handle(at: number, e: InfrastructureEvent) {
		if (e.kind === 'waitDeadline') {
			const read = this.byLeader.get(e.leader);
			if (read?.waiters?.delete(e.visit)) {
				this.onWaitEnd?.(at, read.pod);
				this.fail(e.visit, at, undefined, undefined, 'deadline');
			}
			return;
		}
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
			this.entry = record?.via ?? record?.service ?? wave!.service;
			const home = record?.region ?? this.network.ingress(at, this.healthy, this.entry);
			const lookup = record ? undefined : this.network.lastLookup;
			const deadline = at + (wave?.deadline ?? 900);
			if (!home) {
				if (record) this.onRecordDispatch?.(record, deadline);
				if (!record) {
					this.onDispatch?.(at, deadline, this.entry, undefined, undefined, undefined,
						{ key: wave?.key, via: wave?.via, want: wave?.version });
					this.onResponse?.(at, at, undefined, undefined, false, wave?.version, undefined,
						this.network.cachedAddress, undefined, undefined, undefined, lookup);
				}
				return;
			}
			const v: Visit = {
				id: this.engine.allocateId(),
				kind: record?.action === 'write' ? 'edit' : 'read',
				origin: at,
				deadline,
				home,
				cachedAddress: record ? undefined : this.network.cachedAddress,
				lookup,
				want: wave?.version,
				via: wave?.via,
				record: record?.action,
				key: record?.key ?? wave?.key,
				target: record?.via ? record.service : undefined,
				revision: record?.version,
				path: [],
			};
			if (record && this.onRecordDispatch) v.work = {};
			this.route(v, this.entry, at, home);
			if (record) this.onRecordDispatch?.(record, deadline, v.id, v.path[0]?.pod.id, v.work);
			return;
		}
		const v = e.visit;
		if (e.kind === 'packet-loss') {
			this.traffic.end(v.id, at, true);
			this.engine.schedule(Number.isFinite(v.deadline) ? Math.max(at, v.deadline) : at + 250, { kind: 'interrupted', visit: v });
			return;
		}
		if (e.kind === 'interrupted' || at > v.deadline)
			return this.fail(v, at, undefined, undefined, at >= v.deadline ? 'deadline' : 'interrupted');
		const last = v.path.at(-1);
		if (!last) {
			if (v.via || !this.network.publicUp(v.home, at))
				return this.fail(v, at, undefined, undefined, v.via ? 'skipped' : 'interrupted');
			this.traffic.end(v.id, at, false);
			if (v.record) this.onRecordReply?.(v.id, at);
			if (v.record === 'read') this.reads++;
			else if (v.record === 'write') this.writes++;
			else {
				this.served++;
				this.onResponse?.(v.origin, at, v.version, v.home, v.logged, v.want, v.id, v.cachedAddress,
					undefined, v.entryWorkload, undefined, v.lookup);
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
		if (!this.controller.pods.has(p.id) || p.epoch !== last.epoch)
			return this.fail(v, at, undefined, undefined, 'offline');
		if (e.kind === 'arrive') {
			const slot = admit(p, at, v.deadline, v.work, this.refusals, v.id);
			const stay = this.traffic.stay(
				v, p.node.spec.id, at, slot?.start ?? at, slot?.end ?? at, slot ? undefined : { rejected: true },
			);
			if (v.record) this.onRecordAdmission?.(stay, p.id, slot?.lane);
			else this.onAdmission?.(stay, w.region, v.path.length === 1, p.id, slot?.lane);
			if (!slot) {
				return this.fail(v, at, undefined, w.id);
			}
			this.onService?.(p.id, p.node.spec.id, slot.start, slot.end);
			this.engine.schedule(slot.end, { kind: 'processed', visit: v });
			return;
		}
		if (e.kind === 'processed') {
			// A deployed image version says nothing about the contents of a row.
			if (v.key === undefined) v.version ??= p.version;
			if (w.sidecar || this.agent(p)) v.logged = true;
			if (v.target) {
				const service = v.target;
				v.target = undefined;
				return this.route(v, service, at, w.region);
			}
			// A keyed endpoint may offer a direct lookup alongside its
			// normal downstream operation. Both still use service discovery.
			const direct = v.key !== undefined && w.lookup && v.via === w.lookup.service;
			if (w.calls && !direct) return this.route(v, w.calls, at, w.region);
			if (v.record || v.reading) {
				if (w.image !== 'postgresql') return this.fail(v, at);
				const key = JSON.stringify([w.region, w.service, v.key]);
				if (v.record === 'write') {
					// Publication IDs increase in commit order. A delayed apply
					// cannot move the standby back behind a newer applied edit.
					if (v.publisher && (this.versions.get(key)?.write ?? 0) > v.id) return this.fail(v, at);
					if (w.readOnly && !v.publisher) {
						if (v.work) v.work.cause = 'read-only';
						return this.fail(v, at);
					}
					if (!p.disk?.write(key, v.id, at)) {
						if (v.work) v.work.cause = 'full';
						return this.fail(v, at);
					}
					this.versions.set(key, { write: v.id, revision: v.revision });
					if (v.publisher) {
						this.traffic.end(v.id, at, false);
						this.onCopy?.('apply', v.id, at, String(v.key), v.revision);
						return;
					}
					this.onRecord?.(v.id, v.id, at, p, String(v.key));
					if (w.replicateTo) this.publish(p, w.replicateTo, v, at);
				} else {
					const stored = p.disk?.read(key);
					const latest = this.versions.get(key);
					if (stored === undefined || stored !== latest?.write) {
						if (v.work) v.work.cause = stored === undefined ? 'empty' : 'stale';
						return this.fail(v, at, undefined, undefined, stored === undefined ? 'empty' : undefined);
					}
					if (v.reading) {
						if (latest.revision === undefined) return this.fail(v, at);
						v.version = latest.revision;
					}
					this.onRecord?.(v.id, stored, at, p, String(v.key));
				}
			} else if (v.key !== undefined) {
				if (!w.lookup) return this.fail(v, at);
				const key = String(v.key);
				const copy = p.cache && lookup(p.cache, key, at);
				if (!copy) {
					const pending = w.lookup.coalesce ? this.byCaller.get(p) : undefined;
					const active = pending?.get(key);
					if (active) {
						if (direct) v.via = undefined;
						(active.waiters ??= new Set()).add(v);
						this.onLookupRead?.(v.id, at, p, active.target, undefined, active.id);
						this.traffic.enqueue(v, p.node.spec.id, at);
						this.engine.schedule(v.deadline, { kind: 'waitDeadline', leader: active.id, visit: v }, 'deadline');
						return;
					}
					v.reading = true;
					// Resolve before sending. A ready service owns the result,
					// including an empty row, an old revision or a refusal.
					const { service, first = service, standby, balance } = w.lookup;
					let target = first;
					if (standby && standby !== first) {
						const ready = this.services.ready(w.region, first);
						if ((!ready || (balance && p.standbyNext)) && this.services.ready(w.region, standby))
							target = standby;
						// Advance only on a dispatched table call, independent of
						// the result. A single ready reader leaves the other next.
						if (balance && (ready || target === standby)) p.standbyNext = target === first;
					}
					if (w.lookup.coalesce) {
						const read: SharedRead = { id: v.id, pod: p, target, key };
						if (pending) pending.set(key, read);
						else this.byCaller.set(p, new Map([[key, read]]));
						this.byLeader.set(v.id, read);
					}
					this.onLookupRead?.(v.id, at, p, target);
					if (v.via === service) v.via = target;
					return this.route(v, target, at, w.region);
				}
				this.onLookupRead?.(v.id, at, p, undefined, copy);
				// A direct open has fulfilled its requested lookup locally.
				if (direct) v.via = undefined;
				v.version = copy.revision;
			}
		} else if (v.reading && w.lookup && v.version !== undefined) {
			// A copy is usable only after its return reaches the calling Pod.
			v.reading = false;
			const key = String(v.key);
			const copy = w.lookup.maxAgeMs > 0
				? { revision: v.version, available: at, expires: at + w.lookup.maxAgeMs } : undefined;
			if (copy) fill(p.cache ??= new Map(), key, copy, at, 1000);
			this.onLookupReturn?.(v.id, at, key, copy);
			if (w.lookup.coalesce) this.release(v.id, at, v.version);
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
			{ durationMs: demand.duration * 1000, linkLoss: demand.linkLoss },
		);
		super(plan, demand, engine);
	}
	advanceTo(at: number) {
		this.engine.advanceTo(at);
	}
}
export type InfrastructureFrame = ReturnType<InfrastructureRun['snapshot']>;
