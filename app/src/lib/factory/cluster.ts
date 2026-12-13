import { Engine } from '../game/engine/engine';
import { Wakes } from '../game/engine/wakes';
import { BrokerQueue, type Delivery } from '../game/resources/broker';
import { ScaleSignal } from '../game/resources/copies';
import { WorkerSlots, type WorkerSlot } from '../game/resources/workers';
import { messageHopMs, type Packet } from '../game/traffic';
import { fifo } from '../game/work-queue';
import { demandAt, duration } from './scaling';
import { machines } from './topology';

export const hostSlots = [0, 1, 2] as const;
export type HostSlot = (typeof hostSlots)[number];
export type HostKind = 'on-prem' | 'cloud';
export type Pool = 'general' | 'render';
export type Taint = 'NoSchedule' | 'NoExecute';
export type Workload = 'web' | 'render';
export type PodPhase = 'pending' | 'starting' | 'ready' | 'draining' | 'failed';
export const workloads = ['web', 'render'] as const;
export const hostCapacity = { cpu: 4, memory: 8 };
export const clusterBudget = 30;
const purchase = 18;
const cloudTenthsPerSecond = 4;
const boot = { 'on-prem': 8, cloud: 3 } satisfies Record<HostKind, number>;
const podBoot = 5;
const second = 1000;
/** A web request waits at most this long for its reply before the visitor gives up. */
const webDeadlineMs = 200;
/** One render job occupies a render Pod for this long. */
const renderMs = 1000;
/**
 * The places the cluster's packets travel between. A floor that shows the cluster uses these ids: visitors
 * reach the Service, which hands each request to a node with a ready web Pod, and the render queue hands each
 * job to a node with a free render Pod.
 */
export const clusterPlaces = { clients: 'clients', service: 'web', queue: 'render' } as const;
export const hostId = (slot: HostSlot) => 'node-' + (slot + 1);
const { clients, service, queue } = clusterPlaces;
const nodeIds = hostSlots.map(hostId);
const entryCable = clients + '>' + service;
const webCables = nodeIds.map(id => service + '>' + id);
const renderCables = nodeIds.map(id => queue + '>' + id);
type RenderJob = Delivery;
type RenderQueue = BrokerQueue<RenderJob>;
type RenderSlot = WorkerSlot<RenderJob, RenderQueue>;
type ClusterEvent = { readonly kind: 'jobs-due' | 'handout' };
const jobsDue: ClusterEvent = { kind: 'jobs-due' }, handout: ClusterEvent = { kind: 'handout' };
const batch = { 12: 36, 42: 18 } as Readonly<Partial<Record<number, number>>>;
export const totalRenderJobs = 54;
export const workloadSpec = {
	web: { name: 'Web', cpu: 1, memory: 2, maximum: 4 },
	render: { name: 'Render', cpu: 1, memory: 4, maximum: 3 },
} as const;

interface Host {
	slot: HostSlot;
	kind: HostKind;
	phase: 'starting' | 'ready' | 'offline';
	readyAt: number;
	pool: Pool;
	taint: Taint | null;
}

interface Template {
	revision: number;
	selector: Pool | null;
	tolerations: readonly Taint[];
	healthy: boolean;
}

interface Pod {
	id: number;
	workload: Workload;
	host: HostSlot | null;
	template: Template;
	phase: PodPhase;
	/** The second a starting Pod is ready, or a draining one leaves. */
	until: number;
	/** When the web requests it has accepted are done, in ms. */
	freeAt: number;
	/** When each reply it still owes leaves it. Those are lost if the Pod is removed first. */
	owed: number[];
	/** Where a ready render Pod's job runs. */
	slot?: RenderSlot;
}

interface Deployment {
	desired: number;
	template: Template;
	pods: Pod[];
}

export interface AssignedPod {
	id: number;
	workload: Workload;
	revision: number;
	phase: Exclude<PodPhase, 'pending'>;
	remaining: number;
	startProgress?: number;
}

