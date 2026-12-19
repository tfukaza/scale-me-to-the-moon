import type { Socket } from './types';
import { restoreAccess } from './access-layout';

/** Older builds had fixed hardware that is now removable. Restore only the
 * entire declared suffix. A partially missing wiring plan stays invalid. */
export function modulePins(sockets: readonly Socket[], pins: readonly number[]): readonly number[] {
	if (pins.length === sockets.length) return pins;
	if (pins.length + 2 === sockets.length && sockets.some((s) => s.accessPolicy))
		return restoreAccess(sockets, pins);
	// A save must end at a release boundary, never midway through a
	// wiring plan or between the two floor controls.
	if (
		sockets.findIndex((s) => s.legacyPin !== undefined) !== pins.length &&
		sockets.findIndex((s) => s.floorScale) !== pins.length
	)
		return pins;
	const restored = [...pins];
	for (let i = pins.length; i < sockets.length; i++) {
		const value = sockets[i].legacyPin;
		if (value === undefined) return pins;
		restored.push(value);
	}
	return restored;
}
