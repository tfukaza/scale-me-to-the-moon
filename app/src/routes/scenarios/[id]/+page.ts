import { rankChapterLocation } from '$lib/campaign/rank-chapters';
import { chapterLocation, currentGoal } from '$lib/campaign/chapters';
import { requireAvailableTier, requireStandaloneLevel } from '$lib/campaign/availability';
import { error, redirect } from '@sveltejs/kit';
import { installedProfiles } from '$lib/campaign/installed-profiles';
import type { PageLoad } from './$types';
export const load: PageLoad = ({ params, url }) => {
	const chapter = chapterLocation(currentGoal(params.id));
	if (chapter) redirect(307, chapter.href);
	const scenario = installedProfiles.get(params.id)?.goal;
	if (!scenario) error(404, 'Unknown scenario');
	requireAvailableTier(scenario.tier);
	const ranked=rankChapterLocation(scenario.tier,params.id);
	if(ranked)redirect(307,ranked.href);
	requireStandaloneLevel(scenario.tier);
	if (url.searchParams.get('view') === 'worksheet')
		redirect(307, url.pathname);
	return { id: params.id };
};
