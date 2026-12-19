import type { Board } from '../factory/topology';
import { defaultPooler } from '../factory/connection-pool';
import { cacheModeOf, type Installation } from './equipment';
import type { Settings } from './runtime';
import { cacheWriteChoices } from './workshop-design';

export function webBoard(board: Installation): Board {
	const nodes = board.nodes.filter((n) =>
		['fiber', 'app', 'db', 'mysql', 'cache', 'replica', 'router', 'gateway', 'pool'].includes(n.tool),
	);
	const ids = new Set(nodes.map((n) => n.id));
	return {
		...board,
		nodes: nodes.map((n) => ({
			...n,
			// Campaign PgBouncer shares the generic device kind; the web engine routes it as a connection pooler.
			kind: n.tool === 'pool' ? 'pooler' : n.kind,
			cacheMode: cacheModeOf(n.tool),
			connections: n.tool === 'pool' ? poolerConnections(n.settings) : undefined,
			maxConnections: n.settings.maxConnections ? Number(n.settings.maxConnections) : undefined,
			cacheWrites: n.tool === 'cache' ? cacheWriteChoices[n.settings.writes as keyof typeof cacheWriteChoices] : undefined,
			flushMs: n.tool === 'cache' && n.settings.flush ? Number(n.settings.flush) * 1000 : undefined,
			cachePolicy:
				n.tool === 'cache'
					? {
							entries: 32,
							eviction: n.settings.eviction === 'Least recently used' ? 'lru' : 'fifo',
							ttl: Number(n.settings.ttl ?? 8),
						}
					: undefined,
		})),
		links: board.links.filter(([a, b]) => ids.has(a) && ids.has(b)),
		authorPrimary: nodes.find((n) => n.tool === 'app')?.settings.author !== 'Shared read path',
	};
}
/** PgBouncer's server pool from its inspector settings; unset fields keep PgBouncer's own defaults. */
function poolerConnections(settings: Settings) {
	return {
		pool: Number(settings.connections ?? defaultPooler.pool),
		waitMs: settings.waitTimeout ? Number(settings.waitTimeout) : defaultPooler.waitMs,
	};
}
