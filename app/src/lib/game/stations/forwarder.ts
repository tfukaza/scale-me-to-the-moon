import type { Hop } from '../service/request-path';
import type { Machine } from '../service/topology';
import type { Trace } from '../service/workload';
import type { Floor, Kernel, Service } from '../engine/kernel';
import type { Station } from '../engine/station';
import { serveInTurn } from './processor';
import { outletsFor, routed } from '../resources/route-rules';
import { requestField } from '../service/workload';

/**
 * A machine that passes web requests on: the public source, a Router, a gateway or a load balancer. It sends each
 * request to the next eligible machine in turn, and answers 503 itself when there is none. A Router's rules
 * (`route-rules.ts`) send a request they hold for to the machines they name, in turn.
 */
export class Forwarder implements Station<Kernel<Floor>, Service> {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, _k: Kernel<Floor>, capacity: Service) {
		return serveInTurn(trace, node, at, capacity);
	}

	serve(t: Trace, node: Machine, at: number, _hop: Hop, k: Kernel<Floor>) {
		const graph = k.route(at);
		const fields = (field: string) => requestField(t, field);
		if (node.routes && outletsFor(node.routes, fields)) {
			const chosen = routed(graph.next(node.id), node.routes, fields, k.cursor(node.id));
			const what = t.endpoint ?? 'this request';
			if (chosen) return k.path.hop(t, node, chosen, at, { reason: 'Route ' + what });
			t.status = 503;
			t.failure = 'No ready machine for ' + what + ' at ' + node.label + '.';
			return k.path.reply(t, at);
		}
		const next = graph.forward(node.id, k.cursor(node.id));
		if (next) return k.path.hop(t, node, next, at, { reason: 'Forward web request' });
		t.status = 503;
		t.failure = 'No eligible web target at ' + node.label + '. ' + graph.diagnostics(node.id).join(' ');
		k.path.reply(t, at);
	}
}
