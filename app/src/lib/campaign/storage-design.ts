import { fiberMount } from '../factory/topology';
import { attach, install, makeInstallation, type Installation, type Tool } from './equipment';
import type { ProfileFields } from './lab-profiles';
import type { Dial, Settings } from './runtime';

const field = (key: string, label: string, choices: string[], help: string): Dial => ({
	key,
	label,
	choices,
	help,
});
const products = field(
	'product',
	'Product layout',
	['Book columns', 'Category tables', 'Nullable columns', 'PostgreSQL JSONB', 'MongoDB document'],
	'Choose the preloaded layout used for a product page.',
);
const supplier = field(
	'supplier',
	'Supplier name',
	['Copy', 'Reference'],
	'Copy into every product or look up the shared supplier.',
);
const partition = field(
	'historyKey',
	'Partition key',
	['Event', 'User', 'User + month'],
	'Group events that are read together.',
);
const ordering = field(
	'historyOrder',
	'Clustering order',
	['Event ID', 'Newest first'],
	'Order rows inside each partition.',
);
const graph = field(
	'network',
	'Connections',
	['SQL scan', 'SQL index', 'Neo4j'],
	'Scan friendships, index both ends or follow graph relationships.',
);
const depth = field(
	'depth',
	'Search depth',
	['1 hop', '2 hops', '3 hops', '2 hops · cap 8'],
	'Limit distance and optionally follow only the first eight connections per neighbor.',
);
const orders = field(
	'orders',
	'Order write',
	['Separate writes', 'Transaction'],
	'Save the order and reserve stock together or independently in PostgreSQL.',
);
const activity = field(
	'events',
	'Activity lookup',
	['SQL scan', 'SQL ordered index', 'DynamoDB by event', 'Cassandra by user'],
	'Find the latest ten events per user.',
);
export const controls: Partial<Record<Tool, Dial[]>> = {
	app: [products, supplier, graph, depth, orders, activity],
	cassandra: [partition, ordering],
};
const profile = (
	stores: Tool[],
	app: string[],
	extra: ProfileFields = {},
): { tools: Tool[]; fields: ProfileFields } => ({ tools: ['fiber', 'app', ...stores], fields: { app, ...extra } });
export const profiles: Record<string, ReturnType<typeof profile>> = {
	'product-catalog': profile(['db', 'mongo'], ['product', 'supplier']),
	'history-store': profile(['cassandra'], [], { cassandra: ['historyKey', 'historyOrder'] }),
	people: profile(['db', 'neo'], ['network', 'depth']),
	marketplace: profile(
		['db', 'mongo', 'neo', 'cassandra', 'dynamo'],
		['product', 'orders', 'events', 'network', 'depth'],
	),
};
export const specs: Record<string, [string, string, string, string, string]> = {
	'new-products': ['product-catalog', 'Beyond books', 'product', 'Book columns', 'Category tables'],
	'product-page': ['product-catalog', 'One product page', 'product', 'Category tables', 'MongoDB document'],
	'supplier-edit': ['product-catalog', 'A supplier changes its name', 'supplier', 'Copy', 'Reference'],
	'find-events': ['history-store', 'Find my activity', 'historyKey', 'Event', 'User'],
	'latest-events': ['history-store', 'Newest first', 'historyOrder', 'Event ID', 'Newest first'],
	'archive-events': ['history-store', 'A year of activity', 'historyKey', 'User', 'User + month'],
	'direct-friends': ['people', 'Who knows Jo?', 'network', 'SQL scan', 'SQL index'],
	'mutual-friends': ['people', 'Friends of friends', 'depth', '1 hop', '2 hops'],
	'popular-friends': ['people', 'The popular organizer', 'depth', '2 hops', '2 hops · cap 8'],
	'market-storage': ['marketplace', 'Opening day', 'orders', 'Separate writes', 'Transaction'],
};
export function starter(id: string) {
	const [chapter, , key, initial] = specs[id];
	const b = makeInstallation(),
		f = install(b, 'fiber', fiberMount.x, fiberMount.y),
		a = install(b, 'app', 256, 224);
	attach(b, f, a);
	const stores = profiles[chapter].tools
		.slice(2)
		.map((t, i) => install(b, t, 512 + (i % 2) * 192, 96 + Math.floor(i / 2) * 192));
	for (const s of stores) attach(b, a, s);
	const settings: Settings = chapter === 'history-store' ? stores[0].settings : a.settings;
	if (chapter === 'history-store')
		Object.assign(settings, {
			historyKey: 'User',
			historyOrder: id === 'archive-events' ? 'Newest first' : 'Event ID',
		});
	if (chapter === 'people')
		Object.assign(settings, { network: id === 'popular-friends' ? 'Neo4j' : 'SQL index', depth: '1 hop' });
	if (chapter === 'product-catalog') Object.assign(settings, { product: 'MongoDB document', supplier: 'Copy' });
	if (chapter === 'marketplace')
		Object.assign(settings, {
			product: 'Category tables',
			events: 'SQL scan',
			network: 'SQL index',
			depth: '2 hops',
		});
	settings[key] = initial;
	return b;
}
export function solve(id: string, b: Installation) {
	const [chapter, , key, , value] = specs[id];
	const settings = b.nodes.find((n) => n.tool === (chapter === 'history-store' ? 'cassandra' : 'app'))!.settings;
	settings[key] = value;
	if (id === 'mutual-friends') settings.network = 'Neo4j';
	if (id === 'market-storage')
		Object.assign(settings, {
			product: 'PostgreSQL JSONB',
			events: 'Cassandra by user',
			network: 'Neo4j',
			depth: '2 hops · cap 8',
		});
}
