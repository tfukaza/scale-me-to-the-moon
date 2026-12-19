import type { Line } from './types';
import { records, type RecordCard } from './records';
import { pads, socket, type Goal } from './records-core';
import { bidding, burst, recovery } from './records-counters';
import { range, walk } from './records-shelves';
import type { WalkData } from './records-queries';

const timely = (n: number): Goal => ['timely', 'Complete in 200 ms', n];
const logPads = pads(
	['client', 'Launch dock'],
	['queue', 'Kafka', 'kafka'],
	['worker', 'Indexer'],
	['store', 'Search'],
);
const logLinks = [[1, 2], [2, 3]] as const;
const logTools = [
	{
		...recovery[0],
		title: 'Bookmark',
		help: 'On reconnect, resume from the saved offset or skip to the tail of the receipt roll.',
	},
	{
		...recovery[1],
		help: 'Kafka discards receipts this old at reconnect. A longer window keeps more entries on the roll.',
	},
	{
		...recovery[2],
		title: 'Revision stamp',
		help: 'Apply every receipt or skip a write when this blueprint already has the same revision.',
	},
];
const indexCards: RecordCard[] = [
	{
		id: 'indexes',
		goal: 1,
		cargo: 'order',
		title: 'A changed nozzle',
		promise: 'Nozzle v2 · ≤1 retained',
		brief:
			'Nozzle 1 changes at 4 s. Search loses its reader from 1 to 8 s. Keep at most one receipt on reconnect and return v2 by 12 s.',
		lesson:
			'The first receipt can expire because its revision was already stored. The retained edit still needs a reader that starts before it.',
		pads: logPads,
		links: logLinks,
		sockets: logTools,
		start: [0, 0, 0],
		work: {
			op: 'replay',
			down: 1000,
			up: 8000,
			events: [
				{ at: 0, id: 1, version: 1, part: 2 },
				{ at: 4000, id: 1, version: 2, part: 2 },
			],
			kit: { at: 11980, deadline: 12000, id: 1, version: 2, part: 2 },
		},
		targets: [
			['delivered', 'Current blueprint', 1],
			['retained', 'Receipts at reconnect', 1, true],
		],
	},
	{
		id: 'indexes',
		goal: 2,
		cargo: 'order',
		title: 'The same cone twice',
		promise: 'Cone v1 · 1 index write',
		brief:
			'Two presses send cone 2 v1 at 2 and 4 s. The reader is down from 1 to 13 s. Return that cone by 15 s with one index write. The roll has room for both.',
		lesson:
			'The offset locates retained work. It cannot recover expired entries or tell that two different receipts describe the same cone.',
		pads: logPads,
		links: logLinks,
		sockets: logTools,
		start: [1, 0, 0],
		work: {
			op: 'replay',
			down: 1000,
			up: 13000,
			events: [
				{ at: 2000, id: 2, version: 1, part: 0 },
				{ at: 4000, id: 2, version: 1, part: 0 },
			],
			kit: { at: 14980, deadline: 15000, id: 2, version: 1, part: 0 },
		},
		targets: [
			['delivered', 'Current blueprint', 1],
			['writes', 'Index writes', 1, true],
		],
	},
];

const auction = pads(['client', 'Bidders'], ['app', 'Node.js', 'nodejs'], ['store', 'PostgreSQL', 'postgresql'], ['cache', 'Redis', 'redis']);
const bids = { ...burst, kit: { part: 4, receipt: 5 } };
const correctBids: Goal[] = [
	['errors', 'Wrong receipts', 0, true],
	['wrong', 'Wrong ledgers', 0, true],
];
const auctionCards: RecordCard[] = [
	{
		id: 'auction-night',
		goal: 1,
		cargo: 'order',
		title: 'Fuel tank auction',
		brief:
			'A buyer offers 80 for each of 19 tanks. Nine lower bids follow 10 ms later. Return all 28 decisions correctly, 27 within 200 ms. A storage check takes 36 ms. Allow 23 checks.',
		lesson:
			'A later bidder can see the winning stamp after the first write. Grouping unrelated lots together also delays customers who could proceed independently.',
		pads: auction,
		sockets: bidding,
		start: [0, 0, 0, 0, 0],
		work: bids,
		targets: [...correctBids, timely(27), ['checks', 'Bid checks', 23, true]],
	},
	{
		id: 'auction-night',
		goal: 2,
		cargo: 'order',
		title: 'The closing bell',
		brief:
			'Bids arrive at 4,980 and 5,030 ms. Nothing may commit from 5,000 ms on. Spectators check tank 0 every 50 ms for 6 s. Keep all prices current with 16 storage reads and 24 bid checks.',
		lesson:
			'A bid can arrive before the bell and still reach storage too late. Compare a Redis reply with the bid book after a winning price changes.',
		pads: auction,
		sockets: bidding,
		start: [3, 0, 0, 0, 0],
		work: {
			...bids,
			changes: [
				...bids.changes,
				{ at: 4980, actor: 2, key: 0, value: 150, action: 'raise', expect: 'closed' },
				{ at: 5030, actor: 2, key: 0, value: 160, action: 'raise', expect: 'closed' },
			],
			reads: Array.from({ length: 120 }, (_, i) => ({ at: (i + 1) * 50, key: 0, expected: i < 2 ? 60 : 80 })),
		},
		targets: [
			...correctBids,
			timely(29),
			['checks', 'Bid checks', 24, true],
			['fresh', 'Current prices', 120],
			['fetches', 'Price reads at DB', 16, true],
		],
	},
];

