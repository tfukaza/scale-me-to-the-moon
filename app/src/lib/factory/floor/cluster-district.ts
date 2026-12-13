import {
	ClusterTrial, clusterBudget, clusterPlaces, hostCapacity, hostId, hostSlots, totalRenderJobs, workloadSpec,
	type Taint, type Workload,
} from '../cluster';
import type { Board, Machine } from '../topology';
import { action, choice, panel, playBySecond, type FloorStat, type FloorTrial } from './trial';

const mounts = [{ x: 112, y: 400 }, { x: 240, y: 272 }, { x: 368, y: 144 }] as const;
const terminal = { id: clusterPlaces.clients, label: 'Web clients', kind: 'client', x: 48, y: 240, level: 1, art: 'terminal' } as const;
const service = { id: clusterPlaces.service, label: 'Kubernetes Service', kind: 'balance', x: 176, y: 144, level: 1, art: 'kube-service' } as const;
const queue = { id: clusterPlaces.queue, label: 'RabbitMQ render queue', kind: 'counter', x: 496, y: 80, level: 1, art: 'rabbitmq' } as const;
export const clusterStartLabel = 'Start cluster drill';
export { hostId };
const tolerationOptions = {
	None: [],
	NoSchedule: ['NoSchedule'],
	NoExecute: ['NoExecute'],
	Both: ['NoSchedule', 'NoExecute'],
} as const satisfies Record<string, readonly Taint[]>;

export class ClusterDistrict implements FloorTrial {
	readonly baySize = { columns: 5, rows: 4 };
	readonly board: Board = { nodes: [], links: [], authorPrimary: false, replicaShare: 0 };
	private readonly sim = new ClusterTrial();
	/** The cables' meters are the cluster's own: what crossed each one in the last second. */
	get flow() { return this.sim.traffic.flow; }
	get replyFlow() { return this.sim.traffic.replyFlow; }
	get traffic() { return this.sim.traffic; }
	frame = this.sim.snapshot();

	constructor() { this.refresh(); }
	get time() { return this.frame.time; }
	get now() { return this.sim.now; }
	get done() { return this.frame.done; }
	get started() { return this.frame.started; }
	start() { this.edit(() => this.sim.start()); }

	private refresh() {
		this.frame = this.sim.snapshot();
		const { hosts } = this.frame;
		this.board.nodes = [{ ...terminal }, { ...service }, { ...queue }];
		this.board.links = [[terminal.id, service.id]];
		for (const slot of hostSlots) {
			const host = hosts.find((entry) => entry.slot === slot);
			const id = hostId(slot);
			const label = 'Node ' + (slot + 1);
			this.board.nodes.push({
				...mounts[slot], id, kind: 'app', level: 1,
				label: host ? label + (host.kind === 'cloud' ? ' · Cloud' : ' · On-prem') : label + ' · Empty',
				art: !host ? 'node-mount' : host.kind === 'cloud' ? 'node-cloud' : 'node-server',
				cluster: host ? { kind: 'host', pods: host.pods } : { kind: 'socket' },
				instancePhase: host?.phase,
			});
			if (host?.pods.some((pod) => pod.workload === 'web' && pod.phase === 'ready')) {
				this.board.links.push([service.id, id]);
			}
			if (host?.pods.some((pod) => pod.workload === 'render' && pod.phase === 'ready')) {
				this.board.links.push([queue.id, id]);
			}
		}
	}

	/** The cluster plays by the ms once it is started. The bay's drawing is read again as each second closes. */
	advanceTo(ms: number) {
		if (this.started && !this.done) playBySecond(this, ms, this.play, this.closed);
	}
	private readonly play = (until: number) => this.sim.advanceTo(until);
	private readonly closed = () => this.refresh();

	condition(id: string) {
		const host = this.frame.hosts.find((entry) => hostId(entry.slot) === id);
		if (host?.phase === 'starting') return 'Starting · ' + Math.max(0, host.readyAt - this.time) + 's';
		if (host?.phase === 'offline') return 'Offline';
		if (host?.taint) return host.taint;
		return '';
	}

	queue(node: Machine) { return node.id === 'render' ? this.frame.jobs : 0; }

	results(): FloorStat[] {
		return [
			{ label: 'Web requests served', value: this.frame.webTotal ? (this.frame.served * 100).toFixed(1) + '%' : '—' },
			{ label: 'Render jobs completed', value: this.frame.jobsDone + ' / ' + totalRenderJobs },
			{ label: 'Cluster cost', value: this.frame.cost.toFixed(1) + ' / ' + clusterBudget + ' cr' },
		];
	}

	view() {
		return panel(
			'Keep at least 95% of Web requests served and finish all Render jobs within 30 credits.',
			[
				{ label: 'Drill', value: this.time + 's / 60s' },
				...this.results(),
			],
			this.started ? [] : [action(clusterStartLabel, () => this.start())],
			this.done ? (this.frame.passed ? 'Targets met.' : 'Drill complete. Review the score before resetting.')
				: !this.started ? 'Select an empty node spot to buy or lease capacity. The first surge starts at 12s.' : undefined,
		);
	}

