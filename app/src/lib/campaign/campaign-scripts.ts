import { campaigns as replicasScripts } from './replicas-scripts';
import { campaigns as linksScripts } from './links-scripts';
import { campaigns as feedsScripts } from './feeds-scripts';
import { auctionCampaigns } from './auction-campaign';
import { indexCampaigns } from './index-campaign';
import { uploadCampaigns } from './upload-campaign';
import { gradCampaigns } from './grad-campaigns';
import type { Installation } from './equipment';
import type { GuideContext, GuidedScript, StoryPage } from './guided-scripts';

const opening: StoryPage[] = [
	{
		title: 'Welcome to Orbit Supply',
		paragraphs: [
			'You’ve just joined the backend team at Orbit Supply, a shop for stargazers. Tomorrow the shop launches its loyalty program.',
			'Maya is buying a telescope. She’s counting on the points from this order to get a discount on an eyepiece.',
		],
		action: 'Next',
	},
	{
		title: 'A faster checkout',
		paragraphs: [
			'In the first version, checkout saved Maya’s points directly in the database. Simple, but she had to wait for that extra write before she could leave.',
			'Now checkout queues the job and Maya can leave while her points are added in the background. This is [[asynchronous processing]]. How will the team know her points made it?',
		],
		action: 'Next',
	},
	{
		title: 'Follow Maya’s order',
		path: ['RabbitMQ', 'Celery', 'PostgreSQL'],
		paragraphs: [
			'RabbitMQ holds the job in a queue. One of two Celery workers takes it and adds the points to Maya’s balance in PostgreSQL.',
			'A [[commit]] makes the database change permanent. An [[acknowledgement]] is a separate message from the worker telling RabbitMQ it can remove the job.',
		],
		action: 'Next',
	},
	{
		title: 'What could interrupt an order?',
		paragraphs: [
			'In the launch test, one worker stops before it saves the points. Another stops just after saving them. Can a replacement tell which order still needs credit?',
			'There’s also a [[malformed job]], a message the worker can’t read. The team needs to [[quarantine]] it, setting it aside for inspection so other orders can finish.',
		],
		action: 'Next',
	},
	{
		title: 'Your launch test',
		paragraphs: [
			'Maya earned 10 points. A retry must never turn those 10 points into 20. Test seven jobs in 12 seconds.',
			'A write is [[settled]] when the database has saved the change and the queue has its acknowledgement.',
		],
		lists: [{ heading: 'Targets', items: [
			'Settle all six valid writes.',
			'Make zero duplicate writes.',
			'Quarantine the one malformed job so it stops retrying.',
		] }],
		action: 'Walk me through it',
	},
];

const comparison: StoryPage[] = [
	{
		title: 'When can the queue let go?',
		paragraphs: [
			'One worker crashes before it saves any points. If the queue already removed that job, nobody will pick it up again.',
			'Check [[Settled writes]] in the result. On the original board, only five of the six valid jobs settle.',
		],
		action: 'Next',
	},
	{
		title: 'Two ways to acknowledge a job',
		paragraphs: [
			'[[On handoff]] lets the queue forget a job immediately. That avoids repeat deliveries, but a worker can lose the job before saving it.',
			'[[After commit]] keeps the job until the worker confirms the save. The queue can retry missing work. What if the save succeeds and the acknowledgement gets lost?',
		],
		action: 'Try the second policy',
	},
];

