import type { GuidedScript, StoryPage } from './guided-scripts';
import type { CampaignScript } from './campaign-scripts';
import { campaign } from './campaign-brief';
import type { Installation } from './equipment';

const page = (title: string, ...paragraphs: string[]): StoryPage => ({ title, paragraphs, action: 'Next' });
const app = (board: Installation) => board.nodes.find((n) => n.tool === 'app');
const lists: StoryPage = {
	...page(
		'What goes into Jo’s list?',
		'Jo follows Ada and seven other writers. When she opens her [[feed]], a personal list of stories, she wants the ten newest posts from those writers, newest first.',
	),
	code: {
		caption: 'Two tables in PostgreSQL',
		text: 'posts(post_id, author_id, published_at)\nfollows(reader_id, author_id)',
		takeaway: 'The follows table tells Node.js whose posts to fetch. Ada’s followers include Jo and 15 other readers.',
	},
};
const projection: StoryPage = {
	...page(
		'What if we saved the answer?',
		'Moonrise keeps a separate table in PostgreSQL. Every time Ada publishes, a background worker adds the post number to each follower’s list.',
	),
	code: {
		caption: 'Prepared list · one entry per reader and post',
		text: 'reading_list(reader_id, post_id)\ninsert (Jo, 42)\ninsert (Bo, 42)',
		takeaway:
			'The article itself stays in posts. The list only needs its ID. One post triggers many updates. This is [[fan-out on write]].',
	},
};
const diagram: StoryPage = {
	...page(
		'Who does the extra work?',
		'Node.js saves the post and sends 16 jobs to RabbitMQ. A Celery worker picks up one job at a time. Each job adds one entry to one reader’s list.',
	),
	diagram: {
		description:
			'Node.js sends delivery jobs through RabbitMQ and Celery to PostgreSQL. Node.js can also query PostgreSQL directly.',
		platforms: [
			{ x: 0, y: 0, width: 128, height: 320 },
			{ x: 224, y: 0, width: 128, height: 320 },
		],
		nodes: [
			{ id: 'app', tool: 'app', label: 'Node.js', x: 64, y: 64 },
			{ id: 'db', tool: 'db', label: 'PostgreSQL', x: 288, y: 64 },
			{ id: 'q', tool: 'queue', label: 'RabbitMQ', x: 64, y: 256 },
			{ id: 'w', tool: 'worker', label: 'Celery', x: 288, y: 256 },
		],
		routes: [
			{ label: 'Prepare', path: ['app', 'q', 'w', 'db'] },
			{ label: 'Read', path: ['app', 'db'] },
		],
	},
};
const compare = page(
	'What if Jo never opens the app?',
	'[[Prepare on publish]] makes one list lookup enough for Jo. But each post costs 16 list writes, even if nobody visits. The list can also fall behind until the worker catches up.',
	'With [[Build on read]], Node.js looks up posts for each writer Jo follows and merges them when she visits. It skips the list writes, but every visit needs eight lookups.',
);
const first = [
	page(
		'A personal edition for Jo',
		'You run the website for Moonrise News, a local newspaper. Jo reads Ada’s astronomy column every week, but yesterday’s eclipse story slipped off the home page before Jo saw it.',
		'Rae, your editor, wants subscribers to be able to follow their favorite writers. How should the site put their stories together?',
	),
	lists,
	page(
		'Eight lookups for one visit',
		'Node.js can fetch the newest post IDs for each of Jo’s eight writers and merge those results into one list. This is called [[fan-out on read]].',
		'The database does one lookup per writer. In this test each takes 10 ms, including the work to merge its results. What if Jo and Bo both follow the same writers?',
	),
	projection,
	diagram,
	page(
		'A quiet preview',
		'The team already wired the worker and chose [[Prepare on publish]]. Today three stories go live, but only one reader checks after each post. Rae wonders how much work the preview really needs.',
	),
	{
		...page(
			'Rae’s preview budget',
			'Keep at least 95% of visits current and within 200 ms. A current list has all the right post IDs in the right order.',
			'Allow at most 10 extra [[list writes]] across the three posts. Saving the original article is required either way and costs no list writes.',
		),
		example: { headers: ['One story', 'People'], rows: [['Followers', '16'], ['Visitors', '1']],
				decision: 'How many prepared entries will go unread in this test?' },
		action: 'Test the preview',
	},
];
const second = [
	page(
		'The breakfast crowd',
		'At Moonrise News, building the list when someone visited worked for a quiet preview. Now Rae has invited more subscribers to try it before work.',
		'The same three posts go live. This time eight readers open their lists together after each post. Everyone follows the same eight writers.',
	),
	page(
		'Eight people at once',
		'The database still handles each lookup in 10 ms in this test. Even if Jo’s own list needs only 80 ms of database work, how long will the last reader wait behind seven others?',
	),
	{
		...page(
			'A promise to readers',
			'At least 95% of visits must return the current list within 200 ms. Rae has lifted the write budget, but every background update must finish within [[500 ms]] of publication.',
			'Readers arrive 600 ms after each story. Check [[Longest visit]] to see who waited.',
		),
		example: { headers: ['Visitors', 'Writer lookups'], rows: [['1', '8'], ['8', '64']],
				decision: 'At 10 ms per lookup, can the last visitor get a current list in time?' },
		action: 'Measure the rush',
	},
];
function lesson(opening: StoryPage[], prepare: boolean): GuidedScript {
	const value = prepare ? 'Prepare on publish' : 'Build on read';
	const intro = [
		compare,
		{
			...page(
				prepare ? 'Pay once for each follower' : 'Spend work on visitors',
				prepare
					? 'Eight readers each need eight writer lookups. A prepared list cuts those 64 lookups to eight. Each of the 16 updates takes 20 ms in the worker. Can it finish before the crowd arrives?'
					: 'Three posts for 16 followers each would mean 48 writes. With only one visit after each post, try making those visitors wait for eight lookups instead.',
			),
			action: 'Try it',
		},
	];
	return {
		opening,
		lesson: [...opening, ...intro],
		guideInspector: true,
		explainSuccess: true,
		objectives: [
			{
				id: 'baseline',
				title: 'Measure the existing list',
				detail: 'Select [[Measure]]. Compare list writes and lookups per visit.',
				cue: { kind: 'measure' },
				done: (c) => !!c.measured || c.passed,
			},
			{
				id: 'mode',
				title: 'Change when lists are built',
				detail:
					'Choose [[' +
					value +
					']] on Node.js to reduce ' +
					(prepare ? 'lookups at breakfast.' : 'unnecessary writes.'),
				intro,
				cue: { kind: 'inspect', station: app, point: 'policy:feedMode', choice: value },
				done: (c) => c.passed || (app(c.board)?.settings.feedMode ?? 'Build on read') === value,
			},
			{
				id: 'measure',
				title: 'Check the trade-off',
				detail: 'Close Node.js and select [[Measure]]. Compare the cost to the worker and to the last reader.',
				cue: { kind: 'measure' },
				done: (c) => c.passed,
			},
		],
		complete: prepare ? 'Breakfast readers got their lists in time.' : 'Jo found Ada’s latest story.',
		debrief: ({ metrics: m }) =>
			prepare
				? 'Readers needed just ' +
					m['Lookups per visit'] +
					' lookup per visit. The worker made ' +
					m['List writes'] +
					' list writes and took up to ' +
					m['Longest update (ms)'] +
					' ms to catch up. During that gap, an earlier visitor could have missed the new story.'
				: 'Jo’s visit took ' +
					m['Longest visit (ms)'] +
					' ms. Looking up each writer separately kept the page current with zero extra list writes. What happens if a whole group of readers arrives together?',
		takeaways: prepare
			? [
					{
						subtitle: 'Two views of the same news',
						paragraphs: [
							'A [[materialized read model]] stores an answer ahead of time. Here the worker builds a list of IDs from the original stories. When updates stop, the lists eventually catch up. This is [[eventual consistency]].',
							'Separating the model used to change data from the model used to read it is called [[CQRS]], or Command Query Responsibility Segregation. Both can live in one database.',
							'What happens to the queue if one writer suddenly has a huge following?',
						],
					},
				]
			: undefined,
	};
}
export const guided: Record<string, GuidedScript> = {
	'assemble-list': lesson(first, false),
	'prepare-list': lesson(second, true),
};
const hybrid: StoryPage = {
	...page(
		'Do all writers need the same policy?',
		'Node.js can use [[Hybrid]]. It prepares lists for writers up to a chosen follower count and fetches larger writers’ posts when a reader visits. It merges both sets, newest first.',
	),
	diagram: diagram.diagram && {
		...diagram.diagram,
		routes: [
			{ label: 'Small audience', path: ['app', 'q', 'w', 'db'], labels: { db: 'List IDs' } },
			{ label: 'Large audience', path: ['app', 'db'], labels: { db: 'Live posts' } },
		],
	},
	code: {
		caption: 'One visit · example IDs',
		text: 'prepared = [10, 7]\nlive = [9, 8]\nmerged = [10, 9, 8, 7]',
		takeaway:
			'A lower cutoff saves deliveries but adds live lookups. A higher one shortens the read path but risks a backlog.',
	},
};
const finding = ({ metrics: m }: Parameters<CampaignScript['finding']>[0]) =>
	m['Longest visit (ms)'] > 200
		? 'Check how many lookups each visitor needs. The last reader waits for earlier queries too.'
		: m['Peak queue'] > 0
			? 'Compare the queue peak and the number of list writes with each writer’s audience. Which publication made the line grow?'
			: 'Check both the direct query path and the worker’s route to PostgreSQL.';
