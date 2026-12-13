// Dispatch desk (New Grad): what a job queue is, then priority between job classes and ordering within an order.
// Written to the quality bar in docs/game/curriculum.md: story, look around, measure, twist with options, granular steps.
import type { Installation } from './equipment';
import type { GuideContext, GuidedScript, StoryPage } from './guided-scripts';

const backToBoard = 'Back to the board';
const queue = (board: Installation) => board.nodes.find(node => node.tool === 'queue');
const setting = (board: Installation, key: string, fallback: string) => queue(board)?.settings[key] ?? fallback;
const discipline = (board: Installation) => setting(board, 'discipline', 'Arrival order');
const preferred = (board: Installation) => setting(board, 'preferred', 'None');
const ordering = (board: Installation) => setting(board, 'ordering', 'Parallel');
const measured = (metric: string) => (context: GuideContext) => context.metrics[metric] !== undefined;
const urgentTarget = 7, routineTarget = 5, lease = 10;

const opening: StoryPage[] = [
	{
		title: 'Comet Parcel',
		paragraphs: [
			'You just joined Comet Parcel, a delivery depot on the edge of town, as its first backend engineer.',
			'Every parcel that comes through the door gets scanned. Each scan starts a small job: print a routing label, update the tracking page, and tell the loading crew which van it goes on. Each job takes a worker about a second.',
			'Most parcels are routine. Some are urgent: medicine, legal papers, same-day orders. The depot promises urgent parcels are handled within 2 seconds of their scan, and routine parcels within 6.',
		],
		action: 'How does the system work?',
	},
	{
		title: 'Why a queue?',
		paragraphs: [
			'Scanners are fast and bursty. Twenty parcels can be scanned in a few seconds, but each job takes a worker a full second. If a scanner had to wait for its job to finish, the line at the door would grind to a halt.',
			'So the depot puts a job queue in between. A scanner drops its job into the queue and moves on. Workers take jobs out of the queue one at a time, as fast as they can. When every worker is busy, jobs wait safely in line instead of being lost.',
		],
		lists: [
			{
				heading: 'RabbitMQ: the queue',
				items: [
					'A message broker: a server whose whole job is to hold messages, here jobs, until someone takes them',
					'Keeps jobs in a line and hands the next one to whichever worker is free',
					'Holds on to a job until the worker confirms it is done, so a crash does not lose it',
				],
			},
			{
				heading: 'Celery: the workers',
				items: [
					'A Python library for running background jobs. Each Celery worker is a program that connects to RabbitMQ',
					'A worker takes one job, runs the code for it, such as printing the label, then asks for the next',
					'More workers means more jobs at once. The depot runs two, one job each, for $10/hr',
				],
			},
		],
		action: 'Take a look',
	},
];

const rehearsal: StoryPage = {
	title: 'Rehearse the morning rush',
	paragraphs: [
		'Measure replays a recording of a busy morning. The night delivery leaves 8 routine parcels waiting when the depot opens. Then, from the first second, urgent parcels start arriving: two every second, 10 in all.',
		'Watch the RabbitMQ line and both Celery workers while it runs. At least 7 urgent parcels must be handled within 2 seconds, and at least 5 routine parcels within 6.',
	],
	action: 'Run the rehearsal',
};

const stuckInLine: StoryPage[] = [
	{
		title: 'Urgent parcels stuck in line',
		paragraphs: [
			'Every routine parcel was on time, but not a single urgent one.',
			'RabbitMQ hands out jobs in arrival order, first in, first out. The 8 routine jobs from the night delivery were already in line, so each urgent parcel waited behind all of them. Two workers clear two jobs a second, so the routine backlog alone took 4 seconds.',
		],
		action: 'What can I do?',
	},
	{
		title: 'Your options',
		paragraphs: ['Arrival order treats every job the same. The depot needs some jobs to jump the line.'],
		lists: [
			{
				heading: 'Strict priority',
				tone: 'good',
				items: [
					'Mark urgent as the preferred job class. Whenever a worker is free, it takes an urgent job if one is waiting',
					'Urgent parcels no longer wait behind the routine backlog',
					'RabbitMQ supports this with priority queues',
				],
			},
			{
				heading: 'The catch',
				tone: 'bad',
				items: [
					'Routine jobs only run when no urgent job is waiting. If urgent parcels keep coming, routine ones can wait a long time',
				],
			},
			{
				heading: 'Not a fit this time',
				items: [
					'A third Celery worker would clear the line faster, but it costs $5/hr more and the depot’s budget is $10/hr',
					'A separate queue just for urgent parcels works too, but you would have to decide how many workers each queue gets',
				],
			},
		],
		action: 'Try strict priority',
	},
];

