import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	if (url.searchParams.get('lesson') !== 'kits/first-server/1') return;
	const next = new URL(url);
	next.searchParams.set('lesson', 'kits/pipe-desk/1');
	redirect(307, next.pathname + next.search);
};
