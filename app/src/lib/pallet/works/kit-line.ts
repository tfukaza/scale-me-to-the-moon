import { piece } from '../../game/resources/order';
import { withServerPool, dispatch, fulfillment, premiere } from './line-cards';
import { fit, workClass, type Batch, type LineCard } from './line-core';
import { readingList } from './line-feed';
import { line } from './line';
import { kits, names, packFilters } from './packages';
import type { Line } from './types';

function jobs(card: LineCard): Batch {
	if (card.load.mode !== 'jobs') throw Error('Expected a batch of jobs');
	return card.load;
}

/** A job carries the pieces to finish. A slot processes one per second.
 * The broker sorts on the stamp on the first piece, independent of its display name. */
function assemble(card: LineCard, quick: number[], regular: number[], labels: [string, string]): Batch {
	const batch = jobs(card);
	return {
		...batch,
		msPerPiece: 1000,
		priority: String(quick[0]),
		work: batch.work.map((job) => {
			const short = workClass(job) === batch.priority;
			const parts = short ? quick : regular;
			const wanted = parts.map((part) => piece(part, job.key));
			const payload = parts.map((part) => piece(part, job.key));
			return { ...job, kind: labels[short ? 0 : 1], box: { wanted, payload } };
		}),
	};
}

const truck: LineCard = {
	...dispatch,
	cargo: 'order',
	title: 'Shuttle pickup',
	promise: '7 nozzles ≤ 2.1 s each · 5 tanks ≤ 6.1 s each',
	brief:
		'Eight tanks wait. Two urgent nozzles arrive each second from 1 to 5 s. Each Node.js worker finishes one part a second. Get 7 nozzles ready within 2.1 s each and 5 tanks within 6.1 s.',
	lesson:
		'Both workers stay busy either way. Weighted turns share them between deadlines. Always picking urgent nozzles leaves tanks behind.',
	sockets: (['first', 'second', 'third'] as const).map((key, i) => ({
		...fit(
			1,
			key,
			'Turn ' + (i + 1),
			'When both shapes wait, take this one. The three turns repeat. A lone shape always goes next.',
			['Tank', false],
			['Nozzle', true],
		),
		faces: [4, 2],
	})),
	load: assemble(dispatch, [2], [4], ['Nozzle', 'Tank']),
	goals: [
		['priority', 'Nozzles in 2.1 s', 7],
		['other', 'Tanks in 6.1 s', 5],
		['lease', 'Lease', 10, true, '$/hr'],
	],
};

const [reserve, edit, confirm] = fulfillment;
const stock = [piece(0, 'X'), piece(1, 'Y'), piece(4, 'Z')];
const requests = [piece(0, 'X'), piece(1, 'Y'), piece(4, 'Z'), piece(0, 'X')];
const reservations: LineCard = {
	...reserve,
	cargo: 'order',
	title: 'One last cone',
	brief:
		'Orders 1 and 4 both want the only cone. A worker needs 3 s to reserve stock and 1 s to ship. Send three complete boxes by 8.1 s and no empty boxes.',
	lesson:
		'A finished reservation can still report an empty shelf. A chain submits the shipping job only after a successful reservation.',
	load: {
		...jobs(reserve),
		shelf: stock,
		work: jobs(reserve).work.map((job) => ({
			...job,
			unavailable: undefined,
			box: { wanted: [requests[job.key - 1]], payload: [], pick: requests[job.key - 1] },
		})),
	},
	goals: [
		['correct', 'Shipped by 8.1 s', 3],
		['early', 'Empty shipments', 0, true],
	],
};

const revisions: LineCard = {
	...edit,
	cargo: 'order',
	title: 'Revised flight plan',
	brief:
		'Three crews upgrade a capsule to revision 2. Each asks for a clone 250 ms later. An edit takes 3 s, a clone takes 1 s. Send three current capsules by 8.1 s.',
	lesson:
		'A queue hands out jobs in order, yet a clone can finish before an edit. A shared key per order makes related jobs wait and leaves independent orders free to run.',
	load: {
		...jobs(edit),
		saved: [1, 2, 3].map((key) => ({ key, item: piece(3, key) })),
		work: jobs(edit).work.map((job) => ({
			...job,
			kind: job.operation === 'edit' ? 'Edit' : 'Clone',
			box: {
				wanted: [piece(3, job.key, 2)],
				payload: job.operation === 'edit' ? [piece(3, job.key, 2)] : [],
			},
		})),
	},
	goals: [
		['correct', 'Current by 8.1 s', 3],
		['early', 'Old capsules', 0, true],
	],
};