const starved: StoryPage[] = [
	{
		title: 'Routine parcels starved',
		paragraphs: [
			'Every urgent parcel was on time now. But only 2 routine parcels made their 6-second promise.',
			'Urgent parcels arrived two a second, exactly as fast as two workers can handle them. With strict priority there was almost always an urgent job waiting, so the routine backlog barely moved. This is called starvation: one class of work never gets a turn.',
		],
		action: 'How do I share?',
	},
	{
		title: 'Share the workers',
		paragraphs: ['Both promises matter, so neither class can take every turn.'],
		lists: [
			{
				heading: 'Weighted 2:1',
				tone: 'good',
				items: [
					'When both kinds of job are waiting, urgent gets two turns, then routine gets one',
					'Urgent still mostly jumps the line, and the routine backlog keeps moving',
					'Weighted, or fair, scheduling is the usual answer when several kinds of work share workers',
				],
			},
			{
				heading: 'The catch',
				tone: 'bad',
				items: [
					'Every third turn goes to a routine job, so a few urgent parcels wait a little longer than with strict priority',
					'The ratio is a business choice. 2:1 fits these promises; other days might need 3:1',
				],
			},
		],
		action: 'Use weighted scheduling',
	},
];

function coachPriority({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const urgent = metrics['Urgent scans within 2 s'] ?? 0, routine = metrics['Routine scans within 6 s'] ?? 0;
	const bill = metrics['Installed lease ($/hr)'] ?? 0;
	if (bill > lease) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'The bill came to $' + bill + '/hr and the depot’s limit is $' + lease + '/hr. More Celery capacity is the expensive way out.',
			'Put the workers back to two at 1× and change how RabbitMQ chooses the next job instead.',
		],
		action: backToBoard,
	}];
	if (discipline(board) === 'Arrival order') return stuckInLine.slice(0, 1).map(page => ({ ...page, title: 'Not quite: ' + page.title.toLowerCase(), action: backToBoard }));
	if (preferred(board) !== 'urgent') return [{
		title: 'Not quite: priority for the wrong parcels',
		paragraphs: [
			'RabbitMQ is using ' + discipline(board) + ', but the preferred job class is ' + preferred(board) + ', so urgent parcels still do not jump the line. Only ' + urgent + ' were on time.',
			'Open RabbitMQ and set Preferred job class to Urgent.',
		],
		action: backToBoard,
	}];
	if (discipline(board) === 'Strict priority' && routine < routineTarget) return starved.slice(0, 1).map(page => ({ ...page, title: 'Not quite: ' + page.title.toLowerCase(), action: backToBoard }));
	if (urgent < urgentTarget || routine < routineTarget) return [{
		title: 'Not quite: ' + urgent + ' urgent and ' + routine + ' routine on time',
		paragraphs: ['The depot needs at least ' + urgentTarget + ' urgent parcels within 2 seconds and ' + routineTarget + ' routine parcels within 6. Check that both Celery workers are connected to RabbitMQ.'],
		action: backToBoard,
	}];
}

const ordersOpening: StoryPage[] = [{
	title: 'Online orders',
	paragraphs: [
		'The depot is busy enough that Comet Parcel now ships orders for a local web shop too.',
		'Each order creates two jobs in RabbitMQ. First, reserve: check the warehouse and set the item aside, which takes about 3 seconds. Then, ship: print the label and hand the box to a van, which takes 1.',
		'Both jobs are stamped with the order’s number, like order-1, so the code that runs them knows which order they are for.',
		'Shipping before the reservation finishes means sending a box for an item that might not be there. The shop wants all three of this morning’s orders shipped by 8 seconds, and none shipped early.',
	],
	action: 'Take a look',
}];

