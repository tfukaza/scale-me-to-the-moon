// Dispatch desk (New Grad): what a job queue is, then priority between job classes.
// Written to the quality bar in docs/game/curriculum.md: story, look around, measure, twist with options, granular steps.
import type { Installation } from './equipment';
import type { GuideContext, GuidedScript, StoryPage } from './guided-scripts';

const backToBoard = 'Back to the board';
const queue = (board: Installation) => board.nodes.find(node => node.tool === 'queue');
const setting = (board: Installation, key: string, fallback: string) => queue(board)?.settings[key] ?? fallback;
const discipline = (board: Installation) => setting(board, 'discipline', 'Arrival order');
const preferred = (board: Installation) => setting(board, 'preferred', 'None');

const measured = (metric: string) => (context: GuideContext) => context.metrics[metric] !== undefined;
const urgentTarget = 7, routineTarget = 5, lease = 10;

const opening: StoryPage[] = [
	{
		title: 'The morning truck',
		paragraphs: [
			'You’re a backend engineer at Comet Parcel, a delivery service. Each morning the depot loads an express truck first and a truck for routine deliveries later.',
			'At the counter, a clerk scans each parcel. Before it can leave, the depot needs to print its label and update its tracking record.',
		],
		action: 'Next',
	},
	{
		title: 'An urgent delivery',
		paragraphs: [
			'Today the night shift has left eight routine parcels on the counter. Just as the clerk finishes scanning them, the express parcels arrive. One holds Lina’s replacement passport.',
			'If labels come out in scan order, the express team might have to wait for all eight routine labels. How can the depot keep both trucks moving?',
		],
		action: 'Next',
	},
	{
		title: 'Can the clerk keep scanning?',
		paragraphs: [
			'Why are eight labels still waiting if the clerk has finished scanning? Scanning and printing are separate steps. The scanner could wait for each label to print. The clerk would know the job was done, but everyone in line would wait too.',
			'Instead, the depot sends a short message with the parcel number and the work to do. Once the message is accepted, the clerk can scan the next parcel. Lina’s label might still be waiting.',
		],
		action: 'Next',
	},
	{
		title: 'Where does the work wait?',
		paragraphs: [
			'Printing the label and updating tracking make up one [[task]], or job. A [[task queue]] holds messages describing jobs until someone can take them.',
			'[[RabbitMQ]] is the depot’s [[message broker]]. It accepts those messages, keeps them in the queue and delivers them to programs that do the work.',
		],
		action: 'Next',
	},
	{
		title: 'Who prints the label?',
		paragraphs: [
			'A [[worker]] is a program that runs jobs in the background. The depot runs two workers using [[Celery]], a Python tool for running tasks. Each worker connects to RabbitMQ and handles one parcel per second here.',
			'The depot’s Node.js app is the [[producer]]. It sends RabbitMQ a message in the format Celery expects. The board starts where these messages arrive over Public fiber.',
		],
		action: 'Follow Lina’s scan',
	},
	{
		title: 'How does the depot recognize an urgent parcel?',
		paragraphs: ['The clerk scans the shipping service on the parcel. Node.js includes that service in the job message so the depot can tell the two groups apart.'],
		code: {
			caption: 'Example message · simplified',
			text: 'task: prepare_parcel\nparcel_id: 42\nclass: urgent',
			takeaway: 'The [[job class]] tells the depot which group parcel 42 belongs to. The depot still needs a rule for choosing which group goes next.',
		},
		action: 'Next',
	},
	{
		title: 'One scan, one worker',
		about: {
			title: 'Could the depot use Redis?',
			paragraphs: [
				'Yes. Celery can also use [[Redis]] as its broker for short task messages. Both the app and the workers would connect to Redis instead. The depot already runs RabbitMQ, so you only need to decide how to share the workers.',
			],
		},
		diagram: {
			description: 'A job enters RabbitMQ over Public fiber. It waits while both Celery workers are busy. RabbitMQ delivers the job to just one available worker, either A or B.',
			platforms: [
				{ x: 0, y: 192, width: 128, height: 128 },
				{ x: 176, y: 128, width: 128, height: 128 },
				{ x: 352, y: 0, width: 128, height: 320 },
			],
			nodes: [
				{ id: 'in', tool: 'fiber', label: 'Public fiber', x: 64, y: 256 },
				{ id: 'queue', tool: 'queue', label: 'RabbitMQ', x: 240, y: 192 },
				{ id: 'a', tool: 'worker', label: 'Celery A', x: 416, y: 64 },
				{ id: 'b', tool: 'worker', label: 'Celery B', x: 416, y: 256 },
			],
			routes: [
				{ label: 'Both busy', path: ['in', 'queue'] },
				{ label: 'A free', path: ['queue', 'a'] },
				{ label: 'B free', path: ['queue', 'b'] },
			],
		},
		paragraphs: [
			'Try freeing either worker. Lina’s job waits in RabbitMQ until it’s her turn. Just one worker takes it. The other can print a different label.',
		],
		action: 'Next',
	},
	{
		title: 'Whose turn is it?',
		paragraphs: ['The depot starts with [[first in, first out]] (FIFO). The oldest waiting job goes next. That’s easy to explain to customers when every parcel has the same deadline.'],
		example: {
			headers: ['Time', 'Two workers', 'Waiting'],
			rows: [
				['0 s', 'Start parcels 1 and 2', '6 routine'],
				['1 s', 'Start parcels 3 and 4', '4 routine and 2 urgent'],
			],
			decision: 'Lina’s passport is one of the first two urgent parcels. How long before a worker can start her label?',
		},
		action: 'Next',
	},
	{
		title: 'Two delivery promises',
		paragraphs: [
			'The depot measures time from each scan until the label and tracking record are ready. Finish at least [[7 of 10 urgent]] jobs within 2 seconds each.',
			'Finish at least [[5 of 8 routine]] jobs within 6 seconds each. The two workers already cost the full $10/hr budget.',
		],
		action: 'Take a look',
	},
];