const baseTemplate: Template = { revision: 1, selector: null, tolerations: [], healthy: true };
const templateGroup = (): Deployment => ({ desired: 1, template: baseTemplate, pods: [] });
const hostName = (slot: HostSlot) => 'Node ' + (slot + 1);

export class ClusterTrial {
	private readonly hosts = new Map<HostSlot, Host>();
	private readonly deployments = { web: templateGroup(), render: templateGroup() };
	private nextPod = 0;
	private upfront = 0;
	private leaseTenths = 0;
	private readonly webSignal = new ScaleSignal();
	private webMinimum = 1;
	private auto = false;
	private cloudAuto = false;
	private demand = 0;
	private servedNow = 0;
	private webTotal = 0;
	private webServed = 0;
	private jobsDone = 0;
	/**
	 * The cluster's clock. A second opens with its web requests, each reserving its place on a ready web Pod as
	 * it arrives, and with its uploads joining the render queue. It closes with the control period: nodes and
	 * Pods become ready or leave, the autoscaler reads the load and the scheduler places what is pending.
	 */
	private readonly engine: Engine<ClusterEvent>;
	/** Render jobs wait here until a render Pod is free. One that loses its Pod goes back in line. */
	private readonly renders: RenderQueue = new BrokerQueue<RenderJob>({ capacity: Infinity, policy: fifo, ack: 'commit', deliveries: Infinity });
	private readonly renderSlots = new WorkerSlots<RenderJob, RenderQueue>();
	private readonly renderPods = new Map<RenderSlot, Pod>();
	private readonly finishes: Wakes;
	private readonly handouts: Wakes;
	private readonly readyWeb: Pod[] = [];
	private cursor = 0;
	/** Every web request and render job, between the places in `clusterPlaces` and the nodes. */
	get traffic() { return this.engine.traffic; }
	/** The simulated clock in ms. */
	get now() { return this.engine.now; }
	/** The second the clock stands in: whole seconds played. Nodes and Pods count their boot and drain in these. */
	get time() { return Math.floor(this.engine.now / second); }
	started = false;

	constructor() {
		this.engine = new Engine<ClusterEvent>({
			open: index => {
				this.serveWorkloads(index);
				return undefined;
			},
			close: () => this.updateReadiness(),
			handle: (at, event) => {
				if (event === jobsDue) this.finishRenders(at);
				else this.serveRenders(at);
			},
		}, 7143, { durationMs: duration * second });
		// A job that ends on a second's mark belongs to the second that ends there.
		this.finishes = new Wakes(at => this.engine.schedule(at, jobsDue, 'boundary'));
		// The queue hands out work after everything else of its moment: on a second's mark, after the control
		// period, what the player does there and the uploads of the second that opens.
		this.handouts = new Wakes(at => this.engine.schedule(at, handout, 'delivery'));
		this.hosts.set(0, this.makeHost(0, 'on-prem', true));
		for (const workload of workloads) {
			const pod = this.createPod(workload);
			pod.host = 0;
			this.makeReady(pod);
		}
	}

	get done() { return this.engine.done; }

	start() { this.started = true; }

	private makeHost(slot: HostSlot, kind: HostKind, ready = false): Host {
		return {
			slot, kind, phase: ready ? 'ready' : 'starting', readyAt: this.time + boot[kind],
			pool: 'general', taint: null,
		};
	}

	provision(slot: HostSlot, kind: HostKind) {
		if (this.done || this.hosts.has(slot)) return;
		this.hosts.set(slot, this.makeHost(slot, kind));
		if (kind === 'on-prem') this.upfront += purchase;
	}

	setHost(slot: HostSlot, setting: { pool: Pool } | { taint: Taint | null }) {
		const host = this.hosts.get(slot);
		if (this.done || !host) return;
		Object.assign(host, setting);
		if (host.taint === 'NoExecute') {
			this.evict(slot, (pod) => !pod.template.tolerations.includes('NoExecute'));
		}
		this.reconcile();
	}

	fail(slot: HostSlot) {
		const host = this.hosts.get(slot);
		if (this.done || !host || host.phase === 'offline') return;
		host.phase = 'offline';
		this.evict(slot);
		this.reconcile();
	}

