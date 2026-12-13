import type { ActivityTrial } from '../factory/activity-history';
import type { ClusterTrial } from '../factory/cluster';
import type { IncidentTrial } from '../factory/cases/trial';
import type { FloorState } from '../factory/floor-state';
import type { RenderFarm } from '../factory/video';
import type { QueueTrial } from '../factory/queue-trial';
import type { Machine } from '../factory/topology';

function machine(id: string, label: string, kind: Machine['kind'], x: number, art?: Machine['art']): Machine {
	return { id, label, kind, x, y: 230, level: 1, art };
}

export function queueFloor(sim: QueueTrial, inline: boolean, retained: boolean) {
	const source = machine('source', 'Job producer', 'client', 145);
	const broker = machine('broker', retained ? 'Retained log' : 'Work queue', 'balance', 325, retained ? 'kafka' : 'rabbitmq');
	const worker = machine('workers', 'Workers', 'app', 505, 'worker');
	const nodeIds = inline ? [source, worker] : [source, broker, worker];
	const board: FloorState['board'] = { squareDeck: true, nodes: nodeIds, links: inline ? [['source', 'workers']]
		: [['source', 'broker'], ['broker', 'workers']], authorPrimary: false, replicaShare: 0 };
	return (): FloorState => {
		const snap = sim.snapshot();
		const working = snap.workers.filter(Boolean).length;
		const ingress = snap.jobs.filter(job => job.acceptedAt === snap.time - 1).length;
		const completed = snap.jobs.filter(job => job.completedAt === snap.time - 1).length;
		return { board, flow: new Map([[inline ? 'source>workers' : 'source>broker', ingress], ['broker>workers', working]]),
			replyFlow: new Map([[inline ? 'source>workers' : 'source>broker', completed]]),
			queue: node => node.id === 'broker' ? snap.depth : node.id === 'workers' ? working : 0,
			condition: id => id === 'workers' && working ? working + ' active' : '' };
	};
}

export function activityFloor(sim: ActivityTrial, direct: boolean): FloorState {
	const producer = machine('producer', 'Activity producer', 'client', 145);
	const log = machine('log', 'Kafka event log', 'balance', 325, 'kafka');
	const history = machine('history', 'History store', 'app', 505, 'cassandra');
	const groups = sim.log.snapshot().groups;
	return {
		board: { squareDeck: true, nodes: direct ? [producer, history] : [producer, log, history],
			links: direct ? [['producer', 'history']] : [['producer', 'log'], ['log', 'history']],
			authorPrimary: false, replicaShare: 0 },
		flow: new Map(), replyFlow: new Map(),
		queue: node => node.id === 'log' ? groups[0]?.lag ?? 0 : 0,
		condition: id => id === 'history' && sim.pausedHistory ? 'History consumer paused' : '',
	};
}

export function clusterFloor(sim: ClusterTrial): FloorState {
	const snap = sim.snapshot();
	const service = machine('controller', 'Kubernetes', 'balance', 220, 'kube-service');
	const nodes: Machine[] = [service, ...snap.hosts.map(host => ({
		...machine('node-' + host.slot, 'Node ' + (host.slot + 1), 'app', 420 + (host.slot % 2) * 160,
			host.kind === 'cloud' ? 'node-cloud' : 'node-server'),
		y: 160 + Math.floor(host.slot / 2) * 130,
		cluster: { kind: 'host' as const, pods: host.pods },
	}))];
	return { board: { nodes, links: nodes.slice(1).map(node => [service.id, node.id]), authorPrimary: false, replicaShare: 0 },
		flow: new Map(), replyFlow: new Map(), queue: node => node.id === service.id ? snap.pending.length : 0,
		condition: id => id === service.id && snap.pending.length ? snap.pending.length + ' pending Pods' : '' };
}

export function renderFloor(farm: RenderFarm) {
	const intake = machine('intake', 'Upload intake', 'balance', 145, 'rabbitmq');
	const workers = Array.from({ length: farm.workers }, (_, i) => ({
		...machine('worker-' + i, 'FFmpeg worker ' + (i + 1), 'app', 360 + (i % 2) * 130, 'ffmpeg'),
		y: 170 + Math.floor(i / 2) * 130 + (i % 2) * 65,
	}));
	const board: FloorState['board'] = { squareDeck: true, nodes: [intake, ...workers], links: workers.map(worker => [intake.id, worker.id]),
		authorPrimary: false, replicaShare: 0 };
	const workerIds = workers.map(worker => worker.id);
	return (): FloorState => {
		const { flow, replyFlow, traffic, active, waiting } = farm.floorActivity(workerIds);
		return { board, flow, replyFlow, traffic, queue: node => node.id === intake.id ? waiting : Number(active.has(node.id)),
			condition: id => active.get(id) ?? '' };
	};
}

export function incidentFloor(sim: IncidentTrial) {
	const parts = sim.brief.recipe.parts;
	const monitors = new Map(sim.circuit.monitors.map(item => [item.id, item.monitor.name]));
	const nodes = [machine('traffic', 'Public traffic', 'client', 105), ...parts.map((part, index) => ({
		...machine(part.id, monitors.get(part.id) ?? part.id, 'app', 260 + index % 4 * 140),
		y: 105 + Math.floor(index / 4) * 100,
	}))];
	const ids = new Set(nodes.map(node => node.id));
	const links: FloorState['board']['links'] = [];
	const controlOwners = new Map<string, string>();
	for (const part of parts) {
		const sources = new Set<string>();
		for (const input of Object.values(part.inputs)) {
			if (typeof input === 'number') continue;
			const signal = typeof input === 'string' ? input : input.previous;
			if (signal.startsWith('$')) {
				const key = signal.slice(1);
				if (!controlOwners.has(key)) controlOwners.set(key, part.id);
				continue;
			}
			const source = signal.split('.')[0];
			if (source !== part.id && ids.has(source)) sources.add(source);
		}
		for (const source of sources) links.push([source, part.id]);
	}
	const board = { nodes, links, squareDeck: true, deckLength: 832, authorPrimary: false, replicaShare: 0 };
	return (): FloorState => {
		const stages = sim.frames.at(-1)?.stages;
		return { board, controlOwners, flow: new Map(), replyFlow: new Map(),
			queue: () => 0, condition: id => stages?.[id]?.detail ?? '' };
	};
}
