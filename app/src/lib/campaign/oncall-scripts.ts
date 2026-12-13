// On call (Junior): diagnose a slow PostgreSQL before fixing it. Too many connections or too little capacity?
// Goal 1 teaches the readings and the halving test; goal 2 has both problems at once with light guidance.
// Written to the quality bar in docs/game/curriculum.md.
import { coresPerLevel, efficientConnectionsPerLevel } from '../factory/connection-pool';
import type { Installation, Installed, Tool } from './equipment';
import type { GuideContext, GuidedScript, StoryPage } from './guided-scripts';

const backToBoard = 'Back to the board';
const alertBudget = 50;
const saleBudget = 70;
const tools = (board: Installation, tool: Tool) => board.nodes.filter(node => node.tool === tool);
const pgbouncer = (board: Installation): Installed | undefined => tools(board, 'pool')[0];
const database = (board: Installation): Installed | undefined => tools(board, 'db')[0];
/** PgBouncer's server connections, the most that can be busy at PostgreSQL at once. */
const serverConnections = (board: Installation) => Number(pgbouncer(board)?.settings.connections ?? '20');
const level = (board: Installation) => database(board)?.level ?? 1;
const cores = (board: Installation) => coresPerLevel * level(board);
const efficient = (board: Installation) => efficientConnectionsPerLevel * level(board);
const tooMany = (board: Installation) => serverConnections(board) > efficient(board);
const tooFew = (board: Installation) => serverConnections(board) < cores(board);
const opened = (board: Installation) => (context: GuideContext) => {
	const db = database(board);
	return !!db && !!context.inspected?.includes(db.id);
};
const metric = (context: GuideContext, name: string) => context.metrics[name] ?? 0;
const readings = (context: GuideContext) => ({
	speed: metric(context, 'Database query speed at peak (%)'),
	coresBusy: metric(context, 'Database cores busy at peak (%)'),
	asked: metric(context, 'Database asked at peak (/s)'),
	answered: metric(context, 'Database answered at peak (/s)'),
	lease: metric(context, 'Installed lease ($/hr)'),
});

const opening: StoryPage[] = [
	{
		title: 'Paged at 7:02',
		paragraphs: [
			'You are on call this week at Pulse Fitness, a gym chain whose members book classes in its app. Being on call means that when something breaks, the alert wakes you up and fixing it is your job.',
			'Class booking opens at 7 a.m., and members open the schedule all at once. This morning the alert says schedule pages are timing out. Requests go through NGINX to Node.js, which reads classes from PostgreSQL through PgBouncer.',
			'Nothing is down, but everything waits on PostgreSQL. Before you change anything, you need to know why it is slow.',
		],
		action: 'Why might it be slow?',
	},
	{
		title: 'Two suspects',
		paragraphs: [
			'A database that falls behind under load usually has one of two problems. They look the same from outside, slow pages, but they need opposite fixes.',
		],
		lists: [
			{
				heading: 'Too many connections',
				items: [
					'Every busy connection is a PostgreSQL process competing for the same CPU. Past a few per core, they get in each other’s way and every query slows down',
					'Fix: fewer connections at once, for example a smaller PgBouncer pool. Usually free',
				],
			},
			{
				heading: 'Too little capacity',
				items: [
					'Every core is busy running queries at full speed, and there is still more work than it can do',
					'Fix: more capacity, like a bigger database, a cache or cheaper queries. Usually costs money',
				],
			},
			{
				heading: 'Why guessing is expensive',
				tone: 'bad',
				items: [
					'A bigger database can hide a connection problem for a while, at a price',
					'Fewer connections can never fix a database that is out of capacity',
				],
			},
		],
		action: 'Take a look',
	},
];

const rehearsal: StoryPage = {
	title: 'Reproduce the alert',
	paragraphs: [
		'Measure replays this morning: a quiet night, then booking opens at 7 a.m. and members pile in during the first second.',
		'Afterwards, PostgreSQL keeps its readings from the busiest second, so you can inspect them.',
	],
	action: 'Run the rehearsal',
};

const evidence: StoryPage[] = [
	{
		title: 'Reading the evidence',
		paragraphs: ['PostgreSQL’s inspector now shows Database work. Four numbers tell the two suspects apart.'],
		lists: [
			{
				heading: 'What each reading means',
				items: [
					'Busy connections, and how many PostgreSQL runs at full speed: about two per core',
					'Query speed: how fast queries ran compared with a quiet database',
					'Cores busy: how much of the CPU was working',
					'Queries: how many it answered per second, against how many were asked',
				],
			},
			{
				heading: 'Too many connections looks like',
				items: ['Busy connections well past the full-speed mark', 'Query speed well below 100%', 'Cores busy, but doing slow work'],
			},
			{
				heading: 'Too little capacity looks like',
				items: ['Busy connections within the mark', 'Query speed near 100%', 'Every core busy, and still fewer answered than asked'],
			},
		],
		action: 'Open PostgreSQL',
	},
];

