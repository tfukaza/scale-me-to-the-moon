import { attachment } from './local-bay';
import { aiGoals } from '../../campaign/ai-design';
import type { PlatformLoad } from '../../campaign/platform-design';
import { refundModel } from '../../campaign/run-platform';
import type { Target } from '../../campaign/runtime';
import type { Piece } from '../../game/resources/order';
import { piece } from '../../game/resources/order';
import { deck, fit, socket, wired, type Port } from './fitting';
import { runChecks } from './staff-ai-agents';
import { runOrders } from './staff-ai-requests';
import { accessLayout, type AccessCosts } from './access-layout';
import { modulePins } from './modules';
import { installedLanes } from './service-lanes';
import type { FloorControl, Line, OrderCard } from './types';

type Intake = 'All jobs' | 'Routine' | 'Urgent' | 'Closed';
export interface StationSettings {
	poll: number;
	cpu: number;
	parallel: boolean;
	mode: 'Before handoff' | 'Buffered' | 'Inline';
	local: boolean;
	split: boolean;
	ack: 'commit' | 'handoff';
	attempts: number;
	slots: number;
	spare: number;
	durable: boolean;
	context: boolean;
	access: 'open' | 'member' | 'deny';
	ttl: number;
	invalidate: boolean;
	index: boolean;
	log: boolean;
	resume: boolean;
	a: Intake;
	b: Intake;
	lend: boolean;
}
const defaults: StationSettings = {
	poll: 100,
	cpu: 1,
	parallel: false,
	mode: 'Inline',
	local: false,
	split: false,
	ack: 'handoff',
	attempts: 1,
	slots: 1,
	spare: 0,
	durable: false,
	context: false,
	access: 'open',
	ttl: 2000,
	invalidate: false,
	index: false,
	log: false,
	resume: false,
	a: 'All jobs',
	b: 'Urgent',
	lend: false,
};
export interface Batch {
	linkLoss?: readonly import('../../game/engine/link-loss').LinkLoss[];
	kind: 'platform';
	clients: number;
	orders: { at: number; parts: Piece[]; interrupt?: number }[];
}
export interface Orders {
	kind: 'search' | 'inference';
	localMs?: AccessCosts;
	change?: { at: number; revoked: number; edited: number; lag: number };
	loseSlot: boolean;
	orders: { at: number; stamp: Piece; amount: number }[];
}
interface Card extends OrderCard {
	sockets: readonly Port<StationSettings>[];
	load: Batch | Orders;
	goals: readonly Target[];
}
const pin = socket<StationSettings>();
const platform = deck(
	['client', 'Crews'],
	['app', 'Node.js', 'nodejs'],
	['queue', 'RabbitMQ', 'rabbitmq'],
	['worker', 'Celery', 'celery'],
	['store', 'PostgreSQL', 'postgresql'],
	['cache', 'Redis', 'redis'],
);
const checks = [
	pin(
		0,
		'poll',
		'Check ID',
		'Each observer checks immediately and then waits between replies. GET and POST share the API.',
		['100 ms', 100],
		['250 ms', 250],
		['500 ms', 500],
		['1 s', 1000],
	),
	pin(
		1,
		'cpu',
		'API capacity',
		'Each Node.js level costs $8/hr. Polls, submissions and local fin jobs share this CPU.',
		['1×', 1],
		['2×', 2],
	),
	pin(
		1,
		'parallel',
		'Run checks',
		'A review must collect cone, nozzle and tank stamps before tool use. Each check occupies a slot for 400 ms.',
		['In order', false],
		['Together', true],
	),
	pin(
		1,
		'mode',
		'Issue ID',
		'Choose when a crew can begin polling. A receipt must exist before a GET can find it.',
		['At finish', 'Inline'],
		['First byte', 'Before handoff'],
		['Enqueued', 'Buffered'],
	),
	attachment(pin(
		2,
		'local',
		'Fin requests',
		`Celery uses 600 tokens. Node.js runs ${refundModel.batches} batches of ${refundModel.tokensPerBatch} tokens, ${refundModel.msPerBatch} ms each at 1×. Other requests can run between batches.`,
		['Enqueue', false],
		['Local', true],
	), 1, 'celery', 1, { remote: 3, part: 1, name: 'Fin' }),
	pin(
		2,
		'split',
		'Capsule requests',
		'Send urgent capsules to the main line (diamond) or the upper express line (circle). Each needs a matching Celery slot.',
		['Main', false],
		['Express', true],
	),
	pin(
		2,
		'ack',
		'Confirm job',
		'When may the broker forget a delivery after a worker crash?',
		['At pickup', 'handoff'],
		['After work', 'commit'],
	),
	pin(
		2,
		'attempts',
		'Attempts',
		'A job still held by RabbitMQ can return after 500 ms if attempts remain.',
		['1', 1],
		['3', 3],
	),
	pin(
		3,
		'slots',
		'Main slots',
		'Main slots cost $5/hr each. A white diamond means busy. The provider accepts three calls across both lines. A rejection holds the slot for 150 ms.',
		['1', 1],
		['2', 2],
		['3', 3],
	),
	pin(
		3,
		'spare',
		'Express slots',
		'The round socket turns white while busy. This $5/hr specialist takes only express work. It stays idle if all jobs go to Main.',
		['Off', 0],
		['1', 1],
	),
	pin(
		4,
		'durable',
		'Checkpoints',
		'The job row always holds final status. Choose where to keep individual check stamps before publication.',
		['RAM', false],
		['SQL', true],
	),
	wired(
		3,
		pin(
			5,
			'context',
			'Review context',
			'Connect Redis for $5/hr. Shared context cuts each file check from 400 to 200 tokens in this exercise.',
			['Off', false],
			['Connect', true],
		),
		'source',
	),
];
const retrieval = deck(
	['client', 'Crews'],
	['app', 'Node.js', 'nodejs'],
	['store', 'PostgreSQL', 'postgresql'],
	['cache', 'Redis', 'redis'],
	['queue', 'Kafka', 'kafka'],
	['store', 'Elasticsearch', 'elasticsearch'],
);
function accessBay(left: boolean): Port<StationSettings> {
	const tools = left ? (['clone', 'filter', 'empty'] as const) : (['empty', 'clone', 'filter'] as const);
	const names = { clone: 'Clone', filter: 'Filter', empty: 'Empty' };
	const parts = tools.map((tool) => names[tool]);
	return {
		pad: 1,
		title: left ? 'CPU 1' : 'CPU 2',
		help: 'Filter and Clone each take 20 ms here. A saved hit can skip a later Filter.',
		parts: tools.map(() => ({})),
		options: parts,
		accessTools: tools,
	};
}
const search: Port<StationSettings>[] = [
	{
		accessPolicy: true,
		...pin(
			1,
			'access',
			'Draft access',
			'Policy for a private draft. Deny all also blocks requests for public blueprints.',
			['Open', 'open'],
			['Members', 'member'],
			['Deny all', 'deny'],
		),
	},
	accessBay(true),
	pin(
		3,
		'ttl',
		'Answer lifetime',
		'Four lookups repeat every 3 seconds. Generating an answer costs 400 tokens. Redis returns a saved answer for free.',
		['2 s', 2000],
		['4 s', 4000],
		['8 s', 8000],
	),
	pin(
		3,
		'invalidate',
		'On edit',
		'An edit can remove its saved answer before expiry. It does not update the search index.',
		['Keep', false],
		['Evict', true],
	),
	wired(
		1,
		pin(
			5,
			'index',
			'Search path',
			'A scan takes 900 ms. A $6/hr index takes 320 ms and needs an update stream to stay current.',
			['Scan', false],
			['Index', true],
		),
		'source',
	),
	wired(
		5,
		pin(
			4,
			'log',
			'Edit stream',
			'Retain changes in Kafka for $7/hr. Connect the index to consume them after a disconnect.',
			['Off', false],
			['Connect', true],
		),
		'source',
	),
	pin(
		5,
		'resume',
		'Resume edits',
		'After reconnecting, start at the end or read the changes after the saved position.',
		['End', false],
		['Bookmark', true],
	),
	accessBay(false),
	{
		pad: 1,
		title: 'Application path',
		help: 'Link two processors to run them in order. A saved answer can return immediately at Clone.',
		options: ['Independent', '1 → 2', '2 → 1'],
		parts: [{}, {}, {}],
		accessLink: true,
	},
];
const gpu = deck(
	['client', 'Crews'],
	['app', 'Node.js', 'nodejs'],
	['queue', 'RabbitMQ A', 'rabbitmq'],
	['worker', 'GPU A', 'gpu'],
	['queue', 'RabbitMQ B', 'rabbitmq'],
	['worker', 'GPU B', 'gpu'],
);
const inference = [
	pin(
		2,
		'a',
		'First filter',
		'Queue A takes matching requests first. A cone requests a short chat. A tank requests a long summary.',
		['All', 'All jobs'],
		['Tanks', 'Routine'],
		['Cones', 'Urgent'],
		['Closed', 'Closed'],
	),
	pin(
		4,
		'b',
		'Second filter',
		'Queue B sees only requests skipped by A. Unmatched requests get no output.',
		['Cones', 'Urgent'],
		['Tanks', 'Routine'],
		['All', 'All jobs'],
		['Closed', 'Closed'],
	),
	pin(
		3,
		'slots',
		'GPU A slots',
		'A slot costs $5/hr. One healthy slot decodes at 12 ms/token. Two or more on the same GPU add 100 ms of setup and reduce decode to 7 ms/token.',
		['1', 1],
		['2', 2],
		['3', 3],
		['4', 4],
	),
	pin(
		5,
		'spare',
		'GPU B slots',
		'Each slot costs $5/hr and only serves B. The largest GPU loses one slot during an outage. Ties hit A.',
		['Off', 0],
		['1', 1],
		['2', 2],
	),
	wired(
		3,
		pin(
			4,
			'lend',
			'Second route',
			'Let GPU A take jobs from queue B too. Work already running holds its slot until the whole answer is complete.',
			['Off', false],
			['Connect', true],
		),
	),
];

