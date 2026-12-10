import { requireAvailableTier } from '$lib/campaign/availability';
import { scenarioById } from '$lib/factory/scenario-menu';

export function load() {
	const scenario = scenarioById.get('clickstream');
	if (scenario) requireAvailableTier(scenario.difficulty);
}
