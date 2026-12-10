import { error } from '@sveltejs/kit';
import { accessScenarios } from '$lib/factory/access-scenarios';
import { requireAvailableTier } from '$lib/campaign/availability';
import { scenarioById } from '$lib/factory/scenario-menu';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const scenario = accessScenarios.find((item) => item.id === params.scenario);
	if (!scenario) error(404, 'Scenario not found');
	const ranked = scenarioById.get(scenario.id);
	if (ranked) requireAvailableTier(ranked.difficulty);
	return { scenario };
};