export const campaigns: Record<string, CampaignScript> = {
	'delivery-backlog': campaign({
		title: 'A famous guest columnist',
		scene:
			'You run the subscriber feed at Moonrise News. Rae has invited astronaut Kit to write about life in orbit. Readers who follow Kit expect to see each dispatch alongside their local stories.',
		path: 'Node.js saves each story and queues one job per follower. Celery adds the story ID to each reading list. Kit has 256 followers in this test, Ada has 16. Kit posts twice with one local story in between.',
		context: {
			title: 'Most subscribers are asleep',
			paragraphs: [
				'One reader checks after each post and follows both writers. Prepare on publish saves that reader work but ties up the worker for 20 ms per entry. Build on read fetches both writers at each visit and skips deliveries.',
			],
		},
		dataExample: hybrid,
		promise:
			'Return current lists within 200 ms for at least 95% of visits. Leave zero updates pending and spend at most 10 list writes tonight.',
		compare: ['A second slot can halve the time to drain a queue. Does it reduce the amount of work?'],
		trial: {
			tool: 'worker',
			field: 'feedSlots',
			value: '2',
			instruction: 'Set Celery to [[2]] delivery slots. Compare pending updates with list writes.',
		},
		question: 'How much of tonight’s work is useful if only one person visits after each story?',
		success:
			'Each visitor could afford to wait for two lookups. The team avoided writing hundreds of entries while the readers slept.',
		finding,
	}),
	'mixed-audience': campaign({
		title: 'Kit returns to Earth',
		scene:
			'You run the Moonrise News feed. Looking up two writers per visit worked overnight. Now eight readers follow Kit and eight local writers each. They all refresh together as Kit lands.',
		path: 'Two local stories surround Kit’s landing report. Each local writer has 16 followers and Kit has 256. Readers visit 600 ms after each post. Each lookup takes 10 ms on one shared query lane.',
		dataExample: hybrid,
		promise:
			'Return current lists within 200 ms for at least 95% of visits. Spend at most 40 list writes. Finish every update within 500 ms of publication.',
		compare: [
			'Build on read spends nothing on list writes. Prepare on publish needs only one lookup per reader. In Hybrid, every writer above the cutoff adds a lookup to each follower’s visit.',
		],
		question: 'Where can the team afford to prepare lists? Which stories can readers fetch themselves?',
		success:
			'The two local posts cost 32 list entries. Fetching Kit’s latest dispatch during each visit cost one extra lookup and kept the delivery queue short.',
		finding,
	}),
};
export const summaries: Record<string, readonly string[]> = {
	'reading-list': [
		'Building a feed when someone visits saved writes during the trial. At breakfast, the same work repeated for every reader.',
		'Preparing a list of IDs moved work to publication. The worker needed time to catch up, so the team had to measure both page speed and freshness.',
	],
	celebrity: [
		'A writer with many followers can create a long delivery queue with a single post. More workers reduce the wait but still have to make every write.',
		'The team prepared local stories and merged Kit’s posts at read time. A different audience could change which writers justify that extra work.',
	],
};
