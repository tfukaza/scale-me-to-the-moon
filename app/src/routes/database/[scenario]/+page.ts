import { rankChapterLocation } from '$lib/campaign/rank-chapters';
import { chapterLocation } from '$lib/campaign/chapters';
import { error, redirect } from '@sveltejs/kit';
import { databaseScenarios } from '$lib/factory/field-db/scenarios';
import { requireAvailableTier, requireStandaloneLevel } from '$lib/campaign/availability';
import { scenarioById } from '$lib/factory/scenario-menu';
import type { PageLoad } from './$types';

export const ssr = false;
export const load: PageLoad = ({ params }) => {
	const chapter = chapterLocation(params.scenario);
	if (chapter) redirect(307, chapter.href);
	const definition = databaseScenarios.find(d => d.id === params.scenario);
	if (!definition) error(404, 'Scenario not found');
	const ranked = scenarioById.get(definition.id);
	if(ranked) {
		requireAvailableTier(ranked.difficulty);
		const location=rankChapterLocation(ranked.difficulty,ranked.id);
		if(location)redirect(307,location.href);
	}
	requireStandaloneLevel(ranked?.difficulty);
	return { definition };
};