	recover(slot: HostSlot) {
		const host = this.hosts.get(slot);
		if (this.done || host?.phase !== 'offline') return;
		host.phase = 'starting';
		host.readyAt = this.time + boot[host.kind];
	}

	release(slot: HostSlot) {
		if (this.done || !this.hosts.delete(slot)) return;
		this.evict(slot);
		this.reconcile();
	}

	/** A Pod that has become ready starts taking work: a render Pod gets its place at the job queue. */
	private makeReady(pod: Pod) {
		pod.phase = 'ready';
		if (pod.workload !== 'render' || pod.host === null) return;
		this.renderSlots.add(nodeIds[pod.host], [this.renders]);
		pod.slot = this.renderSlots.slots.at(-1)!;
		this.renderPods.set(pod.slot, pod);
	}

	/**
	 * A Pod leaves the cluster. The replies a web Pod still owed are lost, and a render job under way goes back
	 * in line for another Pod.
	 */
	private retire(pod: Pod) {
		const now = this.engine.now;
		for (const leaves of pod.owed) if (leaves > now) this.webServed--;
		pod.owed.length = 0;
		if (!pod.slot) return;
		this.renderPods.delete(pod.slot);
		this.renderSlots.release(pod.slot, now, (job, _slot, line) => {
			this.traffic.end(job.id, now, true);
			line.fail(job, now);
			this.traffic.enqueue({ id: job.id, kind: 'job' }, queue, now);
		});
		pod.slot = undefined;
	}

	private evict(slot: HostSlot, matches = (_pod: Pod) => true) {
		for (const group of Object.values(this.deployments)) {
			const pods = group.pods;
			let write = 0;
			for (const pod of pods) {
				if (pod.host === slot && matches(pod)) this.retire(pod);
				else pods[write++] = pod;
			}
			pods.length = write;
		}
		// A job that lost its Pod goes to a free one.
		this.handouts.at(this.engine.now);
	}

	scale(workload: Workload, desired: number) {
		if (this.done || !Number.isInteger(desired) || desired < 1 || desired > workloadSpec[workload].maximum) return;
		if (workload === 'web') this.webMinimum = desired;
		this.deployments[workload].desired = desired;
		this.reconcile();
	}

	setCloudAuto(enabled: boolean) {
		if (!this.done) this.cloudAuto = enabled;
	}

	private expandCloud() {
		const slot = hostSlots.find((index) => !this.hosts.has(index));
		if (slot === undefined) return;
		const candidate = this.makeHost(slot, 'cloud', true);
		// Reserve projected capacity for waiting Pods on machines already booting.
		const booting = [...this.hosts.values()].filter((host) => host.phase === 'starting')
			.map((host) => ({ host: { ...host, phase: 'ready' as const }, used: this.usage(host.slot) }));
		for (const workload of workloads) {
			for (const pod of this.deployments[workload].pods) {
				if (pod.phase !== 'pending') continue;
				const future = booting.find(({ host, used }) => !this.blocked(pod, host, used));
				if (future) {
					future.used.cpu += workloadSpec[workload].cpu;
					future.used.memory += workloadSpec[workload].memory;
				} else if (!this.blocked(pod, candidate, this.usage(slot))) {
					this.provision(slot, 'cloud');
					return;
				}
			}
		}
	}

	autoscale(enabled: boolean) {
		if (this.done) return;
		this.auto = enabled;
		this.webSignal.reset();
		if (!enabled) this.scale('web', this.webMinimum);
	}

	deploy(workload: Workload, change: Partial<Omit<Template, 'revision'>>) {
		if (this.done) return;
		const group = this.deployments[workload];
		group.template = { ...group.template, healthy: true, ...change, revision: group.template.revision + 1 };
		group.pods = group.pods.filter((pod) => pod.phase === 'ready' || pod.phase === 'draining');
		this.reconcile();
	}

