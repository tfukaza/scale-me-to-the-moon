import type { Installation } from './equipment';
import { requireInstalledProfile } from './installed-profiles';
import type { Mission } from './runtime';
import { startSimulation } from './simulation-profile';

export { hasServingSpare } from './installed-systems';

function installedProfile(id: string) {
	return requireInstalledProfile(id);
}

export function installedWorkloadVariant(id: string) {
	return installedProfile(id).variant;
}

export function installedMission(id: string, board: Installation, variant?: string): Mission {
	const profile = installedProfile(id);
	return {
		...profile.goal,
		start: (settings, seed) => startSimulation(profile, { board, settings, variant }, seed),
	};
}

/**
 * The run an edited floor carries on with: a fresh run of the edited design, brought to the moment of the scenario
 * the floor was showing. An edit keeps the clock and the place in the workload; it does not send the player back
 * to the start. A floor that had reached the end of its run starts over.
 *
 * The edited design is replayed from the start to that moment, so the floor shows what this design would be doing
 * now. Packets and warmed state of the design before the edit are not carried across.
 */
export function carryOn(mission: Mission, playing: { readonly time: number; readonly done: boolean } | undefined,
	playhead: number, seed = 7143) {
	const next = mission.start({}, seed);
	if (playing && !playing.done) {
		const shown = Math.max(0, Math.min(playhead, playing.time, next.duration));
		// Whole intervals, far enough to cover the playhead.
		next.advanceTo(Math.min(next.duration, Math.ceil(shown / next.interval) * next.interval));
	}
	return next;
}
