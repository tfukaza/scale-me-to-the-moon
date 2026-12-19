import { pads, socket, type Goal } from './records-core';
import type { RecordCard } from './records';

const stack = pads(['client', 'Visitors'], ['app', 'Node.js', 'nodejs'], ['store', 'PostgreSQL', 'postgresql']);
const products = pads(['client', 'Shoppers'], ['app', 'Node.js', 'nodejs'], ['store', 'Catalog']);
const folder = socket(
	2,
	'index',
	'Second index',
	'An ordered list by owner costs another write on every insert.',
	['Key only', false],
	['Add owner list', true],
);
const label = socket(
	2,
	'copy',
	'Shared name',
	'A reference adds a read. A copied name must change on every affected row.',
	['Reference', false],
	['Copy', true],
);
const articles = [folder, label];
const sku = socket(
	2,
	'shape',
	'Item details',
	'Each row costs 24 ms, each field slot 4 ms. Wide sends six slots. Flexible records send the fields present.',
	['Book fields', 'fixed'],
	['Linked rows', 'linked'],
	['Wide row', 'wide'],
	['JSONB', 'nested'],
	['Document', 'document'],
);
const catalog = [sku, label];
const links = [
	folder,
	socket(
		2,
		'secondary',
		'Reply after',
		'The primary key works when saved. The owner list may finish later.',
		['Both writes', 'together'],
		['Primary', 'later'],
	),
];
const match = [
	socket(
		1,
		'intersect',
		'Candidate IDs',
		'Fetch one list and filter whole records, or compare IDs in both lists before fetching.',
		['One list', false],
		['Intersect', true],
	),
	socket(
		2,
		'joined',
		'Index keys',
		'A combined key opens the matching pairs directly. Each publication must maintain another index.',
		['Separate', false],
		['Add pair', true],
	),
];
export const range = [
	socket(
		2,
		'key',
		'Partition by',
		'A query with the partition key goes straight to that group. Otherwise every partition must be searched.',
		['Event', 'id'],
		['Account', 'group'],
		['Account + month', 'month'],
	),
	socket(
		2,
		'sorted',
		'Order within key',
		'A matching order lets the reader stop when ten rows have arrived.',
		['Event ID', false],
		['Newest first', true],
	),
	socket(
		1,
		'extend',
		'Monthly reads',
		'A month contains up to 30 days. Crossing into a previous month opens another lookup.',
		['One month', false],
		['Fill the page', true],
	),
];
export const walk = [
	socket(
		2,
		'walk',
		'Find neighbors',
		'Scan all pairs, search an index per person, or follow a stored list of neighbors.',
		['Scan', 'scan'],
		['SQL index', 'index'],
		['Adjacency', 'adjacency'],
	),
	socket(
		1,
		'hops',
		'Expand',
		'One hop finds existing contacts. Deeper walks find suggestions through them.',
		['1 hop', 1],
		['2 hops', 2],
		['3 hops', 3],
	),
	socket(
		1,
		'cap',
		'Per neighbor',
		'A partial list saves work but can omit contacts deeper in the list.',
		['All', Infinity],
		['First 8', 8],
		['First 1', 1],
	),
];
const timely = (count: number): Goal => ['timely', 'Correct by 200 ms', count];
const fieldData = {
	rows: 100,
	fields: [
		['author', 'pages'],
		['memory', 'screen'],
		['size', 'fabric'],
	],
};
const archive = { rows: 73, fields: [[]] };
const studio = { op: 'insert', existing: 800, total: 3, gap: 120, unit: 5 } as const;
const predicates = { width: 10, total: 1000 };
const history = pads(['client', 'Jo'], ['app', 'Node.js', 'nodejs'], ['store', 'Activity']);
const network = pads(['client', 'Jo'], ['app', 'Node.js', 'nodejs'], ['store', 'Connections']);
const suggestion = { expected: 'Rae', mutual: 2, crowd: 140 };

