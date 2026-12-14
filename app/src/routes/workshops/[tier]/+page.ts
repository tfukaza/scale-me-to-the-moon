import { error, redirect } from '@sveltejs/kit';
import { difficulties, tierDesk, tierSlug } from '$lib/campaign/availability';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const tier = difficulties.find(item => tierSlug(item) === params.tier);
	if (!tier) error(404, 'Unknown difficulty');
	redirect(307, tierDesk(tier));
};