const archive = pads(['client', 'Crews'], ['app', 'Node.js', 'nodejs'], ['store', 'Activity']);
const group = {
	...range[0],
	title: 'Partition stamp',
	options: ['Launch ID', 'Crew', 'Crew + month'],
	help: 'Each launch has a unique ID. Group its receipt with other rows carrying these stamps. A missing partition stamp means searching every partition.',
};
const sorting = {
	...range[1],
	title: 'Index order',
	options: ['Launch ID ↑', 'Day ↓'],
	help: 'Within each group, keep receipts by ID or newest day first. A matching order lets the reader stop at ten.',
};
const stacks = [group, sorting, range[2]];
const history = (accounts: number, days: number) => ({ accounts, days, take: 10, kit: { crew: 1, part: 3 } });
const historyCards: RecordCard[] = [
	{
		id: 'history-store',
		goal: 1,
		cargo: 'order',
		title: 'Which launches were ours?',
		brief:
			'Twenty crews launched once a day for ten days. Crew 1 knows no launch IDs. Deliver their ten receipt capsules newest first in 200 ms. Each shows crew/day.',
		lesson:
			'One crew can have many launches. Its stamp locates the group while the individual launch IDs keep those records distinct.',
		pads: archive,
		sockets: stacks,
		start: [0, 0, 0],
		work: { op: 'read', history: history(20, 10), sequence: ['history'], repeat: 1, gap: 0 },
		targets: [timely(1)],
	},
	{
		id: 'history-store',
		goal: 2,
		cargo: 'order',
		title: 'Ninety flights',
		brief:
			'Crew 1 has 90 daily receipts. Five consoles ask for the newest ten, 30 ms apart. Deliver every stack newest first within 200 ms each.',
		lesson:
			'A group narrows the search. Its order decides whether storage can stop after ten rows or must examine the whole group.',
		pads: archive,
		sockets: stacks,
		start: [1, 0, 0],
		work: { op: 'read', history: history(3, 90), sequence: ['history'], repeat: 5, gap: 30 },
		targets: [timely(5)],
	},
	{
		id: 'history-store',
		goal: 3,
		cargo: 'order',
		title: 'Five days into the month',
		brief:
			'Crew 1 has 365 launches. Only five are in this 30-day month. Keep groups at 30 or fewer and deliver the newest ten receipts to each console in 200 ms.',
		lesson:
			'A monthly partition bounds growth. The first group only fills half the order. Inspect This month and Delivery to see what the second lookup supplied.',
		pads: archive,
		sockets: stacks,
		start: [1, 1, 0],
		work: { op: 'read', history: history(3, 365), sequence: ['history'], repeat: 5, gap: 30 },
		targets: [timely(5), ['size', 'Largest group', 30, true]],
	},
];

