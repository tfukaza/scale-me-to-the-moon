import { RequestPath, type Hop, type WebEvent } from '../service/request-path';
import type { Machine } from '../service/topology';
import type { Trace } from '../service/workload';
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
			connect: (t, caller, node, at, hop) => stationOf(node).connect?.(t, caller, node, at, hop, this.kernel) ?? false,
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
		this.stationOf(node).serve(trace, node, at, { node: node.id, reason: trace.kind }, this.kernel);
	}

	/** Asks the machine's station for service on `capacity`. */
	admit(trace: Trace, node: Machine, at: number, hop: Hop, capacity: C): Admission {
		return this.stationOf(node).admit(trace, node, at, hop, this.kernel, capacity);
	}

	/**
	 * A request reaches `node`. Its station grants service or turns the request away; a granted request waits its
	 * turn there and is served when the work ends.
	 */
	arrive(trace: Trace, node: Machine, at: number, hop: Hop, capacity: C) {
		const k = this.kernel;
		const granted = this.admit(trace, node, at, hop, capacity);
		if ('failure' in granted) {
			// The refusal goes back to the caller, which may try something else: a platform's Query sends it out of its failed lift.
			k.traffic?.stay(trace, node.id, at, at, at, { rejected: true });
			trace.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: granted.wait, rejected: true });
			// A machine without power refuses the connection, and its caller hears so without a reply crossing the cable.
			return granted.outcome === 'down' ? k.path.refuse(trace, at, granted.failure) : k.path.reject(trace, at, granted.failure, granted.outcome ?? 'busy');
		}
		// The machine keeps the request and records its own work on it.
		if ('held' in granted) return;
		const { start, end } = granted;
		const lostAt = capacity.faults.lostAt(node.id, at, end);
		if (lostAt !== undefined && lostAt <= at) {
			// A machine already without power refuses the connection, and its caller hears so at once.
			k.traffic?.stay(trace, node.id, at, at, at, { rejected: true });
			trace.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: 0, rejected: true });
			return k.path.refuse(trace, at, node.label + ' is down.');
		}
		if (lostAt !== undefined) {
			// The machine drops the work it holds: its processor is free from the moment the power goes.
			if (at < lostAt) {
				const state = capacity.machine(node.id);
				state.free = Math.min(end, lostAt);
			}
			const begins = Math.min(start, lostAt);
			k.traffic?.stay(trace, node.id, at, begins, lostAt, {
				store: granted.store, plannedEnd: end, waitsAt: granted.waitsAt,
			});
			trace.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: Math.round(Math.max(0, begins - at)), operation: hop.reason });
			trace.failure = node.label + ' was offline during signal loss.';
			trace.outcome = 'down';
			k.schedule(lostAt, { kind: 'failed', trace });
			return;
		}
		k.traffic?.stay(trace, node.id, at, start, end, { waitsAt: granted.waitsAt, store: granted.store });
		trace.steps.push({ name: node.label, node: node.id, kind: node.kind, wait: Math.round(start - at), operation: hop.reason });
		k.schedule(granted.readyAt ?? end, { kind: 'processed', trace,
			hop: granted.readyAt === undefined ? hop : { ...hop, replyAt: end } });
	}

	/** The clock reached a whole second: every machine with timed work does it, in installation order. */
	wake(at: number) {
		for (const node of this.kernel.board.nodes) this.stationOf(node).wake?.(node, at, this.kernel);
	}

	powerLost(node: Machine, at: number) {
		this.stationOf(node).powerLost?.(node, at, this.kernel);
	}

	/** The floor was edited: every machine still on it drops what it can no longer hold, in installation order. */
	edited(at: number) {
		for (const node of this.kernel.board.nodes) this.stationOf(node).edited?.(node, at, this.kernel);
	}

	/** A request ended while the machine its walk is on kept a place for it. */
	abandoned(trace: Trace, at: number) {
		const node = trace.walk && this.kernel.graph.machine(trace.walk.node);
		if (node) this.stationOf(node).abandoned?.(trace, node, at, this.kernel);
	}

	/** How busy `node` says it is at `at`, for a machine whose processor does not say. */
	load(node: Machine, at: number) {
		return this.stationOf(node).load?.(node, at, this.kernel);
	}

	private deliver(message: Message, at: number) {
		const k = this.kernel, { cable } = message;
		if (message.dropped && message.droppedPacket !== undefined) k.traffic?.end(message.droppedPacket, at, true);
		const node = !message.dropped && k.graph.installed(cable) ? k.graph.machine(cable.to) : undefined;
		if (node) this.stationOf(node).receive?.(message, node, at, k);
	}
}