	private createPod(workload: Workload) {
		const group = this.deployments[workload];
		const pod: Pod = {
			id: ++this.nextPod, workload, template: group.template, host: null, phase: 'pending', until: 0, freeAt: 0, owed: [],
		};
		group.pods.push(pod);
		return pod;
	}

	private usage(slot: HostSlot) {
		let cpu = 0, memory = 0, web = 0, render = 0;
		for (const workload of workloads) {
			for (const pod of this.deployments[workload].pods) {
				if (pod.host !== slot) continue;
				cpu += workloadSpec[workload].cpu;
				memory += workloadSpec[workload].memory;
				if (workload === 'web') web++;
				else render++;
			}
		}
		return { cpu, memory, web, render };
	}

	private blocked(pod: Pod, host: Host, used: ReturnType<ClusterTrial['usage']>) {
		if (host.phase === 'starting') return 'Node is starting';
		if (host.phase === 'offline') return 'Node is offline';
		if (pod.template.selector && host.pool !== pod.template.selector)
			return 'Requires pool=' + pod.template.selector;
		if (host.taint && !pod.template.tolerations.includes(host.taint))
			return 'Untolerated dedicated=render:' + host.taint;
		const spec = workloadSpec[pod.workload];
		if (used.cpu + spec.cpu > hostCapacity.cpu) return 'Insufficient CPU';
		if (used.memory + spec.memory > hostCapacity.memory) return 'Insufficient memory';
		return '';
	}

	private schedule(pod: Pod) {
		const candidates = hostSlots.flatMap((slot) => {
			const host = this.hosts.get(slot);
			if (!host) return [];
			const used = this.usage(slot);
			return this.blocked(pod, host, used) ? [] : [{ slot, used }];
		});
		candidates.sort((a, b) =>
			a.used[pod.workload] - b.used[pod.workload] || a.used.cpu - b.used.cpu || a.slot - b.slot);
		const host = candidates[0];
		if (host) Object.assign(pod, { host: host.slot, phase: 'starting', until: this.time + podBoot });
	}

	private reconcile() {
		for (const workload of workloads) {
			const group = this.deployments[workload];
			const current = (pod: Pod) => pod.template.revision === group.template.revision;
			let live = group.pods.filter((pod) => pod.phase !== 'draining');
			let ready = live.filter((pod) => pod.phase === 'ready');
			while (live.length > group.desired) {
				const old = ready.find((pod) => !current(pod));
				// A Pending, starting, or failed surge Pod keeps its place in the rollout.
				if (old && ready.length <= group.desired && live.length === group.desired + 1) break;
				const candidate = ready.length > group.desired
					? old ?? ready[ready.length - 1]
					: live.findLast((pod) => pod.phase !== 'ready');
				if (!candidate) break;
				if (candidate.host !== null) {
					candidate.phase = 'draining';
					candidate.until = this.time + 1;
				} else group.pods.splice(group.pods.indexOf(candidate), 1);
				live = live.filter((pod) => pod !== candidate);
				ready = ready.filter((pod) => pod !== candidate);
			}
			for (let count = live.length; count < group.desired; count++) this.createPod(workload);
			if (
				live.length === group.desired && live.every((pod) => pod.phase === 'ready') &&
				live.some((pod) => !current(pod)) && !group.pods.some((pod) => pod.phase === 'draining')
			) this.createPod(workload);
			for (const pod of group.pods) if (pod.phase === 'pending') this.schedule(pod);
		}
	}

	private adjustWeb() {
		if (!this.auto) return;
		const web = this.deployments.web;
		this.webSignal.observe(this.demand, web.desired, machines.app.capacity);
		if (this.webSignal.grow && web.desired < workloadSpec.web.maximum &&
			!web.pods.some((pod) => pod.phase === 'pending' || pod.phase === 'starting')) {
			web.desired++;
			this.webSignal.grew();
		}
		if (this.webSignal.shrink && web.desired > this.webMinimum) {
			web.desired--;
			this.webSignal.shrank();
		}
	}

	/** Plays to the end of the second the clock stands in. */
	tick() {
		if (!this.started || this.done) return;
		this.engine.advanceTo((this.time + 1) * second);
	}

