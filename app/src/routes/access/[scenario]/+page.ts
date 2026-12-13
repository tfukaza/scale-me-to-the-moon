import { rankChapterLocation } from '$lib/campaign/rank-chapters';
import { chapterLocation } from '$lib/campaign/chapters';
import { error, redirect } from '@sveltejs/kit';
import { accessScenarios } from '$lib/factory/access-scenarios';
import { requireAvailableTier, requireStandaloneLevel } from '$lib/campaign/availability';
import { scenarioById } from '$lib/factory/scenario-menu';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const chapter = chapterLocation(params.scenario);
	if (chapter) redirect(307, chapter.href);
	const scenario = accessScenarios.find((item) => item.id === params.scenario);
	if (!scenario) error(404, 'Scenario not found');
	const ranked = scenarioById.get(scenario.id);
	if(ranked) {
		requireAvailableTier(ranked.difficulty);
		const location=rankChapterLocation(ranked.difficulty,ranked.id);
		if(location)redirect(307,location.href);
	}
	requireStandaloneLevel(ranked?.difficulty);
	return { scenario };
};
