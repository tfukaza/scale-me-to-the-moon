import { piece } from '../../game/resources/order';
import { line } from './line';
import { renderFarm, receipts } from './line-cards';
import { configure, fit, Tape, type LineCard } from './line-core';
import { celebrity, growth, runFeed } from './line-feed';
import { uploads } from './line-upload';
import type { Line } from './types';

const renderSockets = [
	{
		...renderFarm[0].sockets[0],
		help: 'Three slots share both shapes. Split some off for the single cone. A full kit starts with a capsule.',
	},
	...renderFarm[0].sockets.slice(1),
];
const render: LineCard[] = renderFarm.map((card) => {
	if (card.load.mode !== 'jobs') throw Error('Expected production jobs');
	const batch = card.load;
	const final = [3, 0, 1, 4, 2, 5, 3, 0, 1, 4, 2, 5];
	return {
		...card,
		cargo: 'order',
		sockets: renderSockets,
		brief: 'Blender renders a cone preview or a 12-part final at 500 ms per part. ' + card.brief,
		load: {
			...batch,
			msPerPiece: 500,
			priority: '0',
			work: batch.work.map((job) => {
				const parts = job.kind === batch.priority ? [0] : final;
				const pack = () => parts.map((part) => piece(part, job.key));
				return { ...job, box: { wanted: pack(), payload: pack() } };
			}),
		},
	};
});

const uploadSockets = [
	uploads[0].sockets[0],
	{
		...uploads[0].sockets[1],
		help: 'Write Running (tank) and Done (capsule) to the job receipt. Without this cable readers still see Queued (cone).',
	},
	...uploads[0].sockets.slice(2),
];
const intake: LineCard[] = uploads.map((card) => {
	if (card.load.mode !== 'ingest') throw Error('Expected uploads');
	return {
		...card,
		cargo: 'order',
		sockets: uploadSockets,
		brief: 'Each part uploads 2 MiB. Poll the job receipt by ID. ' + card.brief,
		load: {
			...card.load,
			boxes: card.load.files.map(({ size }, i) => {
				const pack = () => Array.from({ length: size / 2 }, (_, j) => piece(j % 6, i + 1));
				return { wanted: pack(), payload: pack() };
			}),
		},
	};
});

const [ack, unique, , tries, delay] = receipts[0].sockets;
const creditSockets = [
	ack,
	unique,
	fit(
		2,
		'receiptPart',
		'Stamp filter',
		'Both workers accept the selected shape with a matching order stamp. A rejected pallet still consumes an attempt.',
		['Any cargo', undefined],
		['Solar array', 5],
		['Fuel tank', 4],
	),
	tries,
	delay,
];
const incidents = [
	'Orders 1 and 2 share a buyer. A worker crashes before saving order 1. Order 2 loses its ACK.',
	'Order 1 crashes before its save. Order 2 loses its ACK. Order 3’s shard is down until 6 s.',
];
const ledger: LineCard[] = receipts.map((card, i) => {
	if (card.load.mode !== 'jobs') throw Error('Expected credit jobs');
	return {
		...card,
		cargo: 'order',
		sockets: creditSockets,
		brief:
			incidents[i] + ' Award ten points once per solar array. Settle all six and quarantine the tank by 12 s.',
		load: {
			...card.load,
			work: card.load.work.map((job) => ({
				...job,
				box: {
					wanted: job.credit!.valid ? [piece(5, job.key)] : [],
					payload: [piece(job.credit!.valid ? 5 : 4, job.key)],
				},
			})),
		},
	};
});

