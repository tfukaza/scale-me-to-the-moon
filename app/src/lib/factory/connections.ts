import { backbonePaths } from './components/backbone-paths';
import type { Board, Machine } from './topology';
import type { WorldIncident } from './world-events';

/** One view of the installed graph for this simulation instant. */
export class Connections {
	private adjacency = new Map<string, Machine[]>();
	private forwarding = new Map<string, Machine[]>();
	constructor(
		board: Board,
		incident: WorldIncident | null = null,
		offline = (id: string) => incident?.kind === 'app-outage' && incident.target === id,
	) {
		const nodes = new Map(board.nodes.map((n) => [n.id, n]));
		for (const [from, to, id] of board.links) {
			if (id && id === incident?.wireId) continue;
			const dest = nodes.get(to);
			if (!dest) continue;
			if (incident?.kind === 'backbone-isolation') {
				const source = nodes.get(from);
				if (source?.kind === 'client') {
					const paths = backbonePaths(
						true,
						!!source.externalAuthority,
						dest.kind === 'router' && !!dest.independentTransit,
					);
					if (!paths.dns || !paths.secondary) continue;
				}
			}
			const list = this.adjacency.get(from) ?? [];
			list.push(dest);
			this.adjacency.set(from, list);
		}
		// Compatibility rules guarantee that these layers form a directed acyclic graph.
		for (const kind of ['balance', 'router', 'client']) {
			for (const node of board.nodes.filter((n) => n.kind === kind)) {
				this.forwarding.set(
					node.id,
					this.from(node.id).filter((n) =>
						n.kind === 'app'
							? node.healthChecks === false || !offline(n.id)
							: this.next(n.id).length > 0,
					),
				);
			}
		}
	}
	from(id: string) {
		return this.adjacency.get(id) ?? [];
	}
	next(id: string) {
		return this.forwarding.get(id) ?? [];
	}
	reachableApps(source: string) {
		const found = new Set<Machine>();
		const visited = new Set<string>();
		const visit = (id: string) => {
			if (visited.has(id)) return;
			visited.add(id);
			for (const n of this.next(id))
				if (n.kind === 'app') found.add(n);
				else visit(n.id);
		};
		visit(source);
		return [...found];
	}
}
