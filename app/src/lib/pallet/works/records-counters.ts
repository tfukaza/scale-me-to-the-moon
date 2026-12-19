import { wired } from './fitting';
import { pads, socket, type Goal } from './records-core';
import type { RecordCard } from './records';
import type { Changes } from './records-events';
import type { Access } from './records-access';

const gate = pads(['client', 'Fans'], ['app', 'Node.js', 'nodejs'], ['store', 'MySQL', 'mysql']);
const checkpoint = socket(
	2,
	'commit',
	'Check at',
	'The app sees a snapshot. A commit checks when storage actually decides.',
	['Server read', false],
	['Commit', true],
);
const checks: Goal[] = [
	['errors', 'Wrong receipts', 0, true],
	['wrong', 'Wrong records', 0, true],
];
const log = pads(['client', 'Publisher'], ['queue', 'Kafka', 'kafka'], ['worker', 'Indexer'], ['store', 'Search']);
export const recovery = [
	socket(
		2,
		'resume',
		'On reconnect',
		'The tail skips older messages. A saved offset starts at the next retained message after the last delivery.',
		['Tail', false],
		['Saved offset', true],
	),
	socket(
		1,
		'retention',
		'Retain',
		'The log discards older events. Longer retention uses more storage.',
		['8 s', 8000],
		['20 s', 20000],
	),
	socket(
		3,
		'dedup',
		'Insert rule',
		'Look at the stored version before writing, or apply every event received.',
		['Every event', false],
		['If changed', true],
	),
];
const lots = pads(['client', 'Bidders'], ['app', 'Node.js', 'nodejs'], ['store', 'Bid book'], ['cache', 'Redis', 'redis']);
export const bidding = [
	socket(
		1,
		'lock',
		'Work group',
		'One group processes one bid at a time. A known losing bid can skip a database check.',
		['Request', 'request'],
		['Bidder', 'actor'],
		['All', 'all'],
		['Lot', 'key'],
	),
	socket(
		2,
		'clock',
		'Time limit',
		'Compare with the lot deadline. The winning amount is always checked in storage.',
		['None', false],
		['Before bell', true],
	),
	checkpoint,
	wired(
		3,
		socket(
			1,
			'cache',
			'Price reads',
			'Redis keeps each price for 6 s. A miss reads the bid book and fills the cache.',
			['Direct', false],
			['Via Redis', true],
		),
		'target',
	),
	socket(
		3,
		'invalidate',
		'On price change',
		'Evict the changed key at commit or leave the cached price until expiry.',
		['Keep', false],
		['Evict', true],
	),
];
export const burst: Changes = {
	op: 'guard',
	initial: { owner: 0, value: 60, expires: 5000 },
	lease: 0,
	changes: [
		...Array.from({ length: 19 }, (_, i) => ({
			at: 100,
			actor: 1,
			key: i,
			value: 80,
			action: 'raise' as const,
			expect: 'accepted' as const,
		})),
		...Array.from({ length: 9 }, (_, i) => ({
			at: 110,
			actor: i + 2,
			key: i,
			value: 70,
			action: 'raise' as const,
			expect: 'outbid' as const,
		})),
	],
	final: Array.from({ length: 19 }, (_, key) => ({ key, owner: 1, value: 80 })),
};
const market = pads(['client', 'Visitors'], ['app', 'NGINX', 'nginx'], ['store', 'Listings']);
const edit = socket(
	2,
	'edit',
	'Allow edits',
	'Compare the account on the request with the owner of the record.',
	['Anyone', 'any'],
	['Owner', 'owner'],
	['Nobody', 'deny'],
);
const perimeter = [
	socket(
		1,
		'public',
		'Public routes',
		'Guests may read the catalog. Payouts contain staff information.',
		['All paths', false],
		['Catalog only', true],
	),
	socket(
		2,
		'second',
		'Direct upload',
		'A second public link reaches the application without gateway checks.',
		['Open', true],
		['Closed', false],
	),
	edit,
	checkpoint,
];
const publicRequests: Access = {
	op: 'route',
	routes: [],
	owner: 'Ada',
	reader: 'staff',
	checks: [
		{ at: 0, actor: 'Jo', account: 'guest', action: 'browse', allow: true },
		{ at: 60, actor: 'Jo', account: 'guest', action: 'private', allow: false },
		{ at: 120, actor: 'Jo', account: 'guest', action: 'private', bypass: true, allow: false },
	],
};
const services = pads(['client', 'Visitors'], ['app', 'NGINX', 'nginx'], ['app', 'Feed + sales'], ['app', 'Search']);
const paths = [
	socket(
		1,
		'match',
		'Route by',
		'Send everything to the first backend or match the endpoint to an installed service.',
		['First', false],
		['Path', true],
	),
	socket(
		3,
		'second',
		'Search service',
		'A route for /search also needs an app to process it.',
		['Offline', false],
		['Online', true],
	),
	socket(
		2,
		'allowed',
		'Sales total',
		'Both jobs have the report role. Only job A is assigned this shop.',
		['Any job', 'account'],
		['Assigned job', 'assigned'],
		['Nobody', 'deny'],
	),
	edit,
	socket(
		1,
		'rate',
		'Redirects per s',
		'Reject excess redirects before they reach the shared app. Each request occupies the app for 20 ms.',
		['2', 2],
		['4', 4],
		['6', 6],
		['Unlimited', Infinity],
	),
];
const visitors: Access = {
	op: 'route',
	routes: [0, 1, 0, 1, 0, 1, 0, 1],
	owner: 'Ada',
	reader: 'A',
	checks: [],
};
const audit: Access = {
	...visitors,
	checks: [
		{ at: 260, actor: 'A', account: 'worker', action: 'total', allow: true },
		{ at: 320, actor: 'B', account: 'worker', action: 'total', allow: false },
		{ at: 380, actor: 'A', account: 'worker', action: 'edit', allow: false },
		{ at: 440, actor: 'B', account: 'worker', action: 'edit', allow: false },
		{ at: 500, actor: 'Ada', account: 'merchant', action: 'edit', allow: true },
		{ at: 560, actor: 'Bo', account: 'merchant', action: 'edit', allow: false },
		{ at: 620, actor: 'Ada', account: 'merchant', action: 'total', allow: false },
		{ at: 680, actor: 'Bo', account: 'merchant', action: 'total', allow: false },
		{ at: 740, actor: 'Jo', account: 'guest', action: 'total', allow: false },
		{ at: 800, actor: 'Jo', account: 'guest', action: 'edit', allow: false },
		{ at: 860, actor: 'Jo', account: 'guest', action: 'browse', allow: true },
	],
};
const routes: Goal = ['routed', 'Correct routes', 8];
const permissions: Goal = ['decisions', 'Right permissions', 11];