	/** Plays up to `ms`, at any granularity, once the cluster has been started. */
	advanceTo(ms: number) {
		if (this.started) this.engine.advanceTo(ms);
	}

	/** What a few practice requests would meet right now. Practice sends nothing through the cluster. */
	testTraffic(role: string, count: 1 | 5) {
		if (role === 'Web visitor') {
			const ready = this.deployments.web.pods.some((pod) => pod.phase === 'ready');
			return [(ready ? count : 0) + '/' + count + ' requests served'];
		}
		let free = 0;
		for (const pod of this.deployments.render.pods) if (pod.phase === 'ready') free++;
		// Jobs already in the cluster are ahead of the practice ones.
		const finished = Math.max(0, Math.min(count, free - this.renders.jobs.length));
		return [finished + '/' + count + ' jobs finished in the first second'];
	}

	/** Second `index` begins: its visitors arrive evenly across it, and its uploads join the render queue. */
	private serveWorkloads(index: number) {
		const start = index * second, demand = this.demand = demandAt(index), traffic = this.traffic;
		this.webTotal += demand;
		for (const host of this.hosts.values()) if (host.kind === 'cloud') this.leaseTenths += cloudTenthsPerSecond;
		const web = this.readyWeb;
		web.length = 0;
		for (const pod of this.deployments.web.pods) {
			// Replies that have left are no longer owed.
			let write = 0;
			for (const leaves of pod.owed) if (leaves > start) pod.owed[write++] = leaves;
			pod.owed.length = write;
			if (pod.phase === 'ready') web.push(pod);
		}
		const serviceMs = second / machines.app.capacity, hop = messageHopMs;
		let served = 0;
		for (let i = 0; i < demand; i++) {
			const at = start + (i * second) / demand, atService = at + hop;
			const packet: Packet = { id: this.engine.allocateId(), kind: 'read' };
			traffic.count(entryCable);
			traffic.leg(packet, clients, service, at, atService);
			if (!web.length) {
				// No ready web Pod: the Service has nowhere to send the request.
				traffic.stay(packet, service, atService, atService, atService, { rejected: true });
				traffic.end(packet.id, atService, true);
				continue;
			}
			// The Service hands requests to its ready Pods in turn.
			this.cursor = (this.cursor + 1) % web.length;
			const pod = web[this.cursor], host = pod.host!, node = nodeIds[host], arrived = atService + hop;
			traffic.count(webCables[host]);
			traffic.leg(packet, service, node, atService, arrived);
			const begin = Math.max(arrived, pod.freeAt), end = begin + serviceMs, back = end + 2 * hop;
			if (back - at > webDeadlineMs) {
				// The Pod's line is too long for the reply to be in time: the visitor gives up.
				traffic.stay(packet, node, arrived, arrived, arrived, { rejected: true });
				traffic.end(packet.id, arrived, true);
				continue;
			}
			pod.freeAt = end;
			pod.owed.push(end);
			traffic.stay(packet, node, arrived, begin, end);
			traffic.countReply(webCables[host]);
			traffic.leg(packet, service, node, end, end + hop, true);
			traffic.countReply(entryCable);
			traffic.leg(packet, clients, service, end + hop, back, true);
			traffic.end(packet.id, back, false);
			served++;
		}
		this.servedNow = served;
		this.webServed += served;
		for (let i = batch[index] ?? 0; i > 0; i--) {
			const id = this.engine.allocateId();
			this.renders.admit({ id, kind: 'render', key: id, eligible: start, attempts: 0, state: 'waiting' });
			traffic.enqueue({ id, kind: 'job' }, queue, start);
		}
		this.handouts.at(start);
	}

