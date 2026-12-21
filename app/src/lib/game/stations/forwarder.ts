import type { Hop } from '../service/request-path';
import type { Machine } from '../service/topology';
import type { Trace } from '../service/workload';
import type { Floor, Kernel, Service } from '../engine/kernel';
import type { Station } from '../engine/station';
import { serveInTurn } from './processor';
import { routed } from '../resources/routes';

/**
 * A machine that passes web requests on: the public source, a router, a gateway or a load balancer. It sends
 * each request to the next eligible machine in turn, and answers 503 itself when there is none. With routes set, a
 * request for an endpoint a rule names goes in turn to the machines of that rule; any other goes to all of them.
 */
export class Forwarder implements Station<Kernel<Floor>, Service> {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel<Floor>, capacity: Service) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, node: Machine, at: number, _hop: Hop, k: Kernel<Floor>) {
		const graph = k.route(at);
		if (node.routes && t.endpoint !== undefined && node.routes[t.endpoint]) {
			const chosen = routed(graph.next(node.id), node.routes, t.endpoint, k.cursor(node.id));
			if (chosen) return k.path.hop(t, node, chosen, at, { reason: 'Route ' + t.endpoint });
			t.status = 503;
			t.failure = 'No ready machine for ' + t.endpoint + ' at ' + node.label + '.';
			return k.path.reply(t, at);
		}
		const next = graph.forward(node.id, k.cursor(node.id));
		if (next) return k.path.hop(t, node, next, at, { reason: 'Forward web request' });
		t.status = 503;
		t.failure = 'No eligible web target at ' + node.label + '. ' + graph.diagnostics(node.id).join(' ');
		k.path.reply(t, at);
	}
}
