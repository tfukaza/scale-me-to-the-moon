import { flushMs } from '../../factory/view-counts';
import type { Hop } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity, Kernel } from '../engine/kernel';
import type { Station } from '../engine/station';
import { serveInTurn } from './processor';
import { targets } from './routing';

/** Small requests' worth of work a batch costs its store for each video it updates. */
export const batchWorkPerVideo = 0.05;

/**
 * An event log such as Kafka. It appends each view and acknowledges it at once; once a second it hands every
 * view it holds to the store cabled after it as one batch, which updates each video once.
 */
export class StreamStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, node: Machine, at: number, _hop: Hop, k: Kernel) {
		const views = k.views;
		if (!views || t.op !== 'view') return k.path.reject(t, at, node.label + ' only takes view events.');
		if (views.append(node.id, t.key, at)) k.schedule(at + flushMs, { kind: 'due', node: node.id });
		k.path.reply(t, at);
	}

	due(node: Machine, at: number, k: Kernel) {
		const views = k.views;
		if (!views) return;
		const store = targets(k, node).find(target => target.kind === 'olap' || target.kind === 'primary');
		if (!store) {
			// Nothing reads the log: the views wait there, uncounted, and the log looks again next second.
			k.schedule(at + flushMs, { kind: 'due', node: node.id });
			return;
		}
		const batch = views.take(node.id);
		if (!batch) return;
		const trace: Trace = { id: batch.id, kind: 'read', key: 0, start: at, steps: [], version: 0, expected: 0, ms: 0,
			ok: false, op: 'count', batch: batch.count, origin: batch.oldest, work: Math.max(1, batch.videos * batchWorkPerVideo) };
		trace.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: 0, operation: 'Batch ' + batch.count + ' views' });
		k.path.hop(trace, node, store, at, { role: 'store', via: node.id, reason: 'Count ' + batch.count + ' views of ' + batch.videos + ' videos' });
	}
}

/** An analytics store such as ClickHouse. It adds up each batch of views it is sent and confirms it. */
export class OlapStation implements Station {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel, capacity: Capacity) {
		return serveInTurn(trace, node, at, capacity, trace.work);
	}

	serve(t: Trace, node: Machine, at: number, _hop: Hop, k: Kernel) {
		if (t.op !== 'count') return k.path.reject(t, at, node.label + ' only takes batches of events.');
		k.views?.counted(t, at);
		k.path.reply(t, at);
	}
}
