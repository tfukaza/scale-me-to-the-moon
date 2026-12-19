import type { ActivityTrial } from '../factory/activity-history';
import { clusterPlaces, hostId, hostSlots, type ClusterTrial } from '../factory/cluster';
import type { FloorState } from '../factory/floor-state';
import type { Machine } from '../factory/topology';

function machine(id: string, label: string, kind: Machine['kind'], x: number, art?: Machine['art']): Machine {
	return { id, label, kind, x, y: 230, level: 1, art };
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
