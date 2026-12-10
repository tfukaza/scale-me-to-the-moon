import { error, redirect } from '@sveltejs/kit';
import { difficulties, requireAvailableTier, tierDesk, tierSlug } from '$lib/campaign/availability';
import { missionById } from '$lib/campaign/catalog';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params, url }) => {
	const tier = difficulties.find(item => tierSlug(item) === params.tier);
	if (!tier) error(404, 'Unknown workshop');
	requireAvailableTier(tier);
	const chapter = url.searchParams.get('chapter');
	if (chapter === 'first-server') redirect(307, '/tutorial');
	if (chapter) {
		if (missionById.get(chapter)?.tier !== tier) error(404, 'Unknown workshop scenario');
		redirect(307, '/scenarios/' + chapter);
	}
	redirect(307, tierDesk(tier));
};
