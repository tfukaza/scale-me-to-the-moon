// Shared render farm (Junior): one pool of render nodes for long final renders and quick previews.
// Written to the quality bar in docs/game/curriculum.md: story, look around, measure, twist with options,
// granular steps, coaching on a failed run and a debrief on a passing one.
import type { Installation, Installed, Tool } from './equipment';
import type { GuideContext, GuidedScript, StoryPage } from './guided-scripts';
import { capacityField } from './workshop-design';
import { renderActById, renderMetrics as m } from './render-acts';

const backToBoard = 'Back to the board';
const capacityPoint = 'policy:' + capacityField;

const tools = (board: Installation, tool: Tool) => board.nodes.filter(node => node.tool === tool);
const linked = (board: Installation, from: Installed, to: Installed) => board.links.some(([a, b]) => a === from.id && b === to.id);
const answered = (id: string, answer: number) => (context: GuideContext) => context.answers?.[id] === answer;
const measured = (context: GuideContext) => context.metrics[m.previewsOnTime] !== undefined;

const queues = (board: Installation, lane: 'Final renders' | 'Preview renders') =>
	tools(board, 'queue').filter(queue => queue.settings.lane === lane);
/** The queues a render node draws jobs from. */
const sources = (board: Installation, node: Installed) => tools(board, 'queue').filter(queue => linked(board, queue, node));
const takesFrom = (board: Installation, node: Installed, lane: 'Final renders' | 'Preview renders') =>
	sources(board, node).some(queue => queue.settings.lane === lane);
/** A node that takes only previews: the dedicated preview queue. */
const quickNodes = (board: Installation) => tools(board, 'render').filter(node => {
	const from = sources(board, node);
	return from.length > 0 && from.every(queue => queue.settings.lane === 'Preview renders');
});
/** A final node that takes previews when its own queue is empty: lending toward the short jobs. */
const lendsToPreviews = (board: Installation) => tools(board, 'render').filter(node =>
	takesFrom(board, node, 'Final renders') && takesFrom(board, node, 'Preview renders') && node.settings.first !== 'Preview queue');
/** A node that checks previews first but also takes finals: lending toward the long jobs. */
const lendsToFinals = (board: Installation) => tools(board, 'render').filter(node =>
	takesFrom(board, node, 'Final renders') && takesFrom(board, node, 'Preview renders') && node.settings.first === 'Preview queue');
const appsReach = (board: Installation, lane: 'Final renders' | 'Preview renders') =>
	tools(board, 'app').some(app => queues(board, lane).some(queue => linked(board, app, queue)));
/** Render slots that serve only previews. */
const quickSlots = (board: Installation) => quickNodes(board).reduce((slots, node) => slots + node.level, 0);
const previewQueue = (board: Installation) => queues(board, 'Preview renders')[0];
const secondQueue = (board: Installation) => tools(board, 'queue')[1] ?? tools(board, 'queue')[0];

// The three policies of one pool, as the lesson's table: what each gets and what it costs.
const sharedPage: StoryPage = {
	title: 'Policy 1: share everything',
	paragraphs: [
		'Right now one RabbitMQ feeds all three nodes. Every node takes the next job in line, whatever it is.',
		'A render cannot stop halfway. Once a node starts a six-second final, it is busy for six seconds, even if a half-second preview arrives just after.',
	],
	lists: [
		{ heading: 'What you get', tone: 'good', items: ['No node sits idle while any job waits.'] },
		{ heading: 'What it costs', tone: 'bad', items: ['Finals queued first can take every node. A preview then waits until one finishes, and more finals may be ahead of it.'] },
	],
	action: 'Next',
};
const quickLanePage: StoryPage = {
	title: 'Policy 2: keep a dedicated preview queue',
	paragraphs: [
		'Give previews a queue of their own and dedicate one node to it. Final jobs cannot use that worker. Each preview occupies it for half a second.',
	],
	lists: [
		{ heading: 'What you get', tone: 'good', items: ['Finals cannot block previews. A burst of previews can still cause a queue.'] },
		{ heading: 'What it costs', tone: 'bad', items: ['The preview worker idles whenever nobody is previewing.', 'Finals have one node fewer, so they finish later.'] },
	],
	action: backToBoard,
};
const lendingPage: StoryPage = {
	title: 'Policy 3: share idle workers',
	paragraphs: [
		'A node cabled to two queues checks one first and takes from the other only when the first is empty. The preferred queue gets priority.',
		'A worker finishes its current job before checking the preferred queue again.',
	],
	code: {
		caption: 'Preferred queue set to Final queue · pseudocode',
		text: 'when a slot opens:\n  if finals waiting: take final\n  else if previews waiting: take preview',
		takeaway: 'When the final queue is empty, a spare slot can help the artist. Both queues need a cable to this worker.',
	},
	action: 'Next',
};
const lendingCosts: StoryPage = {
	title: 'Which team should lend a worker?',
	paragraphs: [
		'Changing [[Preferred queue]] changes who gets the next free slot.',
	],
	lists: [
		{ heading: 'Safe: final workers take previews', tone: 'good', items: ['A preview takes half a second, so the node is back for the next final almost at once.'] },
		{ heading: 'Dangerous: the preview worker takes finals', tone: 'bad', items: ['A final keeps it for six seconds. If artists preview in those seconds, the node you reserved for them is gone.'] },
	],
	action: backToBoard,
};
const reservePage: StoryPage = {
	title: 'When can workers switch queues?',
	paragraphs: [
		'Only idle workers can switch queues. When the rush lands while every final node is mid-render, no worker is idle, and the previews line up behind the one preview worker.',
		'Then the previews need more capacity of their own: a second preview worker, or a bigger one. The price is a node that waits for previews the rest of the day.',
		'Some render farms save progress between frames so a scheduler can pause a final to process a preview. Without that, reserved capacity can protect short jobs.',
	],
	action: backToBoard,
};

