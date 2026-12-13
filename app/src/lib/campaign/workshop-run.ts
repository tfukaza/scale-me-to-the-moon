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
