import { reserveService } from '../../factory/machine-service';
import { serviceCapacity, type Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Capacity } from '../engine/kernel';
import type { Admission, Rejection } from '../engine/station';

/** Reserves the machine's one processor for a request, in arrival order. */
export function serveInTurn(trace: Trace, node: Machine, at: number, c: Capacity): Admission {
	const slot = reserveService({ processor: c.machine(node.id) }, at, serviceCapacity(node), c.patience(trace),
		node.level, c.faults.incident, node.id);
	return typeof slot === 'string' ? queueFull(node, at, c) : slot;
}

/** The request would wait past its patience: the machine turns it away and counts the rejection. */
export function queueFull(node: Machine, at: number, c: Capacity): Rejection {
	const state = c.machine(node.id), second = c.second();
	if (state.rejections?.second === second) state.rejections.count++;
	else state.rejections = { second, count: 1 };
	return { failure: node.label + ' queue is full.', wait: Math.round(Math.max(at, state.free) - at) };
}