const experiment: StoryPage[] = [
	{
		title: 'Run the experiment',
		paragraphs: [
			'The readings point one way, but engineers like to confirm before they commit. There is a quick test that works on almost any database.',
			'Halve the number of connections that can be busy at once, and run the same load again. If query speed goes up and the database answers at least as many queries, it had too many connections. If it answers fewer, it was already using everything it had, and needs more capacity.',
		],
		action: 'Halve the pool',
	},
];

const confirmed: StoryPage[] = [
	{
		title: 'Too many connections',
		paragraphs: [
			'With half the connections, query speed went up and PostgreSQL answered just as many queries. Cutting connections did not cost any throughput, so connections were the problem, not capacity.',
			'PgBouncer had been allowing 40 busy connections. Someone probably raised it to stop timeouts, and made them worse: the extra connections only queued up inside PostgreSQL, where they slow everyone down.',
		],
		action: 'How many is right?',
	},
	{
		title: 'Size the pool',
		paragraphs: ['PostgreSQL at 2× has 4 cores and runs about 10 busy connections at full speed.'],
		lists: [
			{
				heading: 'Between 4 and 10',
				tone: 'good',
				items: [
					'Every core has work, and the connections do not get in each other’s way',
					'Extra queries wait a moment in PgBouncer’s line, which clears quickly because every query runs at full speed',
				],
			},
			{
				heading: 'Too few',
				tone: 'bad',
				items: ['Below 4, some cores sit idle while queries wait. Smaller is not always safer'],
			},
		],
		action: 'Size the pool',
	},
];

function coachAlert(context: GuideContext): StoryPage[] | undefined {
	const { board } = context;
	const r = readings(context);
	if (r.lease > alertBudget) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'The bill came to $' + r.lease + '/hr against a $' + alertBudget + '/hr limit.',
			level(board) > 2
				? 'A bigger PostgreSQL has more cores and a higher full-speed mark, so it hides the problem, but it costs $12/hr a step. The problem here was connections, and fixing that is free. Set PostgreSQL back to 2× and size PgBouncer instead.'
				: 'Remove anything this fix does not need.',
		],
		action: backToBoard,
	}];
	if (tooMany(board)) return [{
		title: 'Not quite: still too many connections',
		paragraphs: [
			'PgBouncer still allows ' + serverConnections(board) + ' busy connections, and PostgreSQL at ' + level(board) + '× runs about ' + efficient(board) + ' at full speed. At the busiest second query speed fell to ' + r.speed + '%.',
			'Lower Server connections on PgBouncer to between ' + cores(board) + ' and ' + efficient(board) + '.',
		],
		action: backToBoard,
	}];
	if (tooFew(board)) return [{
		title: 'Not quite: idle cores',
		paragraphs: [
			'PgBouncer only allows ' + serverConnections(board) + ' busy connections, and PostgreSQL has ' + cores(board) + ' cores. Queries ran at full speed, but only ' + r.coresBusy + '% of the CPU was working while members waited.',
			'Raise Server connections to at least ' + cores(board) + ' so every core has a query to run.',
		],
		action: backToBoard,
	}];
}

const saleOpening: StoryPage[] = [
	{
		title: 'Saturday sale',
		paragraphs: [
			'Two weeks later, Pulse Fitness runs a half-price Saturday sale. A teammate set up a third Node.js for the crowd, using an older config file.',
			'At 7 a.m. the same alert fires: schedule pages are timing out.',
			'This time it is up to you. Reproduce it, read PostgreSQL’s evidence, decide what is wrong and fix it. Finance allows $' + saleBudget + '/hr for the whole installation.',
		],
		action: 'Take a look',
	},
];

const saleRehearsal: StoryPage = {
	title: 'Reproduce the alert',
	paragraphs: ['Measure replays the sale morning, with about 160 page views per second and a rush when booking opens.'],
	action: 'Run the rehearsal',
};