const [send, include, fetch, cache] = celebrity[0].sockets;
const launchSockets = [
	{
		...send,
		title: 'Copy on launch',
		help: 'At or below this audience size, send a receipt to every crew box. Each insert takes 10 ms plus 10 ms for a crew index.',
	},
	{
		...include,
		title: 'Saved stack',
		options: ['Skip', 'Clone'],
		help: 'Clone saved receipts for this crew. Merge with any direct reads by launch number, newest first.',
	},
	{
		...fetch,
		title: 'Read workshops',
		options: ['All', '> 8', '> 16', '> 32', 'None'],
		help: 'Pull receipts directly from workshops above this audience size. Each lookup takes 10 ms.',
	},
	{
		...cache,
		pad: 5,
		title: 'Redis copy',
		help: 'Share a workshop’s launch receipts for 8 s. Purge drops its copy whenever it launches.',
	},
	fit(
		4,
		'identity',
		'Row key',
		'Keep one current receipt per workshop or a separate row per launch in each stack.',
		['Workshop', 'slot'],
		['Launch ID', 'revision'],
	),
	fit(
		4,
		'boxIndex',
		'Box index',
		'A scan checks every crew’s rows at 10 ms per ten. Indexing by crew and newest launch limits the read to ten rows but adds 10 ms per copy.',
		['Scan', 'scan'],
		['Crew + newest', 'owner'],
	),
];
function launches(card: LineCard, title: string, brief: string, lesson: string, start: number[]): LineCard {
	if (card.load.mode !== 'projection') throw Error('Expected subscribed crews');
	return {
		...card,
		title,
		lesson,
		start,
		brief: brief + ' Return the newest ten launch receipts, or all if fewer. Serve 95% in 200 ms.',
		cargo: 'order',
		pads: [
			{ kind: 'client', name: 'Crews' },
			...card.pads.slice(1, 4),
			{ kind: 'store', name: 'PostgreSQL' },
			{ kind: 'cache', name: 'Redis' },
		],
		sockets: launchSockets,
		goals: card.goals.map((goal) => (goal[0] === 'writes' ? ['writes', 'Box updates', goal[2], true] : goal)),
		load: { ...card.load, orders: true, load: { ...card.load.load, order: 'revision' } },
	};
}
const quiet = launches(
	celebrity[0],
	'The first launch log',
	'One crew checks after each launch. Two workshops reach 16 and 256 crews. Allow ten box updates.',
	'One crew can read both workshops directly. A workshop key replaces its earlier receipts whenever that workshop launches again.',
	[4, 1, 4, 0, 0, 0],
);
const landing = launches(
	celebrity[1],
	'Landing day',
	'Eight crews return twice per wave. Eight workshops reach 16 crews each. One reaches 256. Allow 40 box updates, each within 500 ms.',
	'Fan-out on write helps small workshops. Pulling the giant on read avoids 256 inserts. The crew index saves a scan on every visit and costs one extra step on each copy.',
	[0, 0, 0, 0, 1, 0],
);
const surge = launches(
	growth,
	'A workshop doubles',
	'One small workshop grows to 32 crews. Seven crews return twice per wave. Keep the same 40 updates and 500 ms limit.',
	'The read path now has two workshops to fetch. Redis helps on return visits if each new launch retires the old copy.',
	[2, 1, 2, 0, 1, 1],
);

export const juniorLine: Line<LineCard> = {
	cards: [...render, ...intake, ...ledger, quiet, landing],
	extra: new Map([[landing, surge]]),
	run(card, pins, seed) {
		if (card.load.mode !== 'projection') return line.run(card, pins, seed);
		const plan = configure(card, pins);
		const batch = card.load;
		const tape = new Tape(batch.duration);
		tape.fitted = card.pads.map((p) => ({ offline: p.kind === 'cache' && plan.cache === 'none' }));
		const select = (matches: (n: number) => boolean) =>
			batch.load.audiences.flatMap((size, i) => (matches(size) ? [i] : []));
		const program = {
			key: plan.identity,
			index: plan.boxIndex,
			distribute: select((n) => n <= plan.expandThrough),
			fetch: select((n) => n > plan.readAbove),
		};
		runFeed({ ...batch, load: { ...batch.load, program } }, plan, seed, tape);
		return tape.receipt(card.goals);
	},
};
