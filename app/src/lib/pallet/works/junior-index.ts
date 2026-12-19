import { deck, socket, wired } from './fitting';
import { runIndexed, type Blueprint, type IndexPlan, type IndexedCard } from './indexed-orders';
import type { Line } from './types';

const pin = socket<IndexPlan>();
const sockets = [
	pin(
		2,
		'index',
		'Index stamp',
		'The tray shows blueprint ID / cone. ID always identifies one blueprint. File a second copy of its ID by a stamp, newest date first. Each save then needs a second write.',
		['ID only', 'none'],
		['Maker + date', 'maker'],
		['Cone + date', 'cone'],
	),
	pin(
		2,
		'buckets',
		'Index buckets',
		'Split each stamped list by ID hash. A single list stays on one shard. Finding the latest ten across several lists reads and merges every bucket.',
		['1 bucket', 1],
		['4 buckets', 4],
	),
	pin(
		2,
		'unit',
		'Disk speed',
		'Four shards cost 48 credits. Double every disk’s speed for 8 more.',
		['Standard', 2],
		['Expanded', 1],
	),
	wired(
		1,
		pin(
			3,
			'shelf',
			'ID shelf',
			'Spend 5 credits for 32 copies, kept for 8 s. The shelf only serves individual ID lookups.',
			['Bypass', false],
			['Connect', true],
		),
		'source',
	),
	pin(
		3,
		'purge',
		'On edit',
		'Leave copies until expiry or send a removal signal on commit.',
		['Keep', false],
		['Evict', true],
	),
];
const pads = deck(['client', 'Crews'], ['app', 'Node.js', 'nodejs'], ['store', 'PostgreSQL', 'postgresql'], ['cache', 'Redis', 'redis']);
const initial: Blueprint[] = Array.from({ length: 800 }, (_, id) => ({
	id,
	maker: id % 10,
	cone: id % 6,
	date: id,
	revision: 1,
}));
const batch = Array.from({ length: 24 }, (_, n) => {
	const id = initial.length + n;
	const row = { id, maker: 7, cone: n % 6, date: id, revision: 1 };
	return { at: n * 10, operation: 'Create' as const, row, expected: { ...row } };
});
const master = initial[61];
const update = { ...master, cone: 5, revision: 2 };
function page(by: 'maker' | 'cone', value: number) {
	// The dock owns the packing list. The query only sends a stamp and a count.
	const expected = [...initial, ...batch.map((o) => o.expected)]
		.filter((r) => r[by] === value)
		.reverse()
		.slice(0, 10);
	return { at: 650, by, value, take: 10, expected };
}
const first: IndexedCard = {
	id: 'viral-link',
	goal: 1,
	cargo: 'order',
	title: 'One busy maker',
	brief:
		'Maker 7 submits 24 new blueprints. Crews ask for eight different IDs and the maker’s newest ten in order. Give every receipt and read 200 ms. Storage budget 56 credits.',
	lesson:
		'ID lookups already reach one shard. A second index spends a write on each new row. Splitting the maker list spreads those writes, then Node.js must combine the results.',
	pads,
	sockets,
	start: [0, 0, 0, 0, 0],
	initial,
	limit: 200,
	orders: [
		...batch,
		...initial.slice(0, 8).map((expected, i) => ({ at: 10 + i * 25, id: expected.id, expected })),
		page('maker', 7),
	],
	goals: [
		['saved', 'Saves in 200 ms', 24],
		['clones', 'ID reads in 200 ms', 8],
		['pages', 'Correct pages in 200 ms', 1],
		['lease', 'Storage credits', 56, true],
	],
};
const reads = (at: number, expected: Blueprint) =>
	[at, ...Array.from({ length: 80 }, (_, i) => at + 50 + i)].map((time) => ({
		at: time,
		id: expected.id,
		expected,
	}));
const second: IndexedCard = {
	...first,
	goal: 2,
	title: 'One busy blueprint',
	brief:
		'Keep the 24 saves and Maker 7’s newest ten. Now two crowds want ID 61. The second needs the new cone after an edit. Return the page, all 162 copies and 25 saves in 200 ms each. Budget 53 credits.',
	lesson:
		'Buckets spread different IDs. Every clone of 61 still asks the same owner. An ID shelf can reuse a copy until the cone changes.',
	start: [1, 1, 0, 0, 0],
	orders: [
		...batch,
		page('maker', 7),
		...reads(800, master),
		{ at: 1400, operation: 'Update', row: update, expected: { ...update } },
		...reads(1800, update),
	],
	goals: [
		['saved', 'Saves in 200 ms', 25],
		['clones', 'Current in 200 ms', 162],
		...first.goals.slice(2, 3),
		['lease', 'Storage credits', 53, true],
	],
};
const byPart: IndexedCard = {
	...first,
	title: 'Same stock, different stamp',
	brief:
		'Same saves, same budget. The inspectors now want the newest ten blueprints with cone 3, across all makers. Every save and read still has 200 ms.',
	start: [1, 1, 0, 0, 0],
	orders: [...first.orders.slice(0, -1), page('cone', 3)],
	lesson:
		'A matching stamp turned a scan into a short ordered read. Cone changes more often than maker in this batch, so one bucket per cone can share the work across disks.',
};
export const juniorIndex: Line<IndexedCard> = {
	cards: [first, second],
	extra: new Map([[first, byPart]]),
	run: runIndexed,
};