const targets: StoryPage = {
	title: 'Two deadlines, one budget',
	paragraphs: [
		'Return at least [[95%]] of previews within [[1.5 s]] so artists can keep editing. Have all four finals ready for the director at [[20 s]].',
		'The studio can spend up to [[$35/hr]], including workers that sit idle.',
	],
	action: 'See an example',
};

const opening: StoryPage[] = [
	{
		title: 'One more change to the lighting',
		paragraphs: [
			'You run the computers that make the images for Paper Kite Studio’s animated films. An artist adjusts the sunrise in a shot and asks for a quick preview before touching the next scene.',
			'Turning a scene into an image is called [[rendering]]. A preview takes half a second here. A full-quality image for the director takes six.',
		],
		action: 'Next',
	},
	{
		title: 'Four finals ahead of the artist',
		paragraphs: [
			'The studio shares three machines running Blender, its [[render farm]]. Node.js sends every job to one RabbitMQ queue. A free worker takes the next job and saves the result in Amazon S3.',
			'Today four final renders arrive before the first preview. A worker finishes whatever it starts. That’s [[non-preemptive scheduling]]. How long will the artist have to wait?',
		],
		action: 'Next',
	},
	targets,
	{
		title: "A preview arrives at 2 s",
		paragraphs: [],
		about: { title: 'About render workers', paragraphs: ['A render node runs Blender. Each worker slot processes one job at a time. RabbitMQ queues the jobs and Amazon S3 stores the results.'] },
		example: {
			headers: ["Workers at 0 s", "Preview starts", "Artist waits"],
			rows: [
				["All three start finals", "6 s", "4.5 s including rendering"],
				["One reserved for previews", "2 s", "0.5 s if idle"],
			],
			decision: "A dedicated preview queue protects artists from long jobs but leaves fewer workers for finals. Compare the percentage of on-time previews with the last final’s completion time. Preview p95 is the time by which 95% of previews finish.",
		},
		action: 'Take a look',
	},
];

const lendingOpening: StoryPage[] = [
	{
		title: 'The whole team checks the sunrise',
		paragraphs: [
			'Paper Kite’s artists now compare their shots together to make sure the lighting matches. From [[14 s to 17 s]], they add four previews each second to the usual one. That’s five previews per second.',
			'You start with one worker reserved for previews. The other two can finish four finals around 12 s. Could they help with the rush?',
		],
		action: 'Next',
	},
	targets,
	{
		title: "Five previews per second, half a second each",
		paragraphs: [],
		example: {
			headers: ["Workers processing previews", "Capacity", "Compared with demand"],
			rows: [
				["1", "2/s", "3/s short"],
				["2", "4/s", "1/s short"],
				["3", "6/s", "1/s spare"],
			],
			decision: "A worker can pull from a second queue when its preferred queue is empty. Which job type could keep that worker away from its preferred queue longer? Check the effect on both deadlines.",
		},
		action: 'Take a look',
	},
];