const shippedEarly: StoryPage[] = [
	{
		title: 'Shipped before reserved',
		paragraphs: [
			'All three orders shipped before their stock was reserved.',
			'Both Celery workers take whatever job is next in line. One worker started reserving order 1, and the other took order 1’s ship job right behind it. Shipping takes 1 second and reserving takes 3, so the box left long before the item was set aside.',
			'A queue keeps jobs in line, but once two workers take jobs at the same time, nothing says the first job finishes first.',
		],
		action: 'What can I do?',
	},
	{
		title: 'Your options',
		paragraphs: ['Some jobs must wait for others to finish. The question is which ones.'],
		lists: [
			{
				heading: 'One at a time',
				tone: 'good',
				items: [
					'RabbitMQ hands out the next job only after the previous one finishes',
					'Every job runs in exactly the order it arrived, so a shipment can never pass its reservation',
				],
			},
			{
				heading: 'The catch',
				tone: 'bad',
				items: [
					'Only one worker is ever busy. You pay for two and use one',
					'Orders that have nothing to do with each other still wait in a single line',
				],
			},
		],
		action: 'Try one at a time',
	},
];

const perOrder: StoryPage[] = [
	{
		title: 'Safe, but slow',
		paragraphs: [
			'Nothing shipped early this time. But only 2 of the 3 orders shipped by 8 seconds.',
			'Each order takes 4 seconds, reserve then ship, and with one job at a time the three orders took 12 seconds back to back. The second worker sat idle the whole time.',
			'Order 2 never needed to wait for order 1. Only jobs for the same order have to run in sequence.',
		],
		action: 'Is there a middle ground?',
	},
	{
		title: 'An ordering key',
		paragraphs: [
			'Remember the order number stamped on every job? That is a key: an identifier that says which group a job belongs to. Both of order 1’s jobs carry the key order-1, and no other order uses it, so the key tells the queue exactly which jobs belong together.',
			'With FIFO per key, before RabbitMQ hands a free Celery worker the next job, it checks that job’s key. If another job with the same key is still running, say order-1’s reserve, the ship job waits, and the worker gets the next job with a different key instead, like order-2’s reserve.',
		],
		lists: [
			{
				heading: 'FIFO per key',
				tone: 'good',
				items: [
					'Jobs with the same key run one after another, in the order they arrived. FIFO means first in, first out',
					'Jobs with different keys run at the same time, so both workers stay busy',
					'Many queues support this, often under the name message groups or partition keys',
				],
			},
			{
				heading: 'The catch',
				tone: 'bad',
				items: [
					'You have to choose the right key. Too broad, like one key for every job, and you are back to one at a time',
					'Too narrow, like a different key for every job, and nothing waits at all. The order number is right because it groups exactly the jobs that depend on each other',
				],
			},
		],
		action: 'Order by key',
	},
];

