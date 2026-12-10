import { requireAvailableTier } from '$lib/campaign/availability';
import { scenarioById } from '$lib/factory/scenario-menu';

export const ssr = false;

export function load() {
	const scenario = scenarioById.get('link-exchange');
	if (scenario) requireAvailableTier(scenario.difficulty);
}
