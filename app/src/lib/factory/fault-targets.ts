import { Connections } from './connections';
import { writerFor } from './records';
import type { Board, Machine } from './topology';

/** The links and machines that can serve a request on the current public routes. */
export function publicFaultTargets(board: Board) {
	const graph = new Connections(board);
	const apps = new Set<Machine>();
	const writers = new Set<Machine>();
	const counters = new Set<Machine>();
	const webLinks = new Set<string>();
	const reachable = new Map<string, boolean>();

	const visit = (node: Machine): boolean => {
		const seen = reachable.get(node.id);
		if (seen !== undefined) return seen;
		let serves = false;
		if (node.kind === 'app') {
			const downstream = graph.from(node.id).filter(dest => !graph.repliesBlocked(node.id, dest.id));
			const writer = writerFor(node, downstream);
			if (writer) writers.add(writer);
			for (const dest of downstream) {
				if (dest.kind === 'counter') counters.add(dest);
				if (dest.kind === 'cache') {
					const storage = graph.from(dest.id).filter(db => !graph.repliesBlocked(dest.id, db.id));
					const cacheWriter = writerFor(dest, storage);
					if (cacheWriter) writers.add(cacheWriter);
					serves ||= !!cacheWriter || storage.some(db => db.kind === 'replica') || !!writer;
				}
				serves ||= dest.kind === 'replica' || dest.kind === 'counter';
			}
			serves ||= !!writer;
			if (serves) apps.add(node);
		} else {
			for (const next of graph.next(node.id)) {
				if (graph.repliesBlocked(node.id, next.id) || !visit(next)) continue;
				serves = true;
				webLinks.add(node.id + '>' + next.id);
			}
		}
		reachable.set(node.id, serves);
		return serves;
	};

	for (const node of board.nodes) if (node.kind === 'client') visit(node);
	return { graph, apps, writers, counters, webLinks };
}
