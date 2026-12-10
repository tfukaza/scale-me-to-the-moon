import { IntervalSystems } from '../game/runtime';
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
	web: number;
	render: number;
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
	until: number;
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
	private busy = 0;
	private quiet = 0;
	private webMinimum = 1;
	private auto = false;
	private cloudAuto = false;
	private demand = 0;
	private servedNow = 0;
	private webTotal = 0;
	private webServed = 0;
	private jobs = 0;
	private jobsDone = 0;
	private readonly clock = new IntervalSystems(1000);
	get time() { return this.clock.time; }
	started = false;

	constructor() {
		this.clock.install(() => this.serveWorkloads());
		this.clock.install(() => this.updateReadiness(), 'end');
		this.hosts.set(0, this.makeHost(0, 'on-prem', true));
		for (const workload of workloads) {
			const pod = this.createPod(workload);
			Object.assign(pod, { phase: 'ready', host: 0 });
		}
	}

	get done() { return this.time >= duration; }

	start() { this.started = true; }

	private makeHost(slot: HostSlot, kind: HostKind, ready = false): Host {
		return {
			slot, kind, phase: ready ? 'ready' : 'starting', readyAt: this.time + boot[kind],
			pool: 'general', taint: null, web: 0, render: 0,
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
		host.web = host.render = 0;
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

	private evict(slot: HostSlot, matches = (_pod: Pod) => true) {
		for (const group of Object.values(this.deployments)) {
			group.pods = group.pods.filter((pod) => pod.host !== slot || !matches(pod));
		}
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
		this.busy = this.quiet = 0;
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
			id: ++this.nextPod, workload, template: group.template, host: null, phase: 'pending', until: 0,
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
		this.busy = this.demand >= web.desired * machines.app.capacity * 0.85 ? this.busy + 1 : 0;
		this.quiet = this.demand < (web.desired - 1) * machines.app.capacity * 0.65 ? this.quiet + 1 : 0;
		if (this.busy >= 2 && web.desired < workloadSpec.web.maximum &&
			!web.pods.some((pod) => pod.phase === 'pending' || pod.phase === 'starting')) {
			web.desired++;
			this.busy = 0;
		}
		if (this.quiet >= 5 && web.desired > this.webMinimum) {
			web.desired--;
			this.quiet = 0;
		}
	}

	tick() {
		if (!this.started || this.done) return;
		this.clock.advance(1);
	}

	testTraffic(role: string, count: 1 | 5) {
		const jobs = this.jobsDone;
		this.serveWorkloads(role === 'Web visitor' ? count : 0, role === 'Render client' ? count : 0);
		return [role === 'Web visitor' ? this.servedNow + '/' + count + ' requests served' :
			(this.jobsDone - jobs) + '/' + count + ' jobs finished in the first second'];
	}
	private serveWorkloads(demand = demandAt(this.time), uploads = batch[this.time] ?? 0) {
		this.demand = demand;
		this.jobs += uploads;
		this.webTotal += this.demand;
		for (const host of this.hosts.values()) {
			if (host.kind === 'cloud') this.leaseTenths += cloudTenthsPerSecond;
			host.web = host.render = 0;
		}
		const web = this.deployments.web.pods.filter((pod) => pod.phase === 'ready');
		const served = Math.min(this.demand, web.length * machines.app.capacity);
		this.servedNow = served;
		for (const [index, pod] of web.entries()) {
			this.hosts.get(pod.host!)!.web += Math.floor(served / web.length) + Number(index < served % web.length);
		}
		this.webServed += served;
		for (const pod of this.deployments.render.pods) {
			if (this.jobs === 0) break;
			if (pod.phase !== 'ready') continue;
			this.hosts.get(pod.host!)!.render++;
			this.jobs--;
			this.jobsDone++;
		}
	}

	private updateReadiness() {
		for (const host of this.hosts.values()) {
			if (host.phase === 'starting' && host.readyAt <= this.time) host.phase = 'ready';
		}
		for (const group of Object.values(this.deployments)) {
			group.pods = group.pods.filter((pod) => pod.phase !== 'draining' || pod.until > this.time);
			for (const pod of group.pods) {
				if (pod.phase === 'starting' && pod.until <= this.time)
					pod.phase = pod.template.healthy ? 'ready' : 'failed';
			}
		}
		if (!this.done) {
			this.adjustWeb();
			this.reconcile();
			if (this.cloudAuto) this.expandCloud();
		}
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
			webTotal: this.webTotal, webServed: this.webServed, jobs: this.jobs, jobsDone: this.jobsDone, cost,
			passed: this.done && served >= 0.95 && this.jobsDone === totalRenderJobs && cost <= clusterBudget,
		};
	}
}
