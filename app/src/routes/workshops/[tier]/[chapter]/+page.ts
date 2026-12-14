import { error, redirect } from '@sveltejs/kit';
import { findChapter, chapterLocation, currentGoal } from '$lib/campaign/chapters';
import { difficulties, tierAvailable, tierDesk, tierSlug } from '$lib/campaign/availability';
import type { PageLoad } from './$types';
export const load: PageLoad = ({ params, url }) => {
	const tier = difficulties.find((t) => tierSlug(t) === params.tier);
	if (!tier) error(404, 'Unknown difficulty');
	const chapter = findChapter(params.chapter);
	if (tier === 'Staff' && ['support-agent', 'agent-platform'].includes(params.chapter)) {
		const previous = url.searchParams.get('workload') ?? 'support-agent-launch';
		if (
			params.chapter === 'support-agent' ||
			(currentGoal(previous) !== previous && url.searchParams.has('workload'))
		) {
			const dest = new URL(
				chapterLocation(currentGoal(previous))?.href ?? chapterLocation('platform-teams')!.href,
				url,
			);
			for (const [k, v] of url.searchParams) if (k !== 'workload') dest.searchParams.set(k, v);
			redirect(307, dest.pathname + dest.search);
		}
	}
	if (params.chapter === 'blog-data' && tier === 'Senior') {
		const goal = url.searchParams.get('workload') ?? 'three-tier-blog';
		const target = chapterLocation(goal);
		if (target && ['blog-data', 'byline'].includes(target.chapter.id)) redirect(307, target.href);
	}
	if (!chapter || chapter.tier !== tier) error(404, 'Unknown scenario');
	const old = url.searchParams.get('workload') ?? chapter.workloads[0];
	if (
		(chapter.id === 'short-links' && old === 'split-links') ||
		(chapter.id === 'dispatch' && old === 'keyed-order') ||
		(chapter.id === 'worker-recovery' && ['worker-ack', 'dead-letters'].includes(old)) ||
		(chapter.id === 'auction-night' && old === 'auction-night-check')
	) {
		const replacement = chapterLocation(currentGoal(old))!;

		const dest = new URL(replacement.href, url);
		for (const [k, v] of url.searchParams) if (k !== 'workload') dest.searchParams.set(k, v);
		redirect(307, dest.pathname + dest.search);
	}
	if (chapter.hidden || !tierAvailable(tier)) redirect(307, tierDesk(tier));
	const workload = url.searchParams.get('workload') ?? chapter.workloads[0];
	if (!chapter.workloads.includes(workload)) error(404, 'Unknown goal');
	return { chapter, workload, tier };
};
