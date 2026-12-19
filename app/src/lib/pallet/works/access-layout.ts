import type { SearchProgram } from '../../campaign/ai-workload';
import { lookupRoof, type ServiceLane } from './service-lanes';
import type { Mark, Socket } from './types';

export interface AccessLayout {
	readonly filter: boolean;
	readonly clone: boolean;
	readonly checkHits: boolean;
	readonly chain?: 'filter' | 'clone';
}

/** A link passes the result to a second processor. On separate paths a
 * saved answer can return directly, before the access check. */
export function accessLayout(sockets: readonly Socket[], pins: readonly number[]) {
	const cpus = sockets.flatMap((s, i) => s.accessTools ? [s.accessTools[pins[i]]] : []);
	const link = pins[sockets.findIndex(s => s.accessLink)];
	const lanes: [ServiceLane, ServiceLane] = [
		{ tool: cpus[0], output: link === 1 ? 'peer' : 'reply' },
		{ tool: cpus[1], output: link === 2 ? 'peer' : 'reply' },
	];
	const roof = lookupRoof(lanes, 'cache');
	const chain = roof.chain;
	return {
		filter: cpus.includes('filter'),
		clone: cpus.includes('clone'),
		checkHits: chain === 'filter',
		chain, roof,
	};
}

export function accessPath(layout: AccessLayout, saved: boolean, refused: boolean): Mark['accessPath'] {
	if (layout.chain === 'filter') return { first: 'filter', next: refused ? undefined : 'clone', refused };
	if (layout.clone) return { first: 'clone', next: layout.filter && !saved ? 'filter' : undefined, refused };
	if (layout.filter) return { first: 'filter', refused };
}

export interface AccessCosts {
	readonly filter: number;
	readonly clone: number;
	readonly forward: number;
}

/** A split layout sends a miss back through the host inlet. Only the
 * linked layout can pass the same tray over a physical joint. Both
 * layouts have to wait for the lookup before acting on its result. */
export function accessProgram(layout: AccessLayout, costs: AccessCosts): SearchProgram {
	const cpu = { filter: 0, clone: 1, forward: 2 };
	const stop = (tool: keyof typeof cpu) => ({ cpu: cpu[tool], probe: tool === 'clone', check: tool === 'filter' });
	function path(saved: boolean, denied: boolean) {
		const route = accessPath(layout, saved, denied);
		const first = route?.first ?? 'forward';
		const stops = [stop(first)];
		if (route?.next) stops.push(stop(route.next));
		return stops;
	}
	return {
		stages: [costs.filter, costs.clone, costs.forward].map((serviceMs) => ({ serviceMs })),
		hit: path(true, false),
		miss: path(false, false),
		refusal: path(false, true),
	};
}

/** Restore the two former policy controls as a physical layout. Leave
 * malformed and partial saves untouched for the normal validation path. */
export function restoreAccess(sockets: readonly Socket[], saved: readonly number[]) {
	const policy = sockets.findIndex((s) => s.accessPolicy);
	const left = sockets.findIndex((s) => s.accessTools);
	if (policy < 0 || left < 0 || ![0, 1, 2].includes(saved[policy]) || ![0, 1].includes(saved[left]))
		return saved;
	const pins = [...saved];
	const open = saved[policy] === 0;
	// An unfiltered route has no Filter. A newly placed one starts at Members.
	if (open) pins[policy] = 1;
	const coversHits = !open && saved[left] === 1;
	pins[left] = coversHits ? 1 : 0;
	pins.push(open ? 0 : coversHits ? 1 : 2, open ? 0 : 1);
	return pins;
}
