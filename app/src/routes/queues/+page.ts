import { redirect } from '@sveltejs/kit';
import { requireStandaloneLevel } from '$lib/campaign/availability';
import { chapterLocation } from '$lib/campaign/chapters';
import type { PageLoad } from './$types';

const workloads: Record<string, string> = {
	priority: 'priority-fairness',
	order: 'keyed-order',
	receipt: 'idempotent-writes',
	audit: 'late-audit',
};
export const load: PageLoad = ({ url }) => {
	const workload = workloads[url.searchParams.get('stage') ?? ''];
	if (workload) redirect(307, chapterLocation(workload)!.href);
	requireStandaloneLevel();
};
