import type { Hop } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Floor, Kernel, Service } from '../engine/kernel';
import type { Station } from '../engine/station';
import { serveInTurn } from './processor';

/**
 * A machine that passes web requests on: the public source, a router, a gateway or a load balancer. It sends
 * each request to the next eligible machine in turn, and answers 503 itself when there is none.
 */
export class Forwarder implements Station<Kernel<Floor>, Service> {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel<Floor>, capacity: Service) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, node: Machine, at: number, _hop: Hop, k: Kernel<Floor>) {
		const graph = k.route(at);
		const next = graph.forward(node.id, k.cursor(node.id));
		if (next) return k.path.hop(t, node, next, at, { role: 'web', reason: 'Forward web request' });
		t.status = 503;
		t.failure = 'No eligible web target at ' + node.label + '. ' + graph.diagnostics(node.id).join(' ');
		k.path.reply(t, at);
	}
}