const reviewOpening: StoryPage[] = [
	{
		title: 'The review moves up',
		paragraphs: [
			'Paper Kite’s artists need time to fix the lighting before the director arrives. They move their group check from 14 s to [[6 s]]. They still need five previews per second for three seconds.',
			'One worker handles previews. Two others can help once the final queue empties. At 6 s the first pair of finals is just finishing and another pair is waiting.',
		],
		action: 'Next',
	},
	targets,
	{
		title: "Same preview demand, different start time",
		paragraphs: [],
		example: {
			headers: ["Preview burst", "Final jobs", "Preview capacity"],
			rows: [
				["14–17 s", "Finished", "6/s with help"],
				["6–9 s", "Running", "2 previews/s"],
			],
			decision: "An idle worker can help only when it is free. A short backlog can still meet the latency target. Compare the cost of dedicated capacity with the number of previews that miss 1.5 s.",
		},
		action: 'Take a look',
	},
];

function coachLane({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (metrics[m.lease] > renderActById.get('render-lane')!.budget)
		return [{ title: 'Over budget', paragraphs: ['The farm costs $' + metrics[m.lease] + ' an hour, over the $35 limit. Three nodes are enough here: split them between queues instead of adding more.'], action: backToBoard }];
	if (metrics[m.finalsLate] > 0)
		return [{ title: 'Not quite: finals miss the review', paragraphs: ['Only ' + metrics[m.finalsByDailies] + ' finals were ready by 20 s. Two nodes on the final queue finish four finals by about 12 s; with one, the last is late. Keep one node for previews and two for finals.'], action: backToBoard }];
	if (lendsToFinals(board).length)
		return [{ title: 'Not quite: the preview worker took a final', paragraphs: ['Your preview node also takes finals when no preview is waiting. Then a final holds it for six seconds, and the next previews wait. Disconnect the final queue from the preview worker.'], action: backToBoard }];
	if (!quickNodes(board).length)
		return [{ title: 'Not quite: no node is kept for previews', paragraphs: ['Only ' + metrics[m.previewsOnTime] + '% of previews came back within 1.5 s. Preview latency was ' + metrics[m.previewP95] + ' s at the 95th percentile. Every node took finals first. Cable one node to the preview queue only.'], action: backToBoard }];
	return undefined;
}

function coachLending({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (metrics[m.lease] > renderActById.get('render-lending')!.budget)
		return [{ title: 'Over budget', paragraphs: ['The farm costs $' + metrics[m.lease] + ' an hour, over the $35 limit.'], action: backToBoard }];
	if (metrics[m.finalsLate] > 0)
		return [{ title: 'Not quite: finals miss the review', paragraphs: ['Only ' + metrics[m.finalsByDailies] + ' finals were ready by 20 s. A bigger dedicated preview queue takes nodes away from the finals. Keep two final nodes, and let them process previews when idle.'], action: backToBoard }];
	if (lendsToFinals(board).length)
		return [{ title: 'Not quite: a preview worker took a final', paragraphs: ['Your preview worker takes finals when no preview is waiting. A final keeps it for six seconds, so when the review starts the one node reserved for previews is busy. Only ' + metrics[m.previewsOnTime] + '% of previews were on time.', 'Reverse the priority. Let the final nodes take previews once their own queue is empty.'], action: backToBoard }];
	if (!lendsToPreviews(board).length)
		return [{ title: 'Not quite: the rush is too much for one node', paragraphs: ['Only ' + metrics[m.previewsOnTime] + '% of previews were on time. Five previews per second need 2.5 worker-seconds each second. One worker can finish only two previews per second. The final nodes are idle by then: cable the preview queue to them.'], action: backToBoard }];
	return undefined;
}

function coachReview({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (metrics[m.lease] > renderActById.get('render-review')!.budget)
		return [{ title: 'Over budget', paragraphs: ['The farm costs $' + metrics[m.lease] + ' an hour, over the $35 limit. One more node’s worth of preview capacity is enough.'], action: backToBoard }];
	if (metrics[m.finalsLate] > 0)
		return [{ title: 'Not quite: finals miss the review', paragraphs: ['Only ' + metrics[m.finalsByDailies] + ' finals were ready by 20 s. Moving a final node to previews leaves one node for four finals. Add preview capacity instead of taking it from the finals.'], action: backToBoard }];
	if (quickSlots(board) < 2)
		return [{ title: 'Not quite: no worker is idle', paragraphs: ['Only ' + metrics[m.previewsOnTime] + '% of previews were on time. The final workers stay busy until about 12 s, so they cannot take a preview until a final ends. The preview worker alone faces five previews a second.', 'Add a second node on the preview queue, or raise the preview worker to 2×.'], action: backToBoard }];
	return undefined;
}

export const renderFarmScripts: Readonly<Record<string, GuidedScript>> = {
	'render-lane': {
		guideInspector: true, explainSuccess: true, opening,
		lesson: [...opening, sharedPage, quickLanePage],
		complete: 'Previews come straight back and the finals make the review. Select Next goal in the result: the whole team is about to review at once.',
		coach: coachLane,
		debrief: ({ metrics }) => metrics[m.lease] > 29
			? 'Your farm met both deadlines with extra spending. Reserving one of the three original workers can also protect previews. Your last final was ready at ' + metrics[m.lastFinal] + ' s.'
			: 'The studio met both deadlines within its original budget. The last final finished at ' + metrics[m.lastFinal] + ' s. Reserving a worker protects artists from long jobs but costs money even while it sits idle.',
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Follow a job from the Public fiber through Node.js and RabbitMQ to a render node, and on to S3.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Measure the day',
				detail: 'Select Measure to replay the four finals and the artists’ previews on the farm as it is.',
				done: measured,
				cue: { kind: 'measure' },
			},
			{
				id: 'why',
				title: 'Why did previews wait?',
				detail: 'Some previews took seconds. Pick the reason.',
				done: answered('why', 0),
				cue: { kind: 'choice', answer: 0, options: ['Every node was rendering a final, and a render cannot stop halfway', 'RabbitMQ was full', 'Node.js was too slow to queue them'], explain: [
					'Right. All three nodes started finals at 0 s. Until one finished at 6 s, a preview had no node to run on.',
					'RabbitMQ never refused a job. They waited in it because no node was free.',
					'Node.js queues each job in a moment. The time went to waiting for a render node.',
				] },
				intro: [sharedPage, quickLanePage],
			},
			{
				id: 'add-queue',
				title: 'Add a preview queue',
				detail: 'Open Build and place a second RabbitMQ. It will hold only previews.',
				done: ({ board }) => tools(board, 'queue').length > 1,
				cue: { kind: 'build', tool: 'queue' },
			},
			{
				id: 'lanes',
				title: 'Give previews their own queue',
				detail: 'On the new RabbitMQ, set [[Accepted job types]] to [[Preview renders]]. This queue will only accept quick jobs.',
				done: ({ board }) => queues(board, 'Preview renders').length > 0,
				cue: { kind: 'inspect', station: secondQueue, point: 'policy:lane' },
			},
			{
				id: 'final-lane',
				title: 'Keep finals in the original queue',
				detail: 'Set the original RabbitMQ to [[Final renders]]. Leaving it on [[All jobs]] lets it take previews before they reach their own queue.',
				done: ({ board }) => queues(board, 'Final renders').length > 0,
				cue: { kind: 'inspect', station: board => tools(board, 'queue').find(q => q !== previewQueue(board)), point: 'policy:lane' },
			},
			{
				id: 'wire-app',
				title: 'Send previews to their queue',
				detail: 'Open Node.js and connect it to the preview queue. Node.js sends each job to the first queue that takes it.',
				done: ({ board }) => appsReach(board, 'Preview renders') && appsReach(board, 'Final renders'),
				cue: { kind: 'inspect', station: board => tools(board, 'app')[0], point: 'destination' },
			},
			{
				id: 'quick-node',
				title: 'Keep one node for previews',
				detail: 'Connect the preview queue to one Blender node. Remember which one you chose.',
				done: ({ board }) => tools(board, 'render').some(node => takesFrom(board, node, 'Preview renders')),
				cue: { kind: 'inspect', station: previewQueue, point: 'destination' },
			},
			{
				id: 'reserve-node',
				title: 'Reserve that worker',
				detail: 'Open the final queue. Disconnect it from the Blender node you picked so a long job can’t occupy that worker.',
				done: ({ board }) => quickNodes(board).length > 0,
				cue: { kind: 'inspect', station: board => queues(board, 'Final renders')[0], point: 'connections' },
			},
			{
				id: 'measure',
				title: 'Measure again',
				detail: 'Select Measure. 95% of previews within 1.5 s, every final ready by 20 s, and the farm within $35 an hour.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'render-lending': {
		guideInspector: true, explainSuccess: true, opening: lendingOpening,
		lesson: [...lendingOpening, lendingPage, lendingCosts],
		complete: 'The final nodes help with the rush once their finals are done, at no extra cost. Select Next goal in the result: the review is moving earlier.',
		coach: coachLending,
		debrief: ({ board, metrics }) => lendsToPreviews(board).length
			? 'The final nodes processed previews after 12 s and were never away for more than half a second. Your preview worker still never touched a final.'
			: 'You bought preview capacity for $' + metrics[m.lease] + ' an hour. The final nodes were idle during the review: letting them process previews would have done the same for free.',
		objectives: [
			{
				id: 'rehearse',
				title: 'Measure the review',
				detail: 'Select Measure to replay the day with the team review from 14 s.',
				done: measured,
				cue: { kind: 'measure' },
			},
			{
				id: 'which',
				title: 'Which workers should take extra jobs?',
				detail: 'A free node could help the other queue. Which way is safe?',
				done: answered('which', 0),
				cue: { kind: 'choice', answer: 0, options: ['A final node, taking previews when its queue is empty', 'The preview worker, taking finals when no preview waits'], explain: [
					'Right. A preview frees the node in half a second, so the finals barely notice.',
					'A final would keep the preview worker for six seconds. If the review starts in those seconds, the node you kept for previews is gone.',
				] },
				intro: [lendingPage, lendingCosts],
			},
			{
				id: 'lend',
				title: 'Let idle final workers process previews',
				detail: 'Open the preview queue and connect it to both final nodes. Leave their Preferred queue on Final queue, so they take a preview only when no final waits.',
				done: ({ board }) => lendsToPreviews(board).length >= 2,
				cue: { kind: 'inspect', station: previewQueue, point: 'destination' },
			},
			{
				id: 'measure',
				title: 'Measure again',
				detail: 'Select Measure. 95% of previews within 1.5 s, every final ready by 20 s, and the farm within $35 an hour.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'render-review': {
		guideInspector: true, opening: reviewOpening,
		lesson: [...reviewOpening, sharedPage, quickLanePage, lendingPage, lendingCosts, reservePage],
		complete: 'Previews have capacity of their own, and the finals still make the review. You have used all three policies: shared queues, dedicated workers and secondary queues.',
		coach: coachReview,
		debrief: () => 'Shared workers use spare capacity efficiently. A dedicated worker protects previews from long jobs. When both workloads peak together, you pay for extra preview capacity even during quiet periods.',
		objectives: [
			{
				id: 'rehearse',
				title: 'Measure the earlier review',
				detail: 'Select Measure to replay the day with the team review from 6 s.',
				done: measured,
				cue: { kind: 'measure' },
			},
			{
				id: 'why-not',
				title: 'Why can’t the final nodes help?',
				detail: 'At 14 s the final workers could process previews. Why are they unavailable at 6 s?',
				done: answered('why-not', 0),
				cue: { kind: 'choice', answer: 0, options: ['They are mid-render, and only idle workers can switch queues', 'They check the final queue first', 'RabbitMQ sends previews only to the preview worker'], explain: [
					'Right. From 0 to 12 s every final node is rendering, and a render cannot stop halfway.',
					'Checking finals first only matters when a node is free. These nodes were not free.',
					'The preview queue is cabled to the final nodes too. They had no free slot to take a preview.',
				] },
				intro: [reservePage],
			},
			{
				id: 'cost',
				title: 'What does more preview capacity cost?',
				detail: 'Before you add it, name the price.',
				done: answered('cost', 0),
				cue: { kind: 'choice', answer: 0, options: ['A node that waits for previews and idles the rest of the day', 'Nothing, because idle nodes are free'], explain: [
					'Right. You pay the lease all day for capacity you need for three seconds. The extra capacity is worth it only if late previews cost more.',
					'An idle node still costs its lease every hour.',
				] },
			},
			{
				id: 'capacity',
				title: 'Add preview capacity',
				detail: 'Raise [[Capacity]] on the preview worker to [[2×]]. Another option is to wire a fourth node from the preview queue to S3.',
				done: ({ board }) => quickSlots(board) >= 2,
				cue: { kind: 'inspect', station: board => quickNodes(board)[0], point: capacityPoint },
			},
			{
				id: 'measure',
				title: 'Measure again',
				detail: 'Select Measure. 95% of previews within 1.5 s, every final ready by 20 s, and the farm within $35 an hour.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
