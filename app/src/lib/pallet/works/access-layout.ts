import type { SearchProgram } from '../../campaign/ai-workload';
import type { Mark } from './types';

export interface AccessLayout {
	readonly filter: boolean;
	readonly clone: boolean;
	readonly checkHits: boolean;
	readonly chain?: 'filter' | 'clone';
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
