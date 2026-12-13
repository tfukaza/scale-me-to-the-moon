import { Faults } from './faults';
import type { Service, ServiceState } from './kernel';

/**
 * The capacity of a floor where nothing fails and no request gives up waiting: one processor per machine, kept in
 * the engine's saved state under the machine's id.
 */
export function steadyService(engine: { readonly states: Map<string, ServiceState>; readonly interval: number }): Service {
	return {
		faults: new Faults(() => null),
		machine(id) {
			let state = engine.states.get(id);
			if (!state) engine.states.set(id, state = { free: 0 });
			return state;
		},
		second: () => engine.interval,
		patience: () => Infinity,
	};
}
