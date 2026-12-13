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
/** A node that takes only previews: the quick lane. */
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
		{ heading: 'What it costs', tone: 'bad', items: ['Finals queued first can take every node. A preview then waits until one finishes, up to a whole final render.'] },
	],
	action: 'Next',
};
const quickLanePage: StoryPage = {
	title: 'Policy 2: keep a quick lane',
	paragraphs: [
		'Give previews a queue of their own and dedicate one node to it. That node never starts a final, so it is always free within half a second.',
	],
	lists: [
		{ heading: 'What you get', tone: 'good', items: ['A preview always finds its node free: preview time is guaranteed.'] },
		{ heading: 'What it costs', tone: 'bad', items: ['The quick node idles whenever nobody is previewing.', 'Finals have one node fewer, so they finish later.'] },
	],
	action: backToBoard,
};
const lendingPage: StoryPage = {
	title: 'Policy 3: lend idle nodes',
	paragraphs: [
		'A node cabled to two queues checks one first and takes from the other only when the first is empty. That is lending: a free node helps the other lane.',
		'But a node lent out is not back until its job ends. Lend a node only to work that is short compared with how soon you need it back.',
	],
	lists: [
		{ heading: 'Safe: final nodes lend to previews', tone: 'good', items: ['A preview takes half a second, so the node is back for the next final almost at once.'] },
		{ heading: 'Dangerous: the quick node lends to finals', tone: 'bad', items: ['A final keeps it for six seconds. If artists preview in those seconds, the node you reserved for them is gone.'] },
	],
	action: backToBoard,
};
const reservePage: StoryPage = {
	title: 'Lending needs an idle lender',
	paragraphs: [
		'Lending only uses a node that is free. When the rush lands while every final node is mid-render, nobody can lend, and the previews line up behind the one quick node.',
		'Then the previews need more capacity of their own: a second quick node, or a bigger one. The price is a node that waits for previews the rest of the day.',
		'Real render farms add one more escape: they checkpoint long renders frame by frame, so a scheduler can pause a final and give its node to a preview. Without that, a reservation is the only guarantee.',
	],
	action: backToBoard,
};

const opening: StoryPage[] = [
	{
		title: 'Paper Kite Studio',
		paragraphs: [
			'Paper Kite is a small animation studio finishing a short film. Every frame it makes is rendered on the studio’s own render farm: three render nodes behind a RabbitMQ queue.',
			'Artists send the farm two kinds of job. A final render turns a whole shot into finished frames for the director’s dailies review; it takes a node six seconds and cannot be paused. A preview is a quick, rough render of the shot an artist is working on; it takes half a second, and the artist sits waiting for it.',
			'You look after the farm. Today four finals must be ready for the 20 s dailies, and every preview should be back within 1.5 s.',
		],
		action: 'Take a look',
	},
];

const lendingOpening: StoryPage[] = [
	{
		title: 'Everyone reviews at once',
		paragraphs: [
			'The quick lane works: previews come straight back, and the finals still make the dailies.',
			'Now the director wants the whole team to check their shots together after the finals are done. From 14 s to 17 s, artists send four previews a second, more than one quick node can render.',
			'Meanwhile the final nodes finished at 12 s and sit idle. A free node could help, but which way should help flow?',
		],
		action: 'Take a look',
	},
];

const reviewOpening: StoryPage[] = [
	{
		title: 'The review moves earlier',
		paragraphs: [
			'The director moves the team review to 6 s, while every final is still rendering.',
			'Your final nodes lend to previews when they are idle. This time they will not be idle.',
		],
		action: 'Take a look',
	},
];