	inspect(node: Machine) {
		if (node.id === 'web' || node.id === 'render') return this.workloadView(node.id);
		const slot = hostSlots.find((index) => hostId(index) === node.id);
		if (slot === undefined) return this.view();
		const host = this.frame.hosts.find((entry) => entry.slot === slot);
		if (!host) return panel(node.label, [], [
			action('Buy on-prem node · 18 cr', () => this.edit(() => this.sim.provision(slot, 'on-prem')), this.done),
			action('Provision cloud node · 0.4 cr/s', () => this.edit(() => this.sim.provision(slot, 'cloud')), this.done),
		], 'Both nodes provide 4 CPU and 8 GiB. On-prem starts in 8s and cloud in 3s.');
		return panel(node.label, [
			{ label: 'Node status', value: host.phase === 'starting' ? this.condition(node.id) : host.phase },
			{ label: 'CPU reserved', value: host.used.cpu + ' / ' + hostCapacity.cpu },
			{ label: 'Memory reserved', value: host.used.memory + ' / ' + hostCapacity.memory + ' GiB' },
			...host.pods.map((pod) => ({
				label: workloadSpec[pod.workload].name + ' Pod ' + pod.id,
				value: 'v' + pod.revision + ' · ' + (pod.phase === 'failed' ? 'Readiness failed' : pod.phase) +
					(pod.remaining ? ' · ' + pod.remaining + 's' : ''),
			})),
		], [
			{ ...choice('Node label · pool', host.pool, ['general', 'render'], (pool) => {
				if (pool === 'general' || pool === 'render') this.edit(() => this.sim.setHost(slot, { pool }));
			}), disabled: this.done },
			{ ...choice('Node taint · dedicated=render', host.taint ?? 'None', ['None', 'NoSchedule', 'NoExecute'], (taint) => {
				if (taint === 'None' || taint === 'NoSchedule' || taint === 'NoExecute')
					this.edit(() => this.sim.setHost(slot, { taint: taint === 'None' ? null : taint }));
			}, 'NoSchedule blocks new Pods. NoExecute also evicts Pods that lack the matching toleration.'), disabled: this.done },
			host.phase === 'offline'
				? action('Recover node', () => this.edit(() => this.sim.recover(slot)), this.done)
				: action('Fail node', () => this.edit(() => this.sim.fail(slot)), this.done),
			action('Release node', () => this.edit(() => this.sim.release(slot)), this.done),
		], 'Failing or releasing a node stops all its Pods. Cloud billing ends when you release the node.');
	}

	private workloadView(workload: Workload) {
		const spec = workloadSpec[workload];
		const { desired, ready, template } = this.frame.workloads[workload];
		const target = workload === 'web' ? this.frame.webMinimum : desired;
		return panel(spec.name + ' Deployment', [
			{ label: 'Ready / desired', value: ready + ' / ' + desired },
			{ label: 'CPU / memory per Pod', value: spec.cpu + ' CPU · ' + spec.memory + ' GiB' },
			{ label: 'Revision', value: template.revision },
			...(workload === 'render' ? [{ label: 'Jobs waiting', value: this.frame.jobs }] : []),
		], [
			{ ...choice('Autoscale cloud nodes · 0.4 cr/s per node', this.frame.cloudAuto ? 'On' : 'Off', ['Off', 'On'],
				(value) => this.edit(() => this.sim.setCloudAuto(value === 'On'))), disabled: this.done },
			...(workload === 'web' ? [{
				...choice('Web scaling', this.frame.auto ? 'HPA' : 'Manual', ['Manual', 'HPA'],
					(value) => this.edit(() => this.sim.autoscale(value === 'HPA'))),
				disabled: this.done,
			}] : []),
			{
				...choice(workload === 'web' && this.frame.auto ? 'Minimum Web replicas' : 'Desired replicas',
					target, Array.from({ length: spec.maximum }, (_, index) => index + 1),
					(value) => this.edit(() => this.sim.scale(workload, Number(value)))),
				disabled: this.done,
			},
			{ ...choice('Required node label', template.selector ?? 'Any node', ['Any node', 'render'], (value) => {
				const selector = value === 'render' ? 'render' : null;
				if (selector !== template.selector) this.edit(() => this.sim.deploy(workload, { selector }));
			}, 'With render selected, new Pods require pool=render.'), disabled: this.done },
			{ ...choice(
				'Tolerate dedicated=render', template.tolerations.length === 2 ? 'Both' : template.tolerations[0] ?? 'None',
				Object.keys(tolerationOptions), (value) => {
					const tolerations = tolerationOptions[value as keyof typeof tolerationOptions];
					if (tolerations && tolerations.join() !== template.tolerations.join())
						this.edit(() => this.sim.deploy(workload, { tolerations }));
				}, 'Toleration allows a Pod onto the tainted node. The required label controls where it may run.',
			), disabled: this.done },
			action('Deploy healthy revision', () => this.edit(() => this.sim.deploy(workload, { healthy: true })), this.done),
			action('Deploy failing revision', () => this.edit(() => this.sim.deploy(workload, { healthy: false })), this.done),
		], 'Changing the node policy creates a new revision and rolls it out one Pod at a time.');
	}

	private edit(change: () => void) {
		change();
		this.refresh();
	}

	replay(keep: boolean) {
		const next = new ClusterDistrict();
		if (!keep) return next;
		for (const slot of hostSlots) {
			const host = this.frame.hosts.find((entry) => entry.slot === slot);
			if (host?.kind !== 'on-prem' || slot !== 0) next.sim.release(slot);
			if (!host) continue;
			next.sim.provision(slot, host.kind);
			next.sim.setHost(slot, { pool: host.pool });
			next.sim.setHost(slot, { taint: host.taint });
		}
		for (const workload of ['web', 'render'] as const) {
			const { desired, template } = this.frame.workloads[workload];
			next.sim.scale(workload, workload === 'web' ? this.frame.webMinimum : desired);
			if (template.selector || template.tolerations.length) {
				next.sim.deploy(workload, { selector: template.selector, tolerations: template.tolerations });
			}
		}
		next.sim.setCloudAuto(this.frame.cloudAuto);
		next.sim.autoscale(this.frame.auto);
		next.refresh();
		return next;
	}
}
