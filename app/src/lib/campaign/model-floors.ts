import type { ActivityTrial } from '../factory/activity-history';
import { clusterPlaces, hostId, hostSlots, type ClusterTrial } from '../factory/cluster';
import type { IncidentTrial } from '../factory/cases/trial';
import type { FloorState } from '../factory/floor-state';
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
	const clients = machine(clusterPlaces.clients, 'Web visitors', 'client', 80);
	const service = machine(clusterPlaces.service, 'Kubernetes Service', 'balance', 240, 'kube-service');
	const queue = { ...machine(clusterPlaces.queue, 'Render queue', 'counter', 240, 'rabbitmq'), y: 400 };
	const nodes: Machine[] = [clients, service, queue];
	const links: FloorState['board']['links'] = [[clients.id, service.id]];
	for (const slot of hostSlots) {
		const host = snap.hosts.find(h => h.slot === slot);
		if (!host && !snap.cloudAuto) continue;
		const id = hostId(slot);
		const art = !host ? 'node-mount' : host.kind === 'cloud' ? 'node-cloud' : 'node-server';
		nodes.push({
			...machine(id, host ? 'Node ' + (slot + 1) : 'Cloud space ' + (slot + 1), 'app', 440 + (slot % 2) * 160, art),
			y: 160 + Math.floor(slot / 2) * 130,
			cluster: host ? { kind: 'host', pods: host.pods } : { kind: 'socket' },
		});
		if (!host) continue;
		// A cable runs to a node only while one of its Pods can take that work.
		if (host.pods.some(pod => pod.workload === 'web' && pod.phase === 'ready')) links.push([service.id, id]);
		if (host.pods.some(pod => pod.workload === 'render' && pod.phase === 'ready')) links.push([queue.id, id]);
	}
	return { board: { nodes, links, authorPrimary: false, replicaShare: 0 },
		flow: sim.traffic.flow, replyFlow: sim.traffic.replyFlow, traffic: sim.traffic,
		queue: node => node.id === queue.id ? snap.jobs : node.id === service.id ? snap.pending.length : 0,
		condition: id => id === service.id && snap.pending.length ? snap.pending.length + ' pending Pods' : '' };
}

export function incidentFloor(sim: IncidentTrial) {
	const parts = sim.brief.recipe.parts;
	// A part is named by its recipe, or else by the first of its monitors.
	const monitors = new Map<string, string>();
	for (const { id, monitor } of sim.circuit.monitors) {
		const part = id.split('.')[0];
		if (!monitors.has(part)) monitors.set(part, monitor.name);
	}
	// A part that starts requests of its own is a visitor's machine, like the public's.
	const nodes = [machine('traffic', 'Public traffic', 'client', 105), ...parts.map((part, index) => ({
		...machine(part.id, part.label ?? monitors.get(part.id) ?? part.id, sim.circuit.starts(part.id) ? 'client' : 'app', 260 + index % 4 * 140),
		y: 105 + Math.floor(index / 4) * 100,
	}))];
	const ids = new Set(nodes.map(node => node.id));
	const links: FloorState['board']['links'] = [];
	const controlOwners = new Map<string, string>();
	for (const part of parts) {
		const sources = new Set<string>();
		for (const input of Object.values(part.inputs)) {
			if (typeof input === 'number') continue;
			const signal = input;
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
	// Requests cross the cables between the parts that handle them and to the parts that take their held work. A
	// cable that only carries a reading stays quiet.
	return (): FloorState => {
		const stages = sim.stages;
		return { board, controlOwners, flow: sim.traffic.flow, replyFlow: sim.traffic.replyFlow, traffic: sim.traffic,
			queue: node => sim.queued(node.id), condition: id => stages?.[id]?.detail ?? '' };
	};
}
