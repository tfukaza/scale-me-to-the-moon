import { reserveService, type Processor } from '../../factory/machine-service';
import { serviceCapacity, type Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Service } from '../engine/kernel';
import type { Admission, Rejection } from '../engine/station';

/** Requests per second `node` serves on the floor `c` describes. */
export const serviceRate = (node: Machine, c: Service) => c.rate?.(node) ?? serviceCapacity(node);

/** Reserves the machine's one processor for a request, in arrival order. `work` scales its service time. */
export function serveInTurn(trace: Trace, node: Machine, at: number, c: Service, work = 1): Admission {
	const slot = reserveService(c.machine(node.id), at, serviceRate(node, c), c.patience(trace, at),
		c.faults.incident, node.id, work);
	return typeof slot === 'string' ? queueFull(node, at, c) : slot;
}

/**
 * Reserves a core for a request unless the machine already holds `limit` requests, waiting or running. Past the
 * limit the machine turns the request away.
 */
export function serveWithinLimit(trace: Trace, node: Machine, at: number, c: Service, limit: number): Admission {
	const state = c.machine(node.id), held = state.held ??= [];
	let kept = 0;
	for (let i = 0; i < held.length; i++) if (held[i] > at) held[kept++] = held[i];
	held.length = kept;
	if (kept >= limit) return queueFull(node, at, c);
	const granted = serveInTurn(trace, node, at, c);
	if (!('failure' in granted)) held.push(granted.end);
	return granted;
}

/** The request would wait past its patience: the machine turns it away and counts the rejection. */
export function queueFull(node: Machine, at: number, c: Service): Rejection {
	const state = c.machine(node.id), second = c.second();
	if (state.rejections?.second === second) state.rejections.count++;
	else state.rejections = { second, count: 1 };
	return { failure: node.label + ' queue is full.', wait: Math.round(Math.max(at, state.free) - at) };
}

/** The same CPU admission primitive for service endpoints without a factory Trace. */
export function serveProcessor(state: Processor, at: number, rate: number, waitUntil: number) {
	return reserveService(state, at, rate, waitUntil);
}