function coachSale(context: GuideContext): StoryPage[] | undefined {
	const { board } = context;
	const r = readings(context);
	if (tooMany(board)) return [{
		title: 'Not quite: connections are in each other’s way',
		paragraphs: [
			'Query speed fell to ' + r.speed + '% at the busiest second. PgBouncer allows ' + serverConnections(board) + ' busy connections, and PostgreSQL at ' + level(board) + '× runs about ' + efficient(board) + ' at full speed.',
			level(board) > 2
				? 'A bigger database raised that mark, but not enough to make up for the extra connections. Size PgBouncer for the database you have.'
				: 'That is the first problem. Fix it, then look at the readings again.',
		],
		action: backToBoard,
	}];
	if (tooFew(board)) return [{
		title: 'Not quite: idle cores',
		paragraphs: [
			'Queries ran at full speed, but PgBouncer allows ' + serverConnections(board) + ' busy connections for ' + cores(board) + ' cores, so only ' + r.coresBusy + '% of the CPU worked.',
			'Raise Server connections to between ' + cores(board) + ' and ' + efficient(board) + '.',
		],
		action: backToBoard,
	}];
	if (r.lease > saleBudget) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'The bill came to $' + r.lease + '/hr against a $' + saleBudget + '/hr limit.',
			'Find the smallest PostgreSQL that keeps up once connections are sized right. Every capacity step costs $12/hr.',
		],
		action: backToBoard,
	}];
	if (r.speed >= 95 && r.answered < r.asked) return [{
		title: 'Not quite: every core is busy at full speed',
		paragraphs: [
			'The connection fix worked: query speed stayed near 100%. But every core was busy, and PostgreSQL answered ' + r.answered + ' queries a second when ' + r.asked + ' were asked. Fewer connections cannot fix that.',
			'This is the second problem: too little capacity. Members spread across 3,000 classes, so a cache would rarely have the page. Scale PostgreSQL up, then check that PgBouncer still suits its new size.',
		],
		action: backToBoard,
	}];
}

export const onCallScripts: Readonly<Record<string, GuidedScript>> = {
	'oncall-alert': {
		opening,
		lesson: [...opening, rehearsal, ...evidence, ...experiment, ...confirmed],
		complete: 'Booking opens smoothly again, for free. Select Next goal in the result: the Saturday sale is coming.',
		coach: coachAlert,
		debrief: ({ board }) => 'PgBouncer now allows ' + serverConnections(board) + ' busy connections, within what PostgreSQL runs at full speed. The fix cost nothing, because the database never lacked capacity, only room to work. A bigger database would also have passed, for $12/hr more.',
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Follow a schedule request from the Public fiber through NGINX, Node.js and PgBouncer to PostgreSQL.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Reproduce the alert',
				detail: 'Select Measure to replay this morning’s 7 a.m. rush.',
				done: context => context.metrics['Database query speed at peak (%)'] !== undefined,
				cue: { kind: 'measure' },
				intro: [rehearsal],
			},
			{
				id: 'read',
				title: 'Read the evidence',
				detail: 'Open PostgreSQL and look at Database work: busy connections, query speed, cores busy and queries answered.',
				done: context => opened(context.board)(context),
				cue: { kind: 'inspect', station: database, point: 'readings' },
				intro: evidence,
			},
			{
				id: 'halve',
				title: 'Halve the connections',
				detail: 'Open PgBouncer and set Server connections to 20, half of what it allows now.',
				done: ({ board }) => serverConnections(board) <= 20,
				cue: { kind: 'inspect', station: pgbouncer, point: 'policy:connections' },
				intro: experiment,
			},
			{
				id: 'halve-run',
				title: 'Run the experiment',
				detail: 'Select Measure, then compare PostgreSQL’s query speed and queries answered with the first run.',
				done: ({ measured }) => !!measured && serverConnections(measured) <= 20,
				cue: { kind: 'measure' },
			},
			{
				id: 'size',
				title: 'Size the pool',
				detail: 'Open PgBouncer and set Server connections to between 4 and 10 for PostgreSQL at 2×.',
				done: ({ board }) => !tooMany(board) && !tooFew(board),
				cue: { kind: 'inspect', station: pgbouncer, point: 'policy:connections' },
				intro: confirmed,
			},
			{
				id: 'measure',
				title: 'Rehearse 7 a.m.',
				detail: 'Select Measure. 95% of members need their page within 200 ms, for at most $' + alertBudget + '/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'oncall-sale': {
		opening: saleOpening,
		lesson: [...saleOpening, saleRehearsal, ...evidence],
		complete: 'You found two problems hiding behind one alert and fixed both. Head back to Scenarios for your next job.',
		coach: coachSale,
		debrief: ({ board }) => 'Two problems hid behind one alert: PgBouncer let too many connections through, and PostgreSQL at 2× could not keep up with the sale anyway. Fixing the free one first showed the real size of the other. PostgreSQL at ' + level(board) + '× with ' + serverConnections(board) + ' server connections now handles the crowd. On real systems this is the usual order: rule out connections, then check whether the database is still saturated.',
		objectives: [
			{
				id: 'rehearse',
				title: 'Reproduce the alert',
				detail: 'Select Measure to replay the sale morning.',
				done: context => context.metrics['Database query speed at peak (%)'] !== undefined,
				cue: { kind: 'measure' },
				intro: [saleRehearsal],
			},
			{
				id: 'read',
				title: 'Read the evidence',
				detail: 'Open PostgreSQL and read Database work. Which suspect does it point to?',
				done: context => opened(context.board)(context),
				cue: { kind: 'inspect', station: database, point: 'readings' },
			},
			{
				id: 'measure',
				title: 'Fix it and rehearse',
				detail: 'Change what the evidence points to, then Measure. Read the evidence again after each run. Stay within $' + saleBudget + '/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