	/** Each free render Pod takes the oldest waiting job. */
	private serveRenders(at: number) {
		this.handouts.begin(at);
		this.renderSlots.dispatch(at, (slot) => this.renderPods.get(slot)?.phase === 'ready', (job, slot) => {
			const host = this.renderPods.get(slot)!.host!, packet: Packet = { id: job.id, kind: 'job' };
			this.traffic.dequeue(job.id, at);
			this.traffic.count(renderCables[host]);
			this.traffic.leg(packet, queue, slot.node, at, at + messageHopMs);
			this.traffic.stay(packet, slot.node, at + messageHopMs, at + messageHopMs, at + renderMs);
			this.finishes.at(at + renderMs);
			return renderMs;
		});
	}

	/** The render jobs due by `at` are done: each Pod reports its job to the queue and is free for the next. */
	private finishRenders(at: number) {
		this.finishes.begin(at);
		this.renderSlots.finish(at, (job, slot, line) => {
			line.settle(job);
			this.jobsDone++;
			const host = this.renderPods.get(slot)?.host;
			if (host !== undefined && host !== null) this.traffic.countReply(renderCables[host]);
			this.traffic.leg({ id: job.id, kind: 'job' }, queue, slot.node, at, at + messageHopMs, true);
			this.traffic.end(job.id, at + messageHopMs, false);
		});
		this.handouts.at(at);
	}

	/** A second ends: the control period. */
	private updateReadiness() {
		const now = this.engine.now;
		// A job that ends now is done before its Pod can be taken away.
		this.finishRenders(now);
		this.traffic.roll();
		for (const host of this.hosts.values()) {
			if (host.phase === 'starting' && host.readyAt <= this.time) host.phase = 'ready';
		}
		for (const group of Object.values(this.deployments)) {
			const pods = group.pods;
			let write = 0;
			for (const pod of pods) {
				if (pod.phase === 'draining' && pod.until <= this.time) this.retire(pod);
				else pods[write++] = pod;
			}
			pods.length = write;
			for (const pod of pods) {
				if (pod.phase !== 'starting' || pod.until > this.time) continue;
				if (pod.template.healthy) this.makeReady(pod);
				else pod.phase = 'failed';
			}
		}
		if (this.done) return;
		this.adjustWeb();
		this.reconcile();
		if (this.cloudAuto) this.expandCloud();
	}

	snapshot() {
		const hosts = hostSlots.flatMap((slot) => {
			const host = this.hosts.get(slot);
			if (!host) return [];
			const pods: AssignedPod[] = [];
			for (const workload of workloads) {
				for (const pod of this.deployments[workload].pods) {
					if (pod.host === slot && pod.phase !== 'pending')
						pods.push({ id: pod.id, workload, revision: pod.template.revision, phase: pod.phase,
							startProgress: pod.phase === 'starting' ? 1 - (pod.until - this.time) / podBoot : undefined,
							remaining: Math.max(0, pod.until - this.time) });
				}
			}
			pods.sort((a, b) => a.id - b.id);
			return [{ ...host, used: this.usage(slot), pods }];
		});
		const pending = workloads.flatMap((workload) => this.deployments[workload].pods
			.filter((pod) => pod.phase === 'pending')
			.map((pod) => ({
				id: pod.id, workload, revision: pod.template.revision,
				reasons: hosts.length
					? hosts.map((host) => hostName(host.slot) + ' · ' + this.blocked(pod, host, host.used))
					: ['No nodes installed'],
			})));
		const deploy = (workload: Workload) => {
			const group = this.deployments[workload];
			return {
				desired: group.desired, template: { ...group.template },
				ready: group.pods.filter((pod) => pod.phase === 'ready').length,
			};
		};
		const cost = this.upfront + this.leaseTenths / 10;
		const served = this.webTotal ? this.webServed / this.webTotal : 0;
		return {
			time: this.time, started: this.started, done: this.done, hosts, pending,
			workloads: { web: deploy('web'), render: deploy('render') },
			cloudAuto: this.cloudAuto, auto: this.auto, webMinimum: this.webMinimum, demand: this.demand, served, servedNow: this.servedNow,
			webTotal: this.webTotal, webServed: this.webServed, jobs: this.renders.depth, jobsDone: this.jobsDone, cost,
			passed: this.done && served >= 0.95 && this.jobsDone === totalRenderJobs && cost <= clusterBudget,
		};
	}
}
