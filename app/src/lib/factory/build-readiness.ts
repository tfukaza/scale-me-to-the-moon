import { Connections } from './connections';
import type { Board } from './topology';

export function buildReadiness(board: Board) {
	const graph = new Connections(board);
	let ingress = false;
	for (const modem of board.nodes) {
		if (modem.kind !== 'client') continue;
		const apps = graph.reachableApps(modem.id);
		ingress ||= apps.length > 0;
		for (const path of graph.servicePaths(modem, 'primary')) {
			if (path.every((node, i) => i === 0 || graph.canReply(graph.hop(path[i - 1].id, node.id))))
				return { ingress: true, ready: true };
		}
	}
	return { ingress, ready: false };
}

export function buildSignature(board: Board) {
	return JSON.stringify([
		board.authorPrimary, board.replicaShare,
		board.nodes.map(({ id, kind, level, writerId, cachePolicy, healthChecks, sourceId, replicationPaused }) =>
			[id, kind, level, writerId, cachePolicy, healthChecks, sourceId, replicationPaused]),
		board.links.map(([from, to, , policy]) => [from, to, policy]),
	]);
}
