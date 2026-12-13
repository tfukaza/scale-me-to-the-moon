import { rankChapterLocation } from '$lib/campaign/rank-chapters';
import { redirect } from '@sveltejs/kit';
import { requireAvailableTier, requireStandaloneLevel } from '$lib/campaign/availability';
import { scenarioById } from '$lib/factory/scenario-menu';

export const ssr = false;

export function load() {
	const scenario = scenarioById.get('link-exchange');
	if(scenario){
		requireAvailableTier(scenario.difficulty);
		const location=rankChapterLocation(scenario.difficulty,scenario.id);
		if(location)redirect(307,location.href);
	}
	requireStandaloneLevel(scenario?.difficulty);
}
