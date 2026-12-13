import { rankChapterLocation } from '$lib/campaign/rank-chapters';
import { chapterLocation } from '$lib/campaign/chapters';
import { drillById } from '$lib/redundancy/scenarios';
import { requireAvailableTier, requireStandaloneLevel } from '$lib/campaign/availability';
import { error, redirect } from '@sveltejs/kit';
import { missionById } from '$lib/campaign/catalog';
import type { PageLoad } from './$types';
export const load: PageLoad = ({ params, url }) => {
	const chapter = chapterLocation(params.id);
	if (chapter) redirect(307, chapter.href);
	const scenario = missionById.get(params.id) ?? drillById.get(params.id);
	if (!scenario) error(404, 'Unknown scenario');
	requireAvailableTier(scenario.tier);
	const ranked=rankChapterLocation(scenario.tier,params.id);
	if(ranked)redirect(307,ranked.href);
	requireStandaloneLevel(scenario.tier);
	if (url.searchParams.get('view') === 'worksheet')
		redirect(307, url.pathname);
	return { id: params.id };
};
