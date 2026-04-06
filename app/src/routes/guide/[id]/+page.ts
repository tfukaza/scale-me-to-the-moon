import { getArticle } from '$lib/guide/articles';
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const article = getArticle(params.id);
	if (!article) throw error(404, 'Article not found');
	return { article };
};