const rehearsal: StoryPage = {
	title: 'Measure the morning rush',
	paragraphs: [
		'Eight routine jobs arrive at opening. Starting at 1 second, two urgent jobs arrive every second for five seconds.',
		'Watch the waiting count at [[RabbitMQ]]. When both workers are busy, which parcels miss their truck under FIFO?',
	],
	action: backToBoard,
};

const stuckInLine: StoryPage[] = [
	{
		title: 'Urgent parcels stuck in line',
		paragraphs: [
			'With two workers, the eight routine jobs take four seconds. Lina’s scan arrives at 1 second and her deadline is at 3 seconds. Neither worker can even start her label by then.',
			'The queue lets the clerk keep scanning, but it can’t print labels any faster. A third worker would cost another $5/hr.',
		],
		action: 'Next',
	},
	{
		title: 'Who gets the next free worker?',
		paragraphs: [
			'The depot’s [[scheduling policy]] decides which waiting job goes next. You’ll edit the depot’s rules on the RabbitMQ panel. These are application choices, not built-in RabbitMQ settings.',
			'[[Strict priority]] always picks the preferred group first. [[Weighted 2:1]] gives that group two turns, then the other group one, while both have jobs waiting.',
		],
		action: 'Next',
	},
	{
		title: 'Give the first truck a chance',
		paragraphs: [
			'With [[None]] selected, neither group gets special treatment. Preferring [[Routine]] would keep the night shift’s head start. Preferring [[Urgent]] lets Lina jump ahead of waiting parcels.',
			'Try Strict priority with Urgent first. The workers finish their current jobs before switching. How many routine parcels still make the second truck?',
		],
		action: 'Try strict priority',
	},
];

