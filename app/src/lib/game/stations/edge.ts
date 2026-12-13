import type { InstalledHop } from '../../factory/connections';
import type { Hop } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import { cacheIsLive } from '../../factory/cache-policy';
import type { Capacity, Kernel } from '../engine/kernel';
import type { ReplyContext, Station } from '../engine/station';
import { serveInTurn } from './processor';

/** How long a CDN keeps a copy of a video segment, in simulated ms. Segments never change once stored. */
export const edgeCopyMs = 60_000;
/** Segments one CDN location keeps; the oldest copy goes first when it is full. */
export const edgeEntries = 200;
const copyKey = (t: Trace) => 'segment/' + t.key;

/**
 * A CDN such as Cloudflare in front of the origin. It answers a video segment from its own copy when it has one,
 * so the viewer gets it near home and object storage sends nothing. Everything else, and every miss, it passes to
 * the next machine in turn, keeping a copy of each segment that comes back.
 */
export class EdgeStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, node: Machine, at: number, _hop: Hop, k: Kernel) {
		if (t.op === 'segment') {
			const copy = k.cache(node.id).get(copyKey(t));
			if (copy && cacheIsLive(copy.expires, at)) {
				k.cacheMeter(node.id).hits++;
				return k.path.reply(t, at);
			}
			k.cacheMeter(node.id).misses++;
		}
		const graph = k.route(at);
		const next = graph.forward(node.id, k.cursor(node.id));
		if (next) return k.path.hop(t, node, next, at, { role: 'web', reason: t.op === 'segment' ? 'Fetch segment from origin' : 'Pass to origin' });
		t.status = 503;
		t.failure = 'No origin behind ' + node.label + '. ' + graph.diagnostics(node.id).join(' ');
		k.path.reply(t, at);
	}

	returned(t: Trace, node: Machine, at: number, _reply: ReplyContext, _link: InstalledHop, k: Kernel) {
		if (t.op !== 'segment' || t.failure) return false;
		const copies = k.cache(node.id);
		copies.delete(copyKey(t));
		copies.set(copyKey(t), { record: { version: 1 }, dataset: 'segments', expires: at + edgeCopyMs });
		if (copies.size > edgeEntries) {
			const oldest = copies.keys().next().value;
			if (oldest !== undefined) copies.delete(oldest);
		}
		return false;
	}
}