function coachOrders({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const shipped = metrics['Orders shipped by 8 s'] ?? 0, early = metrics['Premature shipments'] ?? 0;
	if (early > 0) return [{
		title: 'Not quite: ' + early + ' shipped before reserved',
		paragraphs: [
			'With Ordering set to ' + ordering(board) + ', a free worker took a ship job while another worker was still reserving the same order.',
			'Open RabbitMQ and keep each order’s jobs in sequence: set Ordering to FIFO per key.',
		],
		action: backToBoard,
	}];
	if (ordering(board) === 'One at a time') return perOrder.slice(0, 1).map(page => ({ ...page, title: 'Not quite: ' + page.title.toLowerCase(), action: backToBoard }));
	if (shipped < 3) return [{
		title: 'Not quite: ' + shipped + ' of 3 orders shipped by 8 s',
		paragraphs: ['Check that both Celery workers are connected to RabbitMQ, so two orders can be reserved at the same time.'],
		action: backToBoard,
	}];
}

export const dispatchScripts: Readonly<Record<string, GuidedScript>> = {
	'priority-fairness': {
		opening,
		lesson: [...opening, rehearsal, ...stuckInLine, ...starved],
		complete: 'Both promises are met. Select Next goal in the result to take on the web shop’s orders.',
		coach: coachPriority,
		debrief: ({ metrics }) => (metrics['Urgent scans within 2 s'] ?? 0) + ' of 10 urgent and ' + (metrics['Routine scans within 6 s'] ?? 0) +
			' of 8 routine parcels were on time. The few late urgent parcels are the price of keeping the routine line moving, a trade the depot chose on purpose.',
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Follow a scan from the Public fiber into RabbitMQ and out to the two Celery workers.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Rehearse the morning rush',
				detail: 'Select Measure to replay the morning against the depot as it is.',
				done: measured('Urgent scans within 2 s'),
				cue: { kind: 'measure' },
				intro: [rehearsal],
			},
			{
				id: 'priority',
				title: 'Turn on priority',
				detail: 'Open RabbitMQ and set Dispatch to Strict priority.',
				done: ({ board }) => discipline(board) !== 'Arrival order',
				cue: { kind: 'inspect', station: queue, point: 'policy:discipline' },
				intro: stuckInLine,
			},
			{
				id: 'prefer-urgent',
				title: 'Prefer urgent parcels',
				detail: 'In RabbitMQ, set Preferred job class to Urgent.',
				done: ({ board }) => preferred(board) === 'urgent',
				cue: { kind: 'inspect', station: queue, point: 'policy:preferred' },
			},
			{
				id: 'strict-run',
				title: 'Rehearse again',
				detail: 'Select Measure. Urgent parcels should no longer wait behind the backlog.',
				done: context => (context.metrics['Urgent scans within 2 s'] ?? 0) >= urgentTarget,
				cue: { kind: 'measure' },
			},
			{
				id: 'weighted',
				title: 'Share the workers',
				detail: 'Open RabbitMQ and set Dispatch to Weighted 2:1. Keep Urgent as the preferred class.',
				done: ({ board }) => discipline(board) === 'Weighted 2:1',
				cue: { kind: 'inspect', station: queue, point: 'policy:discipline' },
				intro: starved,
			},
			{
				id: 'measure',
				title: 'Rehearse the morning',
				detail: 'Select Measure. At least 7 urgent parcels within 2 s, at least 5 routine within 6 s, and at most $10/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'keyed-order': {
		opening: ordersOpening,
		lesson: [...ordersOpening, ...shippedEarly, ...perOrder],
		complete: 'Every order ships on time, after its stock is reserved. Head back to Scenarios for your next job.',
		coach: coachOrders,
		debrief: () => 'Both workers reserved different orders at the same time, and each shipment waited only for its own reservation. Choosing the key, the order number, is the real design decision.',
		objectives: [
			{
				id: 'rehearse',
				title: 'Rehearse the orders',
				detail: 'Select Measure to replay this morning’s three orders with the depot as it is.',
				done: measured('Orders shipped by 8 s'),
				cue: { kind: 'measure' },
			},
			{
				id: 'serial',
				title: 'Keep jobs in sequence',
				detail: 'Open RabbitMQ and set Ordering to One at a time.',
				done: ({ board }) => ordering(board) !== 'Parallel',
				cue: { kind: 'inspect', station: queue, point: 'policy:ordering' },
				intro: shippedEarly,
			},
			{
				id: 'serial-run',
				title: 'Rehearse again',
				detail: 'Select Measure. No box should leave before its item is reserved.',
				done: context => context.metrics['Premature shipments'] === 0,
				cue: { kind: 'measure' },
			},
			{
				id: 'per-key',
				title: 'Order by key',
				detail: 'Open RabbitMQ and set Ordering to FIFO per key. Jobs with the same key, the order number, wait for each other; different orders run side by side.',
				done: ({ board }) => ordering(board) === 'FIFO per key',
				cue: { kind: 'inspect', station: queue, point: 'policy:ordering' },
				intro: perOrder,
			},
			{
				id: 'measure',
				title: 'Rehearse the orders',
				detail: 'Select Measure. All three orders shipped by 8 s, none before its reservation.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