export const shelves: RecordCard[] = [
	{
		id: 'blog-data',
		goal: 1,
		title: 'Import the archive',
		brief:
			'Twenty posts arrive together. Save every post within 200 ms. A row takes 7 ms and an owner entry adds 9 ms.',
		lesson: 'An index saves future readers work, but every new post must maintain it.',
		pads: stack,
		sockets: articles,
		start: [1, 0],
		work: { op: 'insert', total: 20, existing: 0, gap: 0, unit: 1 },
		targets: [
			['direct', 'Posts saved', 20],
			['ack', 'Slowest save', 200, true, 'ms'],
		],
	},
	{
		id: 'blog-data',
		goal: 2,
		title: 'The newsletter rush',
		brief:
			'A post and its author page alternate every 16 ms. Each post needs its byline. Each author page asks for five posts.',
		lesson:
			'A grouped index cuts the scan. Copying a name saves a lookup but makes later corrections more expensive.',
		pads: stack,
		sockets: articles,
		start: [0, 0],
		work: { op: 'read', fields: archive, repeat: 16, gap: 16, sequence: ['item', 'owner'] },
		targets: [timely(31)],
	},
	{
		id: 'product-catalog',
		goal: 1,
		title: 'New products',
		brief:
			'Show author and pages for books, memory and screen for laptops, size and fabric for shirts. Every page needs both fields.',
		lesson: 'Extra rows and flexible fields both preserve varied specs. Check how much work each page takes.',
		pads: products,
		sockets: catalog,
		start: [0, 1],
		work: { op: 'read', fields: fieldData, repeat: 3, gap: 100, sequence: ['item'] },
		targets: [timely(3)],
	},
	{
		id: 'product-catalog',
		goal: 2,
		title: 'The first sale',
		brief:
			'A shopper arrives every 34 ms for 20 pages. Each needs both specs and the supplier name. Check how long the last shopper waits.',
		lesson:
			'A compact record costs one fetch. Keeping two related records separate can build a queue during the sale.',
		pads: products,
		sockets: catalog,
		start: [1, 1],
		work: { op: 'read', fields: fieldData, repeat: 20, gap: 34, sequence: ['item'] },
		targets: [timely(19)],
	},
	{
		id: 'product-catalog',
		goal: 3,
		title: 'One supplier, 100 pages',
		brief:
			'A supplier changes its name on 100 listings. Each edit costs 3 ms. Confirm within 200 ms and serve the corrected pages.',
		lesson: 'A reference changes every page through one shared row. Readers pay for the extra lookup.',
		pads: products,
		sockets: catalog,
		start: [3, 1],
		work: { op: 'read', fields: { ...fieldData, rename: true }, repeat: 6, gap: 90, sequence: ['item'] },
		targets: [['ack', 'Name saved', 200, true, 'ms'], timely(6)],
	},
	{
		id: 'short-links',
		goal: 1,
		title: 'The ticket printer',
		brief:
			'Three links must each redirect at confirmation within 60 ms. The studio list can finish later but must include every new code.',
		lesson: 'Confirming a key before its secondary index is ready shortens the printer wait.',
		pads: stack,
		sockets: links,
		start: [1, 0],
		work: studio,
		targets: [
			['direct', 'Working codes', 3],
			['indexed', 'Listed by end', 3],
			['ack', 'Slowest save', 60, true, 'ms'],
		],
	},
	{
		id: 'short-links',
		goal: 2,
		title: 'Check before printing',
		brief:
			'An editor now checks the studio list at each confirmation. All three codes must appear immediately. The printer can wait 100 ms.',
		lesson: 'Waiting for the secondary index buys immediate visibility at the cost of a slower acknowledgement.',
		pads: stack,
		sockets: links,
		start: [1, 1],
		work: studio,
		targets: [
			['direct', 'Working codes', 3],
			['listed', 'Listed at save', 3],
			['ack', 'Slowest save', 100, true, 'ms'],
		],
	},
	{
		id: 'unexpected-query',
		goal: 1,
		title: 'A festival shortlist',
		brief:
			'Find ten Japanese comedies among 1,000 trailers. Keep both existing indexes and use no more storage for new ones.',
		lesson: 'Intersecting two ID lists saves full record fetches while still reading both lists.',
		pads: stack,
		sockets: match,
		start: [0, 0],
		work: { op: 'read', search: predicates, sequence: ['match'], repeat: 1, gap: 0 },
		targets: [timely(1), ['indexes', 'Indexes kept', 2, true]],
	},
	{
		id: 'unexpected-query',
		goal: 2,
		title: 'The daily filter',
		brief: 'Eight searches arrive 24 ms apart. Storage now allows a third index. Return every shortlist on time.',
		lesson: 'A combined key cuts the number of index entries visited for a repeated pair of fields.',
		pads: stack,
		sockets: match,
		start: [1, 0],
		work: { op: 'read', search: predicates, sequence: ['match'], repeat: 8, gap: 24 },
		targets: [timely(8), ['indexes', 'Indexes kept', 3, true]],
	},
	{
		id: 'byline',
		goal: 1,
		title: 'The byline correction',
		brief:
			'Correct one author on 73 posts. A name edit takes 3 ms per row. Serve the corrected posts and the author’s list.',
		lesson: 'Referencing the author saves writes. An index separately speeds up the author’s list.',
		pads: stack,
		sockets: articles,
		start: [0, 1],
		work: { op: 'read', fields: { ...archive, rename: true }, sequence: ['item', 'owner'], gap: 40, repeat: 5 },
		targets: [['ack', 'Name saved', 200, true, 'ms'], timely(10)],
	},
	{
		id: 'history-store',
		goal: 1,
		title: 'Was that my login?',
		brief:
			'Jo knows her account but no event IDs. Find the ten latest events among 20 accounts with ten events each.',
		lesson:
			'Group by a field the request actually supplies. An event ID lookup is useful only when you have the ID.',
		pads: history,
		sockets: range,
		start: [0, 0, 0],
		work: { op: 'read', history: { accounts: 20, days: 10, take: 10 }, sequence: ['history'], gap: 0, repeat: 1 },
		targets: [timely(1)],
	},
	{
		id: 'history-store',
		goal: 2,
		title: 'A frequent traveler',
		brief:
			'Jo now has 90 events. Five devices ask for the latest ten, 30 ms apart. How many rows does each page examine?',
		lesson:
			'Sorting at storage lets a read stop early. Grouping alone can still require sorting the entire account.',
		pads: history,
		sockets: range,
		start: [1, 0, 0],
		work: { op: 'read', history: { accounts: 3, days: 90, take: 10 }, sequence: ['history'], gap: 30, repeat: 5 },
		targets: [timely(5)],
	},
	{
		id: 'history-store',
		goal: 3,
		title: 'Across the month boundary',
		brief:
			'Jo has 365 daily events and only five this month. Keep groups small and fetch ten newest events for five devices, 30 ms apart.',
		lesson:
			'A monthly key bounds partition growth. Read back into older buckets until the requested page is full.',
		pads: history,
		sockets: range,
		start: [1, 1, 0],
		work: { op: 'read', history: { accounts: 3, days: 365, take: 10 }, sequence: ['history'], gap: 30, repeat: 5 },
		targets: [timely(5), ['size', 'Largest group', 30, true]],
	},
	{
		id: 'people',
		goal: 1,
		title: 'Jo’s contacts',
		brief:
			'Jo wants her direct contacts Bo and Cy. The network also contains 96 unrelated pairs. Trace the cost of locating Jo’s edges.',
		lesson: 'Looking up neighbors by ID avoids scanning unrelated friendships.',
		pads: network,
		sockets: walk,
		start: [0, 0, 0],
		work: {
			op: 'read',
			graph: { expected: 'Bo + Cy', mutual: 0, crowd: 0 },
			sequence: ['neighbors'],
			repeat: 1,
			gap: 0,
		},
		targets: [timely(1)],
	},
	{
		id: 'people',
		goal: 2,
		title: 'Two paths to Rae',
		brief:
			'Bo and Cy both know Rae. Show her once as a suggestion with two mutual contacts. Five readers ask together.',
		lesson: 'Each hop expands new neighbors. Adjacency avoids a fresh index search at each stop.',
		pads: network,
		sockets: walk,
		start: [1, 0, 0],
		work: { op: 'read', graph: { ...suggestion, crowd: 0 }, sequence: ['neighbors'], repeat: 5, gap: 0 },
		targets: [timely(5)],
	},
	{
		id: 'people',
		goal: 3,
		title: 'The popular friend',
		brief:
			'Bo has 140 new contacts after Rae. Three visitors still need Rae with two mutual contacts. Can the search stop early?',
		lesson:
			'A cap saves work but depends on edge order. Moving Rae beyond the cutoff can hide one of the two paths.',
		pads: network,
		sockets: walk,
		start: [2, 1, 0],
		work: { op: 'read', graph: suggestion, sequence: ['neighbors'], repeat: 3, gap: 0 },
		targets: [timely(3)],
	},
	{
		id: 'marketplace',
		goal: 1,
		title: 'A marketplace under load',
		brief:
			'A request arrives every 22 ms. Keep specs, latest history and recommendations correct. A fault interrupts checkout between the order and stock writes.',
		lesson:
			'Separate stores buy independent queues. A transaction protects both checkout writes even when the network fails.',
		pads: pads(
			['app', 'Node.js', 'nodejs'],
			['store', 'Documents'],
			['store', 'PostgreSQL', 'postgresql'],
			['store', 'Activity'],
			['store', 'Graph'],
		),
		sockets: [
			socket(
				2,
				'atomic',
				'Checkout',
				'The order and stock change together in a transaction. This costs one extra storage step.',
				['Two writes', false],
				['Transaction', true],
			),
			socket(
				0,
				'shape',
				'Products',
				'Book fields omit laptop specs. Documents get a separate $12/hr store. The other layouts share the primary.',
				['Book fields', 'fixed'],
				['Category rows', 'linked'],
				['JSONB', 'nested'],
				['Documents', 'document'],
			),
			socket(
				0,
				'archive',
				'History route',
				'Sharing the $12/hr primary saves rent. A dedicated history queue costs $10/hr.',
				['Primary', 'shared'],
				['Activity', 'separate'],
			),
			socket(
				0,
				'key',
				'History key',
				'Jo knows her account number. Event IDs are unknown. Both layouts order events newest first.',
				['Event', 'id'],
				['Account', 'group'],
			),
			socket(
				0,
				'graph',
				'Graph route',
				'Recommendations can share the primary queue or use a dedicated $10/hr graph store.',
				['Primary', 'shared'],
				['Graph', 'separate'],
			),
		],
		start: [0, 0, 0, 0, 0],
		work: {
			op: 'read',
			fields: fieldData,
			history: { accounts: 3, days: 90, take: 10 },
			graph: suggestion,
			sequence: ['neighbors', 'item', 'checkout', 'history'],
			interrupt: 3,
			gap: 22,
			repeat: 20,
			documents: 1,
		},
		targets: [timely(76), ['partial', 'Partial orders', 0, true], ['lease', 'Storage', 34, true, '$/hr']],
	},
];