const confirmations = jobs(confirm).signals!;
const clearance: LineCard = {
	...confirm,
	cargo: 'order',
	title: 'The interrupted pair',
	brief:
		'Tank means stock. Solar array means payment. Match both receipts by order. Node.js restarts at 5 s. Ship four pairs by 11 s.',
	lesson:
		'A gate can join receipts by order in either arrival order. Durable storage lets a receipt from before the restart meet its partner afterward.',
	sockets: [
		{
			...fit(
				0,
				'fields',
				'Wait for',
				'Require these receipts for the same order before submitting the shipping job. Without a gate the job leaves immediately.',
				['None', []],
				['Stock', ['stock']],
				['Payment', ['payment']],
				['Both', ['stock', 'payment']],
			),
			toggles: ['Stock', 'Payment'],
		},
		{
			...confirm.sockets[1],
			help: 'Node.js loses its RAM at restart. PostgreSQL keeps each receipt and takes 50 ms per save.',
		},
	],
	start: [3, 0],
	goals: [
		['correct', 'Shipped by 11 s', 4],
		['early', 'Shipped without both slips', 0, true],
	],
	load: {
		...jobs(confirm),
		signals: {
			...confirmations,
			arrivals: confirmations.arrivals.map((signal) => ({
				...signal,
				item: piece(signal.field === 'stock' ? 4 : 5, signal.key),
			})),
		},
		work: jobs(confirm).work.map((job) => ({
			...job,
			box: { wanted: [piece(4, job.key), piece(5, job.key)], payload: [] },
		})),
	},
};

const audience = [16, 16, 16, 16, 16, 16];
const filters = packFilters(audience);
const keys = names.map((name, part) => ({ bit: 1 << part, name, part }));
const masks = filters[0].options.map((_, bits) => bits);
function crews(
	card: LineCard,
	burst: number,
	start: number[],
	title: string,
	brief: string,
	lesson: string,
): LineCard {
	if (card.load.mode !== 'projection') throw Error('Expected a projection');
	return {
		...card,
		title,
		brief,
		lesson,
		start,
		cargo: 'order',
		pads: [{ kind: 'client', name: 'Launch dock' }, ...card.pads.slice(1)],
		sockets: filters,
		controls: [
			{ kind: 'filter', label: 'Pack on write', keys, masks },
			{ kind: 'switch', label: 'Clone box', settings: ['Off', 'On'] },
			{ kind: 'filter', label: 'Add on read', keys, masks },
		],
		load: {
			mode: 'projection',
			orders: true,
			stock: names,
			duration: card.load.duration,
			load: { audiences: audience, writers: [1, 0, 4], burst },
		},
		goals: card.goals.map((goal) => (goal[0] === 'writes' ? ['writes', 'Box updates', goal[2], true] : goal)),
	};
}
const quiet = crews(
	readingList[0],
	1,
	[63, 1, 0],
	'One test flight',
	'Three masters change in turn. Each fits 16 boxes, yet only one crew orders after each edit. Ship 95% of six-part kits current within 200 ms. Spend at most 10 box updates.',
	'Fan-out on read repeats master lookups for each visit. One crew can afford them, while preparing every box spends writes on crews that never visit.',
);
const rush = crews(
	readingList[1],
	8,
	[0, 0, 63],
	'Eight simultaneous flights',
	'Eight crews order together 600 ms after each change. Ship 95% of six-part kits current in 200 ms. The write cap is gone. Each box update must finish within 500 ms.',
	'Fan-out on write prepares a materialized view. Readers can clone it cheaply once updates arrive. Fetching a missing master on read still costs a lookup per crew.',
);

// Same workload, with one fewer batch of writes available. The saved
// designs that differ only in which master they read can now diverge.
const limited: LineCard = {
	...rush,
	title: 'One fewer batch',
	brief:
		'Same eight crews. Fins, nose cones and tanks change in turn. Keep 95% current in 200 ms and every update within 500 ms. You can spend 32 box updates.',
	lesson:
		'One changed master went straight into each delivery. That avoided 16 box updates. A part that never changed would have saved no writes.',
	start: [63, 1, 0],
	goals: [...rush.goals, ['writes', 'Box updates', 32, true]],
};

const filmSlots = [
	fit(
		1,
		'discipline',
		'Next job',
		'A preview carries one part. HD carries four. A busy slot finishes the entire job before picking up another.',
		['FIFO', 'fifo'],
		['Preview first', 'strict'],
	),
	...premiere[0].sockets.slice(1),
];
const films: LineCard[] = premiere.map((card) => ({
	...card,
	cargo: 'order',
	sockets: filmSlots,
	load: assemble(card, [0], [3, 1, 4, 2], ['Preview', 'HD']),
}));
films[0].brief =
	'Eight launch films need a one-part preview by 6 s and a four-part HD package by 40 s. Each FFmpeg slot handles one part per second for $8/hr. Spend at most $24/hr.';
films[1].brief =
	'Films #1 and #3 arrive now. Public fiber fails at 2 s. Film #2 starts uploading at 3 s. Get two four-part HD packages into private S3 by 6 s for $24/hr or less.';

export const kitLine: Line<LineCard> = {
	extra: new Map([[rush, limited]]),
	cards: [...[truck, reservations, revisions, clearance].map(withServerPool), quiet, rush, ...films],
	run(card, pins, seed) {
		return card.load.mode === 'projection' ? kits.run(card, pins, seed) : line.run(card, pins, seed);
	},
};