function coachLane({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (metrics[m.lease] > renderActById.get('render-lane')!.budget)
		return [{ title: 'Over budget', paragraphs: ['The farm costs $' + metrics[m.lease] + ' an hour, over the $35 limit. Three nodes are enough here: split them into lanes instead of adding more.'], action: backToBoard }];
	if (metrics[m.finalsLate] > 0)
		return [{ title: 'Not quite: finals miss the dailies', paragraphs: ['Only ' + metrics[m.finalsByDailies] + ' finals were ready by 20 s. Two nodes on the final queue finish four finals by about 12 s; with one, the last is late. Keep one node for previews and two for finals.'], action: backToBoard }];
	if (lendsToFinals(board).length)
		return [{ title: 'Not quite: the quick node took a final', paragraphs: ['Your preview node also takes finals when no preview is waiting. Then a final holds it for six seconds, and the next previews wait. Disconnect the final queue from the quick node.'], action: backToBoard }];
	if (!quickNodes(board).length)
		return [{ title: 'Not quite: no node is kept for previews', paragraphs: ['Only ' + metrics[m.previewsOnTime] + '% of previews came back within 1.5 s: the slowest took ' + metrics[m.previewP95] + ' s at the 95th percentile. Every node took finals first. Cable one node to the preview queue only.'], action: backToBoard }];
	return undefined;
}

function coachLending({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (metrics[m.lease] > renderActById.get('render-lending')!.budget)
		return [{ title: 'Over budget', paragraphs: ['The farm costs $' + metrics[m.lease] + ' an hour, over the $35 limit.'], action: backToBoard }];
	if (metrics[m.finalsLate] > 0)
		return [{ title: 'Not quite: finals miss the dailies', paragraphs: ['Only ' + metrics[m.finalsByDailies] + ' finals were ready by 20 s. A bigger quick lane takes nodes away from the finals. Keep two final nodes, and let them lend instead.'], action: backToBoard }];
	if (lendsToFinals(board).length)
		return [{ title: 'Not quite: lending the wrong way', paragraphs: ['Your quick node takes finals when no preview is waiting. A final keeps it for six seconds, so when the review starts the one node reserved for previews is busy. Only ' + metrics[m.previewsOnTime] + '% of previews were on time.', 'Lend the other way: let the final nodes take previews once their own queue is empty.'], action: backToBoard }];
	if (!lendsToPreviews(board).length)
		return [{ title: 'Not quite: the rush is too much for one node', paragraphs: ['Only ' + metrics[m.previewsOnTime] + '% of previews were on time. Four previews a second need two seconds of rendering every second, and one quick node has one. The final nodes are idle by then: cable the preview queue to them.'], action: backToBoard }];
	return undefined;
}

function coachReview({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (metrics[m.lease] > renderActById.get('render-review')!.budget)
		return [{ title: 'Over budget', paragraphs: ['The farm costs $' + metrics[m.lease] + ' an hour, over the $35 limit. One more node’s worth of preview capacity is enough.'], action: backToBoard }];
	if (metrics[m.finalsLate] > 0)
		return [{ title: 'Not quite: finals miss the dailies', paragraphs: ['Only ' + metrics[m.finalsByDailies] + ' finals were ready by 20 s. Moving a final node to previews leaves one node for four finals. Add preview capacity instead of taking it from the finals.'], action: backToBoard }];
	if (quickSlots(board) < 2)
		return [{ title: 'Not quite: nobody can lend', paragraphs: ['Only ' + metrics[m.previewsOnTime] + '% of previews were on time. The final nodes are mid-render from 0 to 12 s, so they cannot take a preview until a final ends. The quick node alone faces four previews a second.', 'Add a second node on the preview queue, or raise the quick node to 2×.'], action: backToBoard }];
	return undefined;
}

export const renderFarmScripts: Readonly<Record<string, GuidedScript>> = {
	'render-lane': {
		opening,
		lesson: [...opening, sharedPage, quickLanePage],
		complete: 'Previews come straight back and the finals make the dailies. Select Next goal in the result: the whole team is about to review at once.',
		coach: coachLane,
		debrief: ({ metrics }) => metrics[m.lease] > 29
			? 'You bought a fourth node for previews. It works, but a quick lane cut from the three nodes you had cost nothing extra: the finals still finished at ' + metrics[m.lastFinal] + ' s.'
			: 'One node now waits for previews, and the two final nodes finished the last final at ' + metrics[m.lastFinal] + ' s, well before the dailies. The reserved node was idle part of the time: that is the price of a guarantee.',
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
				title: 'Rehearse the day',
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
				title: 'Split the lanes',
				detail: 'Open the new RabbitMQ and set Takes to Preview renders. Then open the first RabbitMQ and set Takes to Final renders.',
				done: ({ board }) => queues(board, 'Preview renders').length > 0 && queues(board, 'Final renders').length > 0,
				cue: { kind: 'inspect', station: secondQueue, point: 'policy:lane' },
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
				detail: 'Connect the preview queue to one render node, then open the final queue and disconnect it from that node, so it never starts a final.',
				done: ({ board }) => quickNodes(board).length > 0,
				cue: { kind: 'inspect', station: previewQueue, point: 'destination' },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. 95% of previews within 1.5 s, every final ready by 20 s, and the farm within $35 an hour.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'render-lending': {
		opening: lendingOpening,
		lesson: [...lendingOpening, lendingPage],
		complete: 'The final nodes help with the rush once their finals are done, at no extra cost. Select Next goal in the result: the review is moving earlier.',
		coach: coachLending,
		debrief: ({ board, metrics }) => lendsToPreviews(board).length
			? 'The final nodes lent themselves to previews after 12 s and were never away for more than half a second. Your quick node still never touched a final.'
			: 'You bought preview capacity for $' + metrics[m.lease] + ' an hour. The final nodes were idle during the review: letting them lend would have done the same for free.',
		objectives: [
			{
				id: 'rehearse',
				title: 'Rehearse the review',
				detail: 'Select Measure to replay the day with the team review from 14 s.',
				done: measured,
				cue: { kind: 'measure' },
			},
			{
				id: 'which',
				title: 'Which node may lend?',
				detail: 'A free node could help the other lane. Which way is safe?',
				done: answered('which', 0),
				cue: { kind: 'choice', answer: 0, options: ['A final node, taking previews when its queue is empty', 'The quick node, taking finals when no preview waits'], explain: [
					'Right. A preview frees the node in half a second, so the finals barely notice.',
					'A final would keep the quick node for six seconds. If the review starts in those seconds, the node you kept for previews is gone.',
				] },
				intro: [lendingPage],
			},
			{
				id: 'lend',
				title: 'Let the final nodes lend',
				detail: 'Open the preview queue and connect it to both final nodes. Leave their Checks first on Final queue, so they take a preview only when no final waits.',
				done: ({ board }) => lendsToPreviews(board).length >= 2,
				cue: { kind: 'inspect', station: previewQueue, point: 'destination' },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. 95% of previews within 1.5 s, every final ready by 20 s, and the farm within $35 an hour.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'render-review': {
		opening: reviewOpening,
		lesson: [...reviewOpening, sharedPage, quickLanePage, lendingPage, reservePage],
		complete: 'Previews have capacity of their own, and the finals still make the dailies. You have used all three policies: share, reserve and lend.',
		coach: coachReview,
		debrief: () => 'Each policy has a price. Sharing everything wastes nothing but guarantees nothing. A quick lane guarantees previews but idles. Lending fills the gaps, but only in the direction of short jobs, and only when the lender is idle. A farm that can checkpoint its renders could pause a final instead.',
		objectives: [
			{
				id: 'rehearse',
				title: 'Rehearse the earlier review',
				detail: 'Select Measure to replay the day with the team review from 6 s.',
				done: measured,
				cue: { kind: 'measure' },
			},
			{
				id: 'why-not',
				title: 'Why can’t the final nodes help?',
				detail: 'They lent to previews last time. Pick why they did not this time.',
				done: answered('why-not', 0),
				cue: { kind: 'choice', answer: 0, options: ['They are mid-render, and lending only uses an idle node', 'They check the final queue first', 'RabbitMQ sends previews only to the quick node'], explain: [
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
					'Right. You pay the lease all day for capacity you need for three seconds. The guarantee is worth it only if late previews cost more.',
					'An idle node still costs its lease every hour.',
				] },
			},
			{
				id: 'capacity',
				title: 'Add preview capacity',
				detail: 'Build a fourth render node and cable the preview queue to it and it to S3, or open the quick node and raise Capacity to 2×.',
				done: ({ board }) => quickSlots(board) >= 2,
				cue: { kind: 'inspect', station: board => quickNodes(board)[0], point: capacityPoint },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. 95% of previews within 1.5 s, every final ready by 20 s, and the farm within $35 an hour.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