// A turn advances one fitted switch. The Local seat and fiber keep
// their existing placement gestures. Both routes use the same part rail.
const turn = (label: string, ...settings: string[]): FloorControl => ({
	kind: 'switch', label, settings: settings.length ? settings : undefined,
});
const manual = { kind: 'module' } as const;
const jobControls = [
	turn('Poll'), turn('CPU'), turn('Checks', '1 by 1', 'All'), turn('ID', 'End', 'Start', 'Queue'),
	manual, turn('Capsule', 'Main', 'Fast'), turn('Ack', 'Take', 'Done'), turn('Tries'),
	turn('Main'), turn('Fast'), turn('Stamps'), manual,
];
const gates = (label: string, socket: Port<StationSettings>, key: 'a' | 'b'): FloorControl => ({
	kind: 'filter', label,
	masks: socket.parts.map(part => {
		const lane = part[key];
		return lane === 'All jobs' ? 3 : lane === 'Urgent' ? 1 : lane === 'Routine' ? 2 : 0;
	}),
	keys: [{ bit: 1, name: 'Cones', part: 0 }, { bit: 2, name: 'Tanks', part: 4 }],
});
const inferenceControls = [
	gates('First', inference[0], 'a'), gates('Then', inference[1], 'b'),
	turn('Slots'), turn('Slots'), manual,
];

