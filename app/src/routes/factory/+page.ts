import { redirect } from '@sveltejs/kit';
import { requireAvailableTier } from '$lib/campaign/availability';
import { scenarioById } from '$lib/factory/scenario-menu';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
	if (url.searchParams.get('guide') === 'first') redirect(307, '/tutorial');
	const scenario = scenarioById.get(url.searchParams.get('contract') ?? '');
	if (scenario?.offer) requireAvailableTier(scenario.difficulty);
};
