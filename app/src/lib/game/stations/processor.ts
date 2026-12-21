import { reserveService, type Processor } from '../../factory/machine-service';
import { serviceCapacity, type Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Service } from '../engine/kernel';
import type { Admission, Rejection } from '../engine/station';

/** Requests per second `node` serves on the floor `c` describes. */
export const serviceRate = (node: Machine, c: Service) => c.rate?.(node) ?? serviceCapacity(node);

/** Reserves the machine's one processor for a request, in arrival order. `work` scales its service time. */
export function serveInTurn(trace: Trace, node: Machine, at: number, c: Service, work = 1, limit?: number): Admission {
	const slot = reserveService(c.machine(node.id), at, serviceRate(node, c), c.patience(trace, at), work, limit);
	return typeof slot === 'string' ? queueFull(node, at, c) : slot;
}

/** The request would wait past its patience: the machine turns it away. */
export function queueFull(node: Machine, at: number, c: Service): Rejection {
	return { failure: node.label + ' queue is full.', wait: Math.round(Math.max(at, c.machine(node.id).free) - at) };
}

/** The same CPU admission primitive for service endpoints without a factory Trace. */
export function serveProcessor(state: Processor, at: number, rate: number, waitUntil: number, limit?: number, work = 1) {
	return reserveService(state, at, rate, waitUntil, work, limit);
}
