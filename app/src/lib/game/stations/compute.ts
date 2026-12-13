import { setLanes } from '../../factory/machine-service';
import type { Hop } from '../../factory/request-path';
import type { Machine } from '../../factory/topology';
import type { Trace } from '../../factory/workload';
import type { Floor, Kernel, Service } from '../engine/kernel';
import type { Station } from '../engine/station';
import { serveWithinLimit } from './processor';

/** What a floor supplies for machines that do a request's work themselves. */
export interface ComputeFloor extends Floor {
	/** How many requests `node` works on at the same time. */
	threads(node: Machine): number;
	/** The most requests `node` holds at once, waiting or running. It refuses arrivals past that. */
	admissionLimit(node: Machine): number;
}

/**
 * A service that does each request's work itself and answers: every thread serves one request at a time, first
 * come first served, and a request counts against the admission limit while it waits and while it runs.
 */
export class ComputeStation implements Station<Kernel<ComputeFloor>, Service> {
	admit(trace: Trace, node: Machine, at: number, _hop: Hop, k: Kernel<ComputeFloor>, capacity: Service) {
		const state = capacity.machine(node.id), threads = k.threads(node);
		if (state.lanes?.length !== threads) setLanes(state, threads, at);
		return serveWithinLimit(trace, node, at, capacity, k.admissionLimit(node));
	}

	serve(trace: Trace, _node: Machine, at: number, _hop: Hop, k: Kernel<ComputeFloor>) {
		k.path.reply(trace, at);
	}
}
