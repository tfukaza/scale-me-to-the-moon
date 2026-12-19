import { RequestPath, type Hop, type WebEvent } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity, Floor, Host, Kernel, Service } from './kernel';
import type { Admission, Granted, Message, Station } from './station';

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
		// A host whose routes change with the clock, such as during a site outage, keeps its accessors live.
		for (const [key, field] of Object.entries(Object.getOwnPropertyDescriptors(host)))
			if (field.get) Object.defineProperty(this.kernel, key, field);
	}

	dispatch(at: number, event: WebEvent) {
		if (event.kind !== 'due') return this.path.dispatch(at, event);
		const node = this.kernel.graph.machine(event.node);
		if (node) this.stationOf(node).due?.(node, at, this.kernel);
	}

	/** A request enters the floor at `node`, which acts on it at once. */
	enter(trace: Trace, node: Machine, at: number) {
		this.stationOf(node).serve(trace, node, at, { node: node.id, role: 'web', reason: trace.kind }, this.kernel);
	}

	/** Asks the machine's station for service on `capacity`. */
	admit(trace: Trace, node: Machine, at: number, hop: Hop, capacity: C): Admission {
		return this.stationOf(node).admit(trace, node, at, hop, this.kernel, capacity);
	}

	/**
	 * A request reaches `node`. Its station grants service or turns the request away; a granted request waits its
	 * turn there and is served when the work ends. Returns the service granted when the machine will finish the work.
	 */
	arrive(trace: Trace, node: Machine, at: number, hop: Hop, capacity: C): Granted | undefined {
		const k = this.kernel;
		const granted = this.admit(trace, node, at, hop, capacity);
		if ('failure' in granted) {
			if (granted.status !== undefined) {
				// Answered at the door: the machine does no work on the request.
				trace.status = granted.status;
				this.path.reply(trace, at);
				return undefined;
			}
			k.traffic?.stay(trace, node.id, at, at, at, { rejected: true });
			trace.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: granted.wait, rejected: true });
			trace.failure = granted.failure;
			k.finish(trace, at, false);
			return undefined;
		}
		const { start, end } = granted;
		const lostAt = capacity.faults.lostAt(node.id, at, end);
		if (lostAt !== undefined) {
			// The machine drops the work it holds: its processor is free from the moment the power goes.
			if (at < lostAt) {
				const state = capacity.machine(node.id);
				state.free = Math.min(end, lostAt);
			}
			const begins = Math.min(start, lostAt);
			k.traffic?.stay(trace, node.id, at, begins, lostAt);
			trace.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: Math.round(Math.max(0, begins - at)), operation: hop.reason });
			trace.failure = node.label + ' was offline during signal loss.';
			k.schedule(lostAt, { kind: 'failed', trace });
			return undefined;
		}
		k.traffic?.stay(trace, node.id, at, start, end, granted.waitsAt ? { waitsAt: granted.waitsAt } : undefined);
		trace.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: Math.round(start - at), operation: hop.reason });
		k.schedule(end, { kind: 'processed', trace, hop });
		return granted;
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
		if (message.dropped && message.droppedPacket !== undefined) k.traffic?.end(message.droppedPacket, at, true);
		const arrives = !message.dropped && k.graph.installed(cable) && (message.kind === 'flush' || at <= (message.deadline ?? Infinity));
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
