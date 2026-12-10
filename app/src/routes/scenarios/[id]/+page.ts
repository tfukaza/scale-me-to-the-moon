import { drillById } from '$lib/redundancy/scenarios';
import { requireAvailableTier } from '$lib/campaign/availability';
import { error, redirect } from '@sveltejs/kit';
import { missionById } from '$lib/campaign/catalog';
import type { PageLoad } from './$types';
export const load: PageLoad = ({ params, url }) => {
	const scenario = missionById.get(params.id) ?? drillById.get(params.id);
	if (!scenario) error(404, 'Unknown scenario');
	requireAvailableTier(scenario.tier);
	if (url.searchParams.get('view') === 'worksheet')
		redirect(307, url.pathname);
	return { id: params.id };
};
