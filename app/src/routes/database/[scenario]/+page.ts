import { error } from '@sveltejs/kit';
import { databaseScenarios } from '$lib/factory/field-db/scenarios';
import { requireAvailableTier } from '$lib/campaign/availability';
import { scenarioById } from '$lib/factory/scenario-menu';
import type { PageLoad } from './$types';

export const ssr = false;
export const load: PageLoad = ({ params }) => {
	const definition = databaseScenarios.find(d => d.id === params.scenario);
	if (!definition) error(404, 'Scenario not found');
	const ranked = scenarioById.get(definition.id);
	if (ranked) requireAvailableTier(ranked.difficulty);
	return { definition };
};
