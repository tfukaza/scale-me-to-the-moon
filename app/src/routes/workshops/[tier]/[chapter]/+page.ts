import { error, redirect } from '@sveltejs/kit';
import { findChapter } from '$lib/campaign/chapters';
import { difficulties, tierAvailable, tierDesk, tierSlug } from '$lib/campaign/availability';
import type { PageLoad } from './$types';
export const load: PageLoad = ({ params, url }) => {
	const tier = difficulties.find((t) => tierSlug(t) === params.tier);
	if (!tier) error(404, 'Unknown rank');
	const chapter = findChapter(params.chapter);
	if (!chapter || chapter.tier !== tier) error(404, 'Unknown workshop chapter');
	if (chapter.hidden || !tierAvailable(tier)) redirect(307, tierDesk(tier));
	const workload = url.searchParams.get('workload') ?? chapter.workloads[0];
	if (!chapter.workloads.includes(workload)) error(404, 'Unknown chapter workload');
	return { chapter, workload, tier };
};