const starved: StoryPage[] = [
	{
		title: 'The second truck is short',
		paragraphs: [
			'Two urgent jobs arrive every second. That’s enough to keep both workers busy. With strict urgent priority, only the first two routine parcels meet their deadline.',
			'This rush ends. If it continued forever, routine jobs could wait forever too. That risk is called [[starvation]].',
		],
		action: 'Next',
	},
	{
		title: 'Save a turn for routine parcels',
		paragraphs: [
			'Try [[Weighted 2:1]]. While both groups are waiting, the next three jobs are urgent, urgent, routine. If only one group has work, it gets every turn.',
			'Some urgent parcels will wait longer. Check whether the depot can afford that delay and still fill both trucks.',
		],
		action: 'Share the workers',
	},
];

function coachPriority({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const urgent = metrics['Urgent scans within 2 s'] ?? 0, routine = metrics['Routine scans within 6 s'] ?? 0;
	const bill = metrics['Installed lease ($/hr)'] ?? 0;
	if (bill > lease) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'The bill came to $' + bill + '/hr and the depot’s limit is $' + lease + '/hr. More Celery capacity is the expensive way out.',
			'Put the workers back to two at 1× and change how the scheduler chooses the next job instead.',
		],
		action: backToBoard,
	}];
	if (discipline(board) === 'Arrival order') return stuckInLine.slice(0, 1).map(page => ({ ...page, title: 'Not quite: ' + page.title.toLowerCase(), action: backToBoard }));
	if (preferred(board) !== 'urgent') return [{
		title: 'Not quite: priority for the wrong parcels',
		paragraphs: [
			'The depot is using ' + discipline(board) + ', but the preferred job class is ' + preferred(board) + ', so urgent parcels still do not jump the line. Only ' + urgent + ' were on time.',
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

export const dispatchScripts: Readonly<Record<string, GuidedScript>> = {
	'priority-fairness': {
		guideInspector: true,
		opening,
		lesson: [...opening, rehearsal, ...stuckInLine, ...starved],
		complete: 'Both promises are met. Return to Scenarios for Order fulfillment.',
		coach: coachPriority,
		debrief: ({ metrics }) => (metrics['Urgent scans within 2 s'] ?? 0) + ' of 10 urgent and ' + (metrics['Routine scans within 6 s'] ?? 0) +
			' of 8 routine parcels were on time. The few late urgent parcels are the price of keeping the routine line moving, a trade the depot chose on purpose.',
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Find [[RabbitMQ]], where jobs wait, and the two [[Celery]] workers that print labels.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Measure the morning rush',
				detail: 'Select Measure to replay the morning against the depot as it is.',
				done: measured('Urgent scans within 2 s'),
				cue: { kind: 'measure' },
				intro: [rehearsal],
			},
			{
				id: 'priority',
				title: 'Turn on priority',
				detail: 'Open [[RabbitMQ]] and set [[Scheduling policy]] to [[Strict priority]] so one group can go first.',
				done: ({ board }) => discipline(board) !== 'Arrival order',
				cue: { kind: 'inspect', station: queue, point: 'policy:discipline' },
				intro: stuckInLine,
			},
			{
				id: 'prefer-urgent',
				title: 'Prefer urgent parcels',
				detail: 'Set [[Preferred job class]] to [[Urgent]] for the first truck.',
				done: ({ board }) => preferred(board) === 'urgent',
				cue: { kind: 'inspect', station: queue, point: 'policy:preferred' },
			},
			{
				id: 'strict-run',
				title: 'Measure again',
				detail: 'Select Measure. Urgent parcels should no longer wait behind the backlog.',
				done: context => (context.metrics['Urgent scans within 2 s'] ?? 0) >= urgentTarget,
				cue: { kind: 'measure' },
			},
			{
				id: 'weighted',
				title: 'Share the workers',
				detail: 'Set [[Scheduling policy]] to [[Weighted 2:1]] in RabbitMQ to give routine jobs a turn. Keep Urgent preferred.',
				done: ({ board }) => discipline(board) === 'Weighted 2:1',
				cue: { kind: 'inspect', station: queue, point: 'policy:discipline' },
				intro: starved,
			},
			{
				id: 'measure',
				title: 'Measure the morning',
				detail: 'Select Measure. At least 7 urgent parcels within 2 s, at least 5 routine within 6 s, and at most $10/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