const briefs = [
	[
		'Each wave brings a three-part review, an urgent capsule dispute and two routine fin jobs. Collect all three checks, use the tool and publish. Keep support under 950 ms and reviews under 1,650 ms.',
		'Parallel checks shorten the critical path but can occupy both slots ahead of a dispute. Routing routine work separately also changes token cost.',
	],
	[
		'Three observers now follow every job. Give each crew a working ID within 155 ms. They must see the saved result within 350 ms using at most 150 status reads.',
		'Issuing an ID, saving progress and clients observing completion are separate events. Frequent polls can delay the next submission.',
	],
	[
		'Two reviews now compete with each urgent capsule. Six observers follow each job. Four model calls at once trigger retries. Keep support under 650 ms and avoid provider retries.',
		'An idle specialist costs money. A shared queue can leave urgent work waiting, and extra workers can exceed the provider quota.',
	],
	[
		'One worker crashes during the tank check. Another fails during tool use. Recover within 950 ms without losing a review or repeating a finished check.',
		'A broker retry brings the job back. Durable check stamps let the next attempt resume without paying again for completed work.',
	],
	[
		'Four blueprint lookups repeat every 3 seconds. Deliver all 12 answers within 600 ms at p95. Each newly generated answer costs 400 tokens. Spend at most 2,800.',
		'A search index makes the first read faster. A saved answer avoids the next generation. Check the source and revision on each reply.',
	],
	[
		'At 2 s the draft becomes private to this crew and the nozzle blueprint changes. The index reader is disconnected until 2.4 s. Refuse the draft and return the new nozzle on the next two rounds.',
		'The access check must cover reused answers. An edit can leave two stale copies, one in Redis and one in the search index. Inspect which one was served.',
	],
	[
		'Each wave starts with a long summary followed by three short chats. Serve all 12. A chat needs its first token within 800 ms at p95, even while other answers are still being generated.',
		'The timer stops when the first token reaches the crew. The GPU keeps its slot until it sends the last token. Extra healthy slots on that GPU trade more setup for faster decoding.',
	],
	[
		'The largest GPU loses a slot. Three 180-token summaries arrive before the first chat. Keep all seven chats responsive and complete all five summaries within the 12 s shift.',
		'Reserving capacity protects first-token latency. A second route can lend spare capacity, but a busy slot never interrupts its current answer.',
	],
];
const starts = [
	[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
	[0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 1],
	[1, 0, 1, 2, 1, 0, 0, 0, 1, 0, 0, 1],
	[1, 1, 1, 2, 1, 1, 0, 0, 1, 1, 0, 1],
	[1, 0, 0, 0, 0, 0, 0, 0, 0],
	[1, 0, 2, 0, 1, 0, 0, 0, 0],
	[0, 0, 0, 0, 0],
	[0, 0, 1, 0, 0],
];

function jobs(load: PlatformLoad): Batch {
	const parts = { review: [0, 2, 4], dispute: [3], refund: [1] };
	return {
		kind: 'platform',
		clients: load.clients,
		orders: load.requests.map(({ start, kind, interrupt }) => ({
			at: start,
			parts: parts[kind].map(p => piece(p, start)),
			interrupt,
		})),
	};
}
function orders(kind: Orders['kind'], stress: boolean): Orders {
	const search = kind === 'search';
	return {
		kind,
		localMs: search ? { filter: 20, clone: 20, forward: 5 } : undefined,
		loseSlot: !search && stress,
		change: search && stress ? { at: 2000, revoked: 1, edited: 2, lag: 400 } : undefined,
		orders: Array.from({ length: 12 }, (_, i) => {
			const key = i % 4,
				at = 100 + Math.floor(i / 4) * 3000 + key * 100;
			const long = stress ? i < 3 || i === 4 || i === 8 : key === 0;
			return {
				at,
				stamp: search ? piece(key, key) : piece(long ? 4 : 0, i + 1),
				amount: search ? 1 : long ? (stress ? 9 : 5) : 1,
			};
		}),
	};
}
const cards: Card[] = aiGoals.map((g, i) => {
	const load = 'load' in g ? jobs(g.load) : orders(g.design.kind, g.stress);
	const [brief, lesson] = briefs[i];
	const [pads, sockets] =
		load.kind === 'platform'
			? [platform, checks]
			: load.kind === 'search'
				? [retrieval, search]
				: [gpu, inference];
	return {
		cargo: 'order',
		id: g.chapter,
		goal: 'stage' in g ? g.stage + 1 : 1 + Number(g.stress),
		title: g.title,
		brief,
		lesson,
		pads,
		sockets,
		controls: load.kind === 'inference' ? inferenceControls : load.kind === 'platform' ? jobControls : undefined,
		aisles: load.kind === 'inference' ? [[0, 1], [2, 4], [3, 5]]
			: load.kind === 'platform' ? [[0, 1], [2, 3], [4, 5]] : undefined,
		start: starts[i],
		goals: g.targets,
		load,
	};
});
export const staffAI: Line<Card> = {
	cards,
	run(card, pins, seed) {
		const mounted = modulePins(card.sockets, pins);
		const settings = fit(defaults, card.sockets, mounted);
		const access = card.load.kind === 'search' ? accessLayout(card.sockets, mounted) : undefined;
		const receipt = card.load.kind === 'platform'
			? runChecks(card.load, settings, card.goals, seed)
			: runOrders(card.load, settings, card.goals, seed, access);
		if (access) receipt.installedPrograms = [installedLanes(receipt, 1, access.roof)];
		return receipt;
	},
};
