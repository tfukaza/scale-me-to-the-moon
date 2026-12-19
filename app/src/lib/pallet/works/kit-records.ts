import type { Line } from './types';
import { records, type RecordCard } from './records';
import { pads, socket, type Goal, type Port } from './records-core';
import type { FieldData } from './records-queries';

const depot = pads(['client', 'Crews'], ['app', 'Node.js', 'nodejs'], ['store', 'PostgreSQL', 'postgresql']);
const tickets = pads(['client', 'Printer'], ['app', 'Node.js', 'nodejs'], ['store', 'Code store']);
const shared = 4;
const tankTags = [1, 2, 3] as const;
const cone = 0;
const capsule = 3;
const tanks = socket(
	2,
	'index',
	'Tank index',
	'An ordered list by tank ID adds a write on import. It can stop after five matches on a read.',
	['Scan', false],
	['Index', true],
);
const tank = socket(
	2,
	'copy',
	'Tank slot',
	'A tag links to the master. Embedding a cloned tank fills the slot at save time.',
	['Tag', false],
	['Embed', true],
);
const pickup = socket(
	1,
	'pickup',
	'Tank pickup',
	'Fetch the matching tank from its master for 24 ms per order. If the row already holds a tank, keep the newer revision.',
	['Skip', false],
	['Join master', true],
);
const replace: Port = {
	...tank,
	help: 'A tag needs a master pickup. Embedded copies can update before confirmation or one at a time afterward.',
	options: ['Tag', 'Embed · wait', 'Embed · later'],
	parts: [{ copy: false }, { copy: true, secondary: 'together' }, { copy: true, secondary: 'later' }],
};
const archive = [tanks, tank, pickup];
const columns = [
	{ name: 'Cone', part: cone },
	{ name: 'Fins', part: 1 },
	{ name: 'Nozzle', part: 2 },
	{ name: 'Capsule', part: capsule },
	{ name: 'Array', part: 5 },
];
const layouts = Array.from({ length: 1 << columns.length }, (_, bits) =>
	columns.filter((_, i) => bits & (1 << i)).map((c) => c.part),
);
const blueprint: Port = {
	pad: 2,
	title: 'Blueprint slots',
	help: 'Fit a fixed well for each part to keep. Each well costs 4 ms even empty. Or use a linked row (+24 ms) or JSONB (4 ms per occupied well). The tank has its own slot.',
	symbols: columns,
	options: [...layouts.map((c) => c.length + ' fixed'), 'Linked row', 'JSONB'],
	parts: [
		...layouts.map((columns) => ({ shape: 'fixed' as const, columns })),
		{ shape: 'linked' },
		{ shape: 'nested' },
	],
};
const products = [blueprint, replace, pickup];
const ticketTools = [
	socket(
		2,
		'index',
		'Family index',
		'File a second copy of each code under its family. A missing list never catches up.',
		['Key only', false],
		['Add list', true],
	),
	socket(
		1,
		'secondary',
		'Receipt gate',
		'Compare two designs. PostgreSQL updates a regular index with its row. A DynamoDB global secondary index catches up separately.',
		['After both', 'together'],
		['After key', 'later'],
	),
];
const searchTools = [
	{
		...socket(
			1,
			'probe',
			'Stamp reader',
			'Load the IDs for these stamps before fetching models. Remove both to scan all rows. A paired index needs both stamps.',
			['Scan', 'none'],
			['Cone', 'first'],
			['Nozzle', 'second'],
			['Both', 'both'],
		),
		symbols: [
			{ name: 'Cone', part: 0, reach: 100 },
			{ name: 'Nozzle', part: 2, reach: 100 },
		],
	},
	socket(
		2,
		'joined',
		'Index shelves',
		'Keep the cone and nozzle indexes. A third shelf files each model under both stamps together.',
		['Two singles', false],
		['Add pair', true],
	),
];
const archiveData: FieldData = {
	rows: 73,
	fields: [[]],
	kit: { shared, base: cone, parts: {} },
};
const pairs: FieldData = {
	rows: 150,
	fields: [
		['cone', 'fins'],
		['nozzle', 'capsule'],
		['capsule', 'array'],
	],
	kit: { shared, tags: [1, 2, 1], parts: { cone, fins: 1, nozzle: 2, capsule, array: 5 } },
};
const code = { op: 'insert', existing: 800, total: 3, gap: 120, unit: 5 } as const;
const stamps = { width: 10, total: 1000, kit: { keys: [3, 7] as const, model: capsule } };
const timely = (target: number): Goal => ['timely', 'Complete in 200 ms', target];
const recall = (target: number): Goal[] => [
	['ack', 'Tank saved', 200, true, 'ms'],
	['stale', 'Old tanks', 0, true],
	timely(target),
];
const cards: RecordCard[] = [
	{
		id: 'blog-data',
		goal: 1,
		cargo: 'order',
		title: 'The depot opens',
		promise: 'Save 20 cones by 200 ms',
		brief:
			'Save 20 cones in 200 ms. Each blueprint takes 7 ms. Embedding a tank adds 3 ms. Filing it in the tank index adds 9 ms.',
		lesson: 'A second index costs a write per model. Watch what happens when crews start searching by tank.',
		pads: depot,
		sockets: archive,
		start: [1, 0, 1],
		work: {
			op: 'insert',
			existing: 0,
			total: 20,
			gap: 0,
			unit: 1,
			kit: { part: cone, deadline: 200, tank: { part: shared, tags: tankTags } },
		},
		targets: [
			['direct', 'Cones saved', 20],
			['ack', 'Last save', 200, true, 'ms'],
		],
	},
	{
		id: 'blog-data',
		goal: 2,
		cargo: 'order',
		title: 'Rush at the depot',
		brief:
			'73 models now use three tanks. Every 16 ms, crews alternate ordering a kit and listing the five newest cones for its tank. Serve 31 of 32 in 200 ms each.',
		lesson:
			'The index skips a scan of 73 blueprints. An embedded tank saves one join per order. What if the tank changes?',
		pads: depot,
		sockets: archive,
		start: [0, 0, 1],
		work: {
			op: 'read',
			fields: { ...archiveData, kit: { shared, base: cone, parts: {}, tags: tankTags } },
			repeat: 16,
			gap: 16,
			sequence: ['item', 'owner'],
		},
		targets: [timely(31)],
	},
	{
		id: 'product-catalog',
		goal: 1,
		cargo: 'order',
		title: 'New parts',
		brief:
			'Three crews order cone + fins, nozzle + capsule, and capsule + array. Each also needs a tank. Fit the wells to deliver all three kits in 200 ms each.',
		lesson:
			'A fixed pair loses unfamiliar parts. A linked row, a wide row and a flexible record all preserve them at different costs.',
		pads: depot,
		sockets: products,
		start: [3, 1, 0],
		work: { op: 'read', fields: pairs, repeat: 3, gap: 100, sequence: ['item'] },
		targets: [timely(3)],
	},
	{
		id: 'product-catalog',
		goal: 2,
		cargo: 'order',
		title: 'Twenty orders',
		brief:
			'Twenty crews arrive 34 ms apart for the same three kinds of kit. Deliver 19 complete orders within 200 ms each.',
		lesson:
			'Fetching extra rows or sending unused slots can fill the same storage lane. Compact records save work on this rush.',
		pads: depot,
		sockets: products,
		start: [32, 1, 0],
		work: { op: 'read', fields: pairs, repeat: 20, gap: 34, sequence: ['item'] },
		targets: [timely(19)],
	},
	{
		id: 'product-catalog',
		goal: 3,
		cargo: 'order',
		title: 'One tank, 100 kits',
		brief:
			'Replace tank 1 in 200 ms. It fits 100 of 150 kits. Each write takes 3 ms. Deliver six correct kits in 200 ms each. Tank 2 stays unchanged.',
		lesson:
			'Only tank 1 changed. A master lookup can rescue a stale copy, but every embedded copy of tank 1 still needs a write. Compare Stored row and Delivery.',
		pads: depot,
		sockets: products,
		start: [33, 1, 0],
		work: { op: 'read', fields: { ...pairs, rename: true }, repeat: 6, gap: 90, sequence: ['item'] },
		targets: recall(6),
	},
	{
		id: 'short-links',
		goal: 1,
		cargo: 'order',
		title: 'Launch tickets',
		promise: '3 codes in 60 ms · List by closing',
		brief:
			'Issue three codes. Each must open a capsule within 60 ms. Its fins mark a family listing due by closing. Compare the receipt and the next box.',
		lesson:
			'A primary key can work while the secondary index is still behind. Compare the receipt with the later listing.',
		pads: tickets,
		sockets: ticketTools,
		start: [1, 0],
		work: { ...code, kit: { part: capsule, group: 1, deadline: 60 } },
		targets: [
			['direct', 'Working codes', 3],
			['indexed', 'Listed by end', 3],
			['ack', 'Last save', 60, true, 'ms'],
		],
	},
	{
		id: 'short-links',
		goal: 2,
		cargo: 'order',
		title: 'Check before printing',
		promise: '3 codes · List at receipt · 100 ms each',
		brief:
			'The printer now checks the capsule and family list together at confirmation. Return both pieces within 100 ms per code.',
		lesson:
			'Waiting for the second write protects the family lookup at confirmation. Direct access alone cannot prove the list is ready.',
		pads: tickets,
		sockets: ticketTools,
		start: [1, 1],
		work: { ...code, kit: { part: capsule, group: 1, atSave: true, deadline: 100 } },
		targets: [
			['direct', 'Working codes', 3],
			['listed', 'Listed at save', 3],
			['ack', 'Last save', 100, true, 'ms'],
		],
	},
	{
		id: 'unexpected-query',
		goal: 1,
		cargo: 'order',
		title: 'Two stamps',
		brief: 'Find ten capsules with cone 3 and nozzle 7 among 1,000 models in 200 ms. Only two index shelves fit.',
		lesson:
			'An intersection finds the IDs on both lists. You still scan the two lists but load only the matching models.',
		pads: depot,
		sockets: searchTools,
		start: [1, 0],
		work: { op: 'read', search: stamps, sequence: ['match'], repeat: 1, gap: 0 },
		targets: [timely(1), ['indexes', 'Index shelves', 2, true]],
	},
	{
		id: 'unexpected-query',
		goal: 2,
		cargo: 'order',
		title: 'The repeated order',
		brief:
			'Eight crews order the same cone 3 and nozzle 7 matches, just 24 ms apart. A third index shelf is available. Serve each in 200 ms.',
		lesson: 'A combined key skips irrelevant IDs on both lists. It costs another index to maintain.',
		pads: depot,
		sockets: searchTools,
		start: [3, 0],
		work: { op: 'read', search: stamps, sequence: ['match'], repeat: 8, gap: 24 },
		targets: [timely(8), ['indexes', 'Index shelves', 3, true]],
	},
	{
		id: 'byline',
		goal: 1,
		cargo: 'order',
		title: 'The recall',
		brief:
			'Moonrise must replace a tank used by 73 models. Allow 200 ms to save and 200 ms per order. Check the latest tank and the five newest cones.',
		lesson:
			'A smaller crowd can afford a live lookup. A fast list still needs its own index. The first tank after confirmation tests freshness.',
		pads: depot,
		sockets: [tanks, replace, pickup],
		start: [0, 1, 0],
		work: {
			op: 'read',
			fields: { ...archiveData, rename: true },
			sequence: ['item', 'owner'],
			gap: 40,
			repeat: 5,
		},
		targets: recall(10),
	},
];
export const kitRecords: Line<RecordCard> = { cards, run: records.run };
