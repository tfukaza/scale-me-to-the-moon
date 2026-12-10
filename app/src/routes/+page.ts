import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
	if (url.searchParams.has('contract')) {
		redirect(307, '/factory' + url.search);
	}
};
