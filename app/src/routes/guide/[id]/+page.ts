import { error, redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

const relatedWorkshop: Readonly<Partial<Record<string, string>>> = {
	caching: 'redis-hot-key',
	'message-queues': 'worker-capacity',
	'server-queues': 'worker-capacity',
	'network-bandwidth': 'primary-capacity',
	'api-gateways': 'redis-hot-key',
	'nosql-eventual-consistency': 'embedded-store',
	'sql-vs-nosql': 'embedded-store',
};

export const load: PageLoad = ({ params }) => {
	const id = relatedWorkshop[params.id];
	if (!id || !Object.hasOwn(relatedWorkshop, params.id)) error(404, 'Article not found');
	redirect(307, '/scenarios/' + id);
};