const network = pads(['client', 'Designers'], ['app', 'Node.js', 'nodejs'], ['store', 'Blueprints']);
const endpoint = {
	...walk[0],
	title: 'Link index',
	options: ['Scan', 'Endpoint', 'Adjacency'],
	help: 'Scan all pairs, seek the endpoint stamp in an index at each step or open a stored list of neighbors directly. Every link visited still costs work.',
};
const links = [
	endpoint,
	{
		...walk[1],
		help: 'One hop returns direct fits. A second hop ranks other designs by shared neighbors. Each shared neighbor adds one fin.',
	},
	{
		...walk[2],
		help: 'Limit links read at each intermediate design. The order on its shelf matters when you stop early.',
	},
];
const stock = { source: 'A', left: 'B', right: 'C', link: 'R' };
const match: WalkData = { kit: { ...stock, query: 'shared', wanted: ['R'] }, mutual: 2, crowd: 140 };
const graphCards: RecordCard[] = [
	{
		id: 'people',
		goal: 1,
		cargo: 'order',
		title: 'Direct fits',
		brief:
			'Send the two capsule blueprints that connect directly to A within 200 ms. The shelf includes 96 unrelated pairs.',
		lesson:
			'An endpoint index can find B and C without examining unrelated links. An adjacency list can serve the same request.',
		pads: network,
		sockets: links,
		start: [0, 0, 0],
		work: {
			op: 'read',
			graph: { kit: { ...stock, query: 'direct', wanted: ['B', 'C'] }, mutual: 0, crowd: 0 },
			sequence: ['neighbors'],
			repeat: 1,
			gap: 0,
		},
		targets: [timely(1)],
	},
	{
		id: 'people',
		goal: 2,
		cargo: 'order',
		title: 'Two fits in common',
		brief:
			'Find the other capsule with the most direct fits in common with A. Send it once, with one fin per shared neighbor. Five crews ask together. Allow 200 ms each.',
		lesson:
			'B and C both lead to R. Grouping by destination returns one capsule and counting the distinct intermediate stamps gives two fins. Each new lookup adds work.',
		pads: network,
		sockets: links,
		start: [1, 0, 0],
		work: { op: 'read', graph: { ...match, crowd: 0 }, sequence: ['neighbors'], repeat: 5, gap: 0 },
		targets: [timely(5)],
	},
	{
		id: 'people',
		goal: 3,
		cargo: 'order',
		title: 'A crowded connector',
		brief:
			'B has 140 more links after its original fits. Three crews still need the best match for A and both fins within 200 ms each.',
		lesson:
			'Stopping early worked because the shared match came before the new links. Move R deeper into the list and the same search can miss the match.',
		pads: network,
		sockets: links,
		start: [2, 1, 0],
		work: { op: 'read', graph: match, sequence: ['neighbors'], repeat: 3, gap: 0 },
		targets: [timely(3)],
	},
];

const market: RecordCard = {
	id: 'marketplace',
	goal: 1,
	cargo: 'order',
	title: 'The orbital exchange',
	brief:
		'Ship kits, launch histories, shared fits and order receipts every 22 ms. Order 3 is interrupted between writes. Leave no partial order. Deliver 76 of 80 correctly in 200 ms each on $34/hr.',
	lesson:
		'Independent queues can protect one another. A transaction also keeps the original tank when its order fails. Inspect order 3 to see what is left in storage.',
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
			'Write boundary',
			'Write the order, then reserve the tank. A transaction costs 16 ms extra and publishes the pair together.',
			['Two writes', false],
			['Transaction', true],
		),
		socket(
			0,
			'shape',
			'Kit rows',
			'Fixed rows only fit cones and fins. Linked rows and JSONB share PostgreSQL. Documents get their own $12/hr queue.',
			['Fixed', 'fixed'],
			['Linked rows', 'linked'],
			['JSONB', 'nested'],
			['Documents', 'document'],
		),
		socket(
			0,
			'archive',
			'Receipt route',
			'Share PostgreSQL at $12/hr or add an independent $10/hr activity shelf.',
			['Primary', 'shared'],
			['Activity', 'separate'],
		),
		{
			...group,
			pad: 3,
			title: 'Receipt index',
			options: group.options.slice(0, 2),
			parts: group.parts.slice(0, 2),
			help: 'Group launch receipts by this stamp on the selected store. Each group is already ordered newest first.',
		},
		socket(
			0,
			'graph',
			'Link route',
			'Share PostgreSQL or add a $10/hr graph shelf. The reader follows two hops and checks the first eight links per neighbor.',
			['Primary', 'shared'],
			['Graph', 'separate'],
		),
		{ ...endpoint, pad: 4 },
	],
	start: [0, 0, 0, 0, 0, 0],
	work: {
		op: 'read',
		fields: {
			rows: 100,
			fields: [
				['cone', 'fins'],
				['nozzle', 'array'],
				['fins', 'capsule'],
			],
			kit: { shared: 4, tags: [1, 2, 3], parts: { cone: 0, fins: 1, nozzle: 2, array: 5, capsule: 3 } },
		},
		history: history(3, 90),
		graph: match,
		bundle: { order: 5, stock: 4 },
		sequence: ['neighbors', 'item', 'checkout', 'history'],
		interrupt: 3,
		gap: 22,
		repeat: 20,
		documents: 1,
	},
	targets: [timely(76), ['partial', 'Partial orders', 0, true], ['lease', 'Storage', 34, true, '$/hr']],
};

const reordered: RecordCard = {
	...graphCards[2],
	title: 'The missing fin',
	brief: 'B now has only 20 extra links. The shared fit arrives last on its shelf. Send the best match and both fins to three crews within 200 ms each.',
	lesson: 'The first eight links were cheap to visit and missed a shared neighbor. Reading the whole smaller list recovered the second fin before the deadline.',
	start: [2, 1, 1],
	work: { op: 'read', graph: { ...match, crowd: 20, late: true }, sequence: ['neighbors'], repeat: 3, gap: 0 },
};

export const juniorRecords: Line<RecordCard> = {
	extra: new Map([[graphCards[2], reordered]]),
	cards: [...indexCards, ...auctionCards, ...historyCards, ...graphCards, market],
	run: records.run,
};