export const counters: RecordCard[] = [
	{
		id: 'seats',
		goal: 1,
		title: 'Last seat',
		brief:
			'Two fans ask for seat A1 only 10 ms apart. Holds last 100 ms from commit. Fan 2 tries again, then a payment for fan 1’s old hold arrives.',
		lesson:
			'Check availability when the write commits. A seat can change hands, so the payment must match the current unexpired hold.',
		pads: gate,
		sockets: [
			checkpoint,
			socket(
				2,
				'clock',
				'Release hold',
				'A hold may last forever or expire after 100 ms.',
				['Never', false],
				['On expiry', true],
			),
			socket(
				1,
				'token',
				'Payment key',
				'Each reservation gets a new hold number. The seat stays the same.',
				['Seat', false],
				['Seat + hold', true],
			),
		],
		start: [0, 0, 0],
		work: {
			op: 'guard',
			initial: { owner: 0, value: 0, expires: 0 },
			lease: 100,
			changes: [
				{ at: 0, key: 1, actor: 1, value: 1, action: 'hold', expect: 'accepted' },
				{ at: 10, key: 1, actor: 2, value: 2, action: 'hold', expect: 'busy' },
				{ at: 150, key: 1, actor: 2, value: 3, action: 'hold', expect: 'accepted' },
				{ at: 190, key: 1, actor: 1, value: 1, action: 'buy', expect: 'invalid' },
				{ at: 240, key: 1, actor: 2, value: 3, action: 'buy', expect: 'accepted' },
			],
			final: [{ key: 1, owner: 2, value: 3, sold: true }],
		},
		targets: checks,
	},
	{
		id: 'indexes',
		goal: 1,
		title: 'A ride from the station',
		brief: 'Driver 1 moves at 4 s. The map reader is offline from 1 to 8 s. Return the latest position by 12 s.',
		lesson: 'Retaining the move helps only if the reader resumes far enough back to consume it.',
		pads: log,
		sockets: recovery,
		start: [0, 0, 0],
		minimum: 12000,
		work: {
			op: 'replay',
			down: 1000,
			up: 8000,
			events: [
				{ at: 0, id: 1, version: 1 },
				{ at: 4000, id: 1, version: 2 },
			],
		},
		targets: [['version', 'Indexed version', 2]],
	},
	{
		id: 'indexes',
		goal: 2,
		title: 'Two visits to one page',
		brief:
			'Two crawlers send the same page at 2 and 4 s. The reader is offline from 1 to 13 s. Index the page once by 15 s.',
		lesson:
			'An offset cannot recover expired history. Two delivered events can also describe the same page version.',
		pads: log,
		sockets: recovery,
		start: [1, 0, 0],
		minimum: 15000,
		work: {
			op: 'replay',
			down: 1000,
			up: 13000,
			events: [
				{ at: 2000, id: 2, version: 1 },
				{ at: 4000, id: 2, version: 1 },
			],
		},
		targets: [
			['version', 'Indexed version', 1],
			['writes', 'Index writes', 1, true],
		],
	},
	{
		id: 'auction-night',
		goal: 1,
		title: 'Going once',
		brief:
			'One bidder offers 80 on 19 lots. Nine others offer 70 just 10 ms later. Each check takes 36 ms. Keep the correct winners and avoid redundant checks.',
		lesson:
			'Per-lot ordering lets a later bid see the new price. A single line for unrelated lots delays receipts.',
		pads: lots,
		sockets: bidding,
		start: [0, 0, 0, 0, 0],
		work: burst,
		targets: [...checks, ['timely', 'Right by 200 ms', 27], ['checks', 'Storage checks', 23, true]],
	},
	{
		id: 'auction-night',
		goal: 2,
		title: 'Twenty milliseconds left',
		brief:
			'Spectators check three lots 120 times across the rush. Keep prices current. A final bid arrives at 4,980 ms and must commit strictly before 5,000 ms.',
		lesson:
			'Check the bell at commit. Cached prices save database reads, but a winning bid can leave a stale copy behind.',
		pads: lots,
		sockets: bidding,
		start: [3, 0, 0, 0, 0],
		work: {
			...burst,
			reads: [0, 1, 2].flatMap((key) =>
				Array.from({ length: 40 }, (_, i) => ({
					at: 12 * i,
					key,
					expected: i < 12 ? 60 : 80,
				})),
			),
			changes: [...burst.changes, { at: 4980, actor: 2, key: 0, value: 150, action: 'raise', expect: 'closed' }],
		},
		targets: [
			...checks,
			['timely', 'Right by 200 ms', 28],
			['checks', 'Bid checks', 24, true],
			['fresh', 'Current prices', 120],
			['fetches', 'Price reads at DB', 6, true],
		],
	},
	{
		id: 'public-market',
		goal: 1,
		title: 'Before launch',
		brief:
			'Jo can browse listings but must never see staff payouts. Check the gateway and the direct link to the app.',
		lesson: 'Even a strict gateway can protect only requests that pass through it.',
		pads: market,
		sockets: perimeter,
		start: [0, 0, 0, 0],
		work: publicRequests,
		targets: [
			['decisions', 'Correct responses', 3],
			['exposed', 'Leaks', 0, true],
		],
	},
	{
		id: 'public-market',
		goal: 2,
		title: 'The mug changes hands',
		brief:
			'Ada edits a mug at 200 ms. Bo takes ownership at 220 ms. Edits need 40 ms to commit. Keep earlier protections and allow only the current owner to edit.',
		lesson: 'Checking the account at the gateway misses an ownership change while a write is in flight.',
		pads: market,
		sockets: perimeter,
		start: [1, 1, 0, 0],
		work: {
			...publicRequests,
			transfer: { at: 220, owner: 'Bo' },
			checks: [
				...publicRequests.checks,
				{ at: 200, actor: 'Ada', account: 'merchant', action: 'edit', allow: false },
				{ at: 280, actor: 'Bo', account: 'merchant', action: 'edit', allow: true },
				{ at: 340, actor: 'Ada', account: 'merchant', action: 'edit', allow: false },
			],
		},
		targets: [
			['decisions', 'Correct responses', 6],
			['exposed', 'Leaks or bad edits', 0, true],
		],
	},
	{
		id: 'night',
		goal: 1,
		title: 'Midnight at the pier',
		brief:
			'Four people request headlines and four request search. Reach both services without mixing up the replies.',
		lesson: 'An address match needs a live destination. An extra service needs traffic routed to it.',
		pads: services,
		sockets: paths,
		start: [0, 0, 0, 0, 3],
		work: visitors,
		targets: [routes],
	},
	{
		id: 'night',
		goal: 2,
		title: 'The overnight report',
		brief:
			'Job A should read sales totals. Job B has the same role but another shop. Only Ada owns the price record and can edit it.',
		lesson: 'The role names a type of work. The assigned shop determines which specific records a job may read.',
		pads: services,
		sockets: paths,
		start: [1, 1, 0, 0, 3],
		work: audit,
		targets: [routes, permissions],
	},
	{
		id: 'night',
		goal: 3,
		title: 'The morning newsletter',
		brief:
			'Each second 41 redirects arrive just before two article reads. Both need replies within 200 ms. Keep routing and permissions intact.',
		lesson:
			'Rejecting excess redirects protects article readers. Limiting too much leaves too few people with a working link.',
		pads: services,
		sockets: paths,
		start: [1, 1, 1, 1, 3],
		work: { ...audit, burst: { waves: 10, links: 41, articles: 2 } },
		targets: [routes, permissions, ['links', 'Timely redirects', 30], ['articles', 'Timely articles', 18]],
	},
];
