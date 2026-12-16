import { redirect } from '@sveltejs/kit';
import { rankChapterLocation } from '$lib/campaign/rank-chapters';
import { browser } from '$app/environment';
import { requireAvailableTier, requireStandaloneLevel } from '$lib/campaign/availability';
import { chapterLocation } from '$lib/campaign/chapters';
import { scenarioById } from '$lib/factory/scenario-menu';
import { readPlayableFactoryRun } from '$lib/factory/workshops';
import type { PageLoad } from './$types';

export const ssr = false;
export const load: PageLoad = ({ url }) => {
	if (url.searchParams.get('guide') === 'first') redirect(307, '/tutorial/news');
	if (url.searchParams.get('desk') === 'contracts') redirect(307, '/?desk=contracts#new-grad');
	let contract = url.searchParams.get('contract');
	if (!contract && browser) {
		try {
			contract = readPlayableFactoryRun(localStorage)?.offer ?? null;
		} catch {
			/* Storage is optional. */
		}
	}
	const chapter = contract && chapterLocation(contract);
	if (chapter) redirect(307, chapter.href);
	const scenario = contract && scenarioById.get(contract);
	if (scenario && scenario.offer) {
		requireAvailableTier(scenario.difficulty);
		const location = rankChapterLocation(scenario.difficulty, scenario.id);
		if (location) redirect(307, location.href);
		requireStandaloneLevel(scenario.difficulty);
	} else redirect(307, '/?desk=contracts#new-grad');
};
