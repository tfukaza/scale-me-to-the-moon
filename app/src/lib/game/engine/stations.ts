import { RequestPath, type Hop, type WebEvent } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity, Floor, Host, Kernel, Service } from './kernel';
import type { Admission, Message, Station } from './station';

/**
 * Runs requests through the installed machines. Each machine's station says what it does with a request, a
 * reply or a message; this class only carries them there over the shared request path.
 */
export class Stations<F extends Floor = Host, C extends Service = Capacity> {
	private readonly path: RequestPath;
	private readonly kernel: Kernel<F>;

	constructor(host: F, private readonly stationOf: (node: Machine) => Station<Kernel<F>, C>) {
		this.path = new RequestPath(host, {
			processed: (trace, node, at, hop) => stationOf(node).serve(trace, node, at, hop, this.kernel),
			returned: (trace, at, reply, link) => {
				const node = host.graph.machine(link.from);
				return !!node && (stationOf(node).returned?.(trace, node, at, reply, link, this.kernel) ?? false);
			},
			background: (message, at) => this.deliver(message, at),
		});
		this.kernel = { ...host, path: this.path };
	}

	dispatch(at: number, event: WebEvent) { this.path.dispatch(at, event); }

	/** A request enters the floor at `node`, which acts on it at once. */
	enter(trace: Trace, node: Machine, at: number) {
		this.stationOf(node).serve(trace, node, at, { node: node.id, role: 'web', reason: trace.kind }, this.kernel);
	}

	/** Asks the machine's station for service on `capacity`. */
	admit(trace: Trace, node: Machine, at: number, hop: Hop, capacity: C): Admission {
		return this.stationOf(node).admit(trace, node, at, hop, this.kernel, capacity);
	}

	/** The clock reached a whole second: every machine with timed work does it, in installation order. */
	wake(at: number) {
		for (const node of this.kernel.board.nodes) this.stationOf(node).wake?.(node, at, this.kernel);
	}

	powerLost(node: Machine, at: number) {
		this.stationOf(node).powerLost?.(node, at, this.kernel);
	}

	private deliver(message: Message, at: number) {
		const k = this.kernel, { cable } = message;
		const arrives = k.graph.installed(cable) && (message.kind === 'flush' || at <= (message.deadline ?? Infinity));
		if (message.kind === 'fillAck') {
			// Nothing waits for a fill's acknowledgement. It is only counted as a reply on its cable.
			if (arrives && !k.graph.repliesBlocked(cable.from, cable.to)) k.replied?.(cable);
			return;
		}
		const node = arrives ? k.graph.machine(cable.to) : undefined;
		if (node && this.stationOf(node).receive?.(message, node, at, k)) return;
		// Fills and evictions are best effort. A flushed edit is not: it goes back to the cache that sent it.
		if (message.kind !== 'flush') return;
		const origin = k.graph.machine(message.cache);
		if (origin && k.online(origin.id, at) && this.stationOf(origin).undelivered?.(message, origin, at, k)) return;
		k.lost?.(message.cache, [message.write], at);
	}
}