const independent: StoryPage[] = [
	{
		title: 'Did Maya earn points twice?',
		paragraphs: [
			'Imagine Maya’s order is job 2. PostgreSQL saves her points but the acknowledgement never reaches RabbitMQ. RabbitMQ can send the same job again. That’s called [[redelivery]].',
			'Compare [[Settled writes]] with [[Duplicate writes]]. A job can finish successfully and still change a balance twice.',
		],
		action: 'Next',
	},
	{
		title: 'One order, two deliveries',
		example: {
			headers: ['Example', 'First delivery', 'After retry'],
			rows: [['Add every time', '10 points', '20 points'], ['Recognize order 2', '10 points', '10 points']],
			decision: 'In the second row, Maya gets 10 points even after a retry. The write is [[idempotent]] because repeating it has the same effect as doing it once. This property is called [[idempotency]].',
		},
		paragraphs: ['The order ID can serve as an [[idempotency key]]. Saving it alongside the balance change takes space, but lets any worker recognize a retry. A new order gets a new key, so Maya can earn points again.'],
		action: 'Next',
	},
	{
		title: 'What would the second worker find?',
		paragraphs: ['A [[receipt]] is a record of the credit in PostgreSQL. Here the order ID is unique because each purchase earns points once.'],
		code: {
			caption: 'Example transaction · pseudocode',
			text: 'begin transaction\n  if new receipt(order_id=2)\n    add 10 points to Maya\ncommit',
			takeaway: 'Creating the receipt and adding points must succeed or fail together. This is [[atomicity]]. A retry finds order 2 already recorded. The worker still owes RabbitMQ an acknowledgement.',
		},
		action: 'Next',
	},
	{
		title: 'How many tries?',
		paragraphs: [
			'A second attempt can recover a job after a crash. A malformed job fails every time. Each extra attempt occupies a worker until the queue finally sets the job aside as a [[dead letter]].',
			'You’re in charge now. Choose how to handle repeated writes and how long to keep trying. Measure your design against all three targets.',
		],
		action: 'Back to the board',
	},
];

export interface CampaignScript extends GuidedScript {
	independentOnly?: boolean;
	handoff: StoryPage[];
	finding: (context: GuideContext) => string | undefined;
}

export const campaignScripts: Partial<Record<string, CampaignScript>> = {
	...replicasScripts, ...linksScripts, ...feedsScripts,
	...gradCampaigns,
	...auctionCampaigns,
	...indexCampaigns,
	...uploadCampaigns,
	'idempotent-writes': {
		opening,
		lesson: [...opening.map(page => ({ ...page, action: 'Next' })), comparison[0],
			{ ...comparison[1], action: 'Next' }, ...independent],
		handoff: independent,
		finding: ({ metrics, measured }) => {
			if (metrics['Duplicate writes'] > 0)
				return 'A retry applied the same change twice. How can the database recognize an order it already credited?';
			if (metrics['Settled writes'] === 5 && !testedLate(measured))
				return 'One valid order never earned points. The worker stopped after taking the job but before saving it.';
			if (metrics['Settled writes'] === 6 && metrics['Malformed jobs quarantined'] === 0)
				return 'All six valid writes settled. The malformed job still needs to be set aside before the deadline.';
		},
		objectives: [
			{
				id: 'look', title: 'Follow an order',
				detail: 'Drag to pan and zoom in. Trace a job from RabbitMQ through either Celery worker to PostgreSQL.',
				cue: { kind: 'look' }, done: c => c.looked || c.metrics['Settled writes'] !== undefined,
			},
			{
				id: 'baseline', title: 'Test checkout',
				detail: 'Select [[Measure]] to see how many orders earn their points. Check [[Settled writes]].',
				cue: { kind: 'measure' }, done: c => c.metrics['Settled writes'] !== undefined,
			},
			{
				id: 'ack', title: 'Change the timing',
				detail: 'Set [[Worker acknowledgement]] to [[After commit]] so a job can survive a crash.',
				cue: { kind: 'inspect', station: board => board.nodes.find(n => n.tool === 'queue'), point: 'policy:ack' },
				done: c => !c.board.nodes.some(n => n.tool === 'queue') || testedLate(c.board) || testedLate(c.measured),
				intro: comparison,
			},
			{
				id: 'compare', title: 'Replay the same orders',
				detail: 'Select [[Measure]]. Check whether recovering a missing write also created a duplicate.',
				cue: { kind: 'measure' }, done: c => testedLate(c.measured),
			},
		],
		complete: 'Choose your retry and repeated write policies, then measure all three targets.',
		debrief: () => 'All six valid orders earned points once. The malformed job is safely aside, and Maya can use her discount.',
	},
};

function testedLate(board?: Installation) {
	return board?.nodes.find(n => n.tool === 'queue')?.settings.ack === 'After commit';
}
