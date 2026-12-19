import { installedLanes, lookupRoof } from './service-lanes';
import { piece } from '../../game/resources/order';
import { line } from './line';
import { renderFarm, receipts, withServerPool } from './line-cards';
import { configure, fit, Tape, workClass, type Feed, type LineCard, type ReadTool, type StationPlan } from './line-core';
import type { Port } from './fitting';
import { celebrity, growth, runFeed } from './line-feed';
import { uploads } from './line-upload';
import { workerLabs } from './local-labs';
import { modulePins } from './modules';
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
				const parts = workClass(job) === batch.priority ? [0] : final;
				const pack = () => parts.map((part) => piece(part, job.key));
				return { ...job, box: { wanted: pack(), payload: pack() } };
			}),
		},
	};
});

const intake: LineCard[] = uploads.map((card) => {
	if (card.load.mode !== 'ingest') throw Error('Expected uploads');
	return {
		...card,
		cargo: 'order',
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
			incidents[i] +
			' Award ten points once per solar array. Settle all six and quarantine the tank by 12 s.',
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

const [send, , fetch, cache] = celebrity[0].sockets;
// The same installed switches survive changes of workload. Existing pins
// remain valid, even when a cutoff has no matching workshops this shift.
const sizes = [
	...new Set(
		[...celebrity, growth].flatMap((card) =>
			card.load.mode === 'projection' ? card.load.load.audiences : [],
		),
	),
].sort((a, b) => a - b);
function reachFilter(port: Port<StationPlan>, field: 'copySizes' | 'readSizes') {
	const masks = port.parts.map((choice) =>
		sizes.reduce((bits, size, i) => {
			const enabled = field === 'copySizes' ? size <= choice.expandThrough! : size > choice.readAbove!;
			return enabled ? bits | (1 << i) : bits;
		}, 0),
	);
	const parts = [...port.parts];
	const options = [...port.options];
	for (let bits = 0; bits < 1 << sizes.length; bits++) {
		if (masks.includes(bits)) continue;
		const selected = sizes.filter((_, i) => bits & (1 << i));
		masks.push(bits);
		options.push(selected.join(' + ') + ' crews');
		parts.push({ [field]: selected });
	}
	return { masks, socket: { ...port, parts, options, dial: false } };
}
const pack = reachFilter(send, 'copySizes');
const pull = reachFilter({ ...fetch, options: ['All', '> 8', '> 16', '> 32', 'None'] }, 'readSizes');
const left = 1,
	right = 6;
function reader(side: 'leftReader' | 'rightReader'): Port<StationPlan> {
	// Preserve the old Clone switch. The formerly fixed direct reader sits
	// in the other bay and defaults to Filter, even on a restored build.
	const tools: ReadTool[] =
		side === 'leftReader' ? ['empty', 'clone', 'filter'] : ['filter', 'empty', 'clone'];
	const names = { empty: 'Empty', filter: 'Filter', clone: 'Clone' };
	const socket = fit(
		1,
		side,
		side === 'leftReader' ? 'CPU 1' : 'CPU 2',
		'Filter reads workshops. Clone reads the crew box. Each CPU takes 0.5 ms to start and 0.5 ms to pack. It can start another order while storage works.',
		...tools.map((tool): [string, ReadTool] => [names[tool], tool]),
	);
	return {
		...socket,
		legacyPin: side === 'rightReader' ? 0 : undefined,
	};
}
function outlet(from: number): Port<StationPlan> {
	return {
		...fit(
			1,
			from === left ? 'leftReply' : 'rightReply',
			from === left ? 'CPU 1 out' : 'CPU 2 out',
			'With two Reply paths both readers work in parallel. Route to the next CPU to fill only the space left in the tray.',
			['Reply', 'reply'],
			['Disconnected', 'open'],
			[from === left ? 'CPU 2' : 'CPU 1', 'peer'],
		),
		legacyPin: 0,
	};
}

function connectedReaders(plan: StationPlan, roof: ReturnType<typeof lookupRoof>) {
	const readers: NonNullable<Feed['readers']> = {};
	const a = { output: left, tool: plan.leftReader, lead: plan.leftReply };
	const b = { output: right, tool: plan.rightReader, lead: plan.rightReply };
	const head =
		a.lead === 'peer' && a.tool !== 'empty' ? a : b.lead === 'peer' && b.tool !== 'empty' ? b : undefined;
	const tail = head === a ? b : a;
	let chainFault: Feed['chainFault'];
	let firstReader: Feed['firstReader'];
	if (head && head.tool && head.tool !== 'empty') {
		if (!tail.tool || tail.tool === 'empty')
			chainFault = { output: head.output, reason: 'Chain ends at an empty bay' };
		else if (tail.lead === 'peer') chainFault = { output: tail.output, reason: 'Loop · no Reply' };
		else if (tail.lead !== 'reply')
			chainFault = { output: tail.output, reason: 'Chain · Reply disconnected' };
		else if (tail.tool !== head.tool) firstReader = roof.chain;
	}
	for (const [lane, { tool, output }] of [a, b].entries()) {
		if (!tool || tool === 'empty' || readers[tool]?.connected) continue;
		// Two identical sources collapse into the one that returns the result.
		readers[tool] = {
			output,
			connected: !chainFault && roof.connected[lane],
		};
	}
	return { readers, firstReader, chainFault };
}

const launchSockets = [
	{
		...pack.socket,
		title: 'Copy on launch',
		help: 'Pick workshop sizes. At launch, send a receipt to every crew box in that workshop. Each insert takes 10 ms plus 10 ms for a crew index.',
	},
	reader('leftReader'),
	{
		...pull.socket,
		readSelection: true,
		title: 'Read workshops',
		help: 'Pick workshop sizes. At pickup, read those workshops directly. Each workshop costs one 10 ms lookup.',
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
	reader('rightReader'),
	outlet(left),
	outlet(right),
];
function launches(card: LineCard, title: string, brief: string, lesson: string, start: number[]): LineCard {
	if (card.load.mode !== 'projection') throw Error('Expected subscribed crews');
	const audiences = card.load.load.audiences;
	const keys = sizes.flatMap((size, i) => {
		const count = audiences.filter((n) => n === size).length;
		return count
			? [
					{
						bit: 1 << i,
						name: count + (count === 1 ? ' workshop' : ' workshops') + ' × ' + size + ' crews',
						size,
						count,
					},
				]
			: [];
	});
	return {
		...card,
		title,
		lesson,
		start: [...start, 0, 0, 0],
		brief: brief + ' Return the newest ten launch receipts, or all if fewer. Serve 95% in 200 ms.',
		cargo: 'order',
		pads: [
			{ kind: 'client', name: 'Crews' },
			...card.pads.slice(1, 4),
			{ kind: 'store', name: 'PostgreSQL', equipment: 'postgresql' as const },
			{ kind: 'cache', name: 'Redis', equipment: 'redis' as const },
		],
		sockets: launchSockets,
		controls: [
			{ kind: 'filter', label: 'Pack on write', keys, masks: pack.masks },
			{ kind: 'switch', label: '1' },
			{ kind: 'filter', label: 'Add on read', keys, masks: pull.masks },
			{ kind: 'switch', label: 'Cache' },
			{ kind: 'switch', label: 'Key' },
			{ kind: 'switch', label: 'Index', settings: ['Scan', 'Crew ↓'] },
			{ kind: 'switch', label: '2' },
			{ kind: 'switch', label: '1 out' },
			{ kind: 'switch', label: '2 out' },
		],
		goals: card.goals.map((goal) => (goal[0] === 'writes' ? ['writes', 'Box updates', goal[2], true] : goal)),
		load: {
			...card.load,
			orders: true,
			load: { ...card.load.load, order: 'revision', readerCost: { prep: 0.5, pack: 0.5 } },
		},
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
	cards: [...render, ...intake, ...ledger.map(withServerPool), quiet, landing],
	extra: new Map([
		[landing, surge],
		...workerLabs(render, 'blender'),
		...workerLabs(intake, 'celery'),
	]),
	run(card, pins, seed) {
		if (card.load.mode !== 'projection') return line.run(card, pins, seed);
		const plan = configure(card, modulePins(card.sockets, pins));
		const roof = lookupRoof([
			{ tool: plan.leftReader ?? 'empty', output: plan.leftReply ?? 'reply' },
			{ tool: plan.rightReader ?? 'empty', output: plan.rightReply ?? 'reply' },
		], 'storage');
		const wiring = connectedReaders(plan, roof);
		const { readers } = wiring;
		plan.list = !!readers.clone?.connected;
		const batch = card.load;
		const tape = new Tape(batch.duration);
		tape.fitted = card.pads.map((p) => ({ offline: p.kind === 'cache' && plan.cache === 'none' }));
		const select = (matches: (n: number) => boolean) =>
			batch.load.audiences.flatMap((size, i) => (matches(size) ? [i] : []));
		const program = {
			key: plan.identity,
			index: plan.boxIndex,
			distribute: select((n) => plan.copySizes?.includes(n) ?? n <= plan.expandThrough),
			fetch: readers.filter?.connected
				? select((n) => plan.readSizes?.includes(n) ?? n > plan.readAbove)
				: [],
		};
		runFeed({ ...batch, ...wiring, load: { ...batch.load, program } }, plan, seed, tape);
		const receipt = tape.receipt(card.goals);
		receipt.reader = readers.filter?.connected ? 'ready' : readers.filter ? 'unwired' : 'missing';
		receipt.installedPrograms = [installedLanes(receipt, 1, roof)];
		// Stop once per launch and once per returned page, never per fan-out copy.
		receipt.stops = receipt.marks.flatMap((m, i) =>
			m.slip || m.handoff || (m.op === 'write' && m.stage === 'Ledger' && m.request?.operation === 'Create')
				? [i]
				: [],
		);
		return receipt;
	},
};
