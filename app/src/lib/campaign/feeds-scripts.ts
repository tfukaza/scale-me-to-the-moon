import type { GuidedScript, StoryPage } from './guided-scripts';
import type { CampaignScript } from './campaign-scripts';
import { campaign } from './campaign-brief';
import type { Installation } from './equipment';

const page = (title: string, ...paragraphs: string[]): StoryPage => ({ title, paragraphs, action: 'Next' });
const app = (board: Installation) => board.nodes.find((n) => n.tool === 'app');
const diagram: StoryPage = {
	...page(
		'Follow story 9 through the queue',
		'With [[Prepare on publish]], Node.js saves Ada’s photos as story 9. It looks up her followers and sends one job per follower to the RabbitMQ queue.',
		'The Celery worker takes one job at a time and adds story 9 to that reader’s list in PostgreSQL. Switch to Read to see the shorter trip Jo makes later.',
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
const first: StoryPage[] = [
	page(
		'Jo missed Ada’s report',
		'You’re the backend engineer at Moonrise News, a local newspaper. By the time Jo got home yesterday, election coverage had pushed Ada’s eclipse report off the front page.',
		'Jo reads Ada’s column every week. Rae, your editor, wants to give subscribers a personal front page, or [[feed]], so they can keep up with their favorite writers.',
	),
	page(
		'How will Jo get the photos?',
		'Jo follows eight writers. Her feed should show their ten newest stories, newest first. Today Ada is publishing eclipse photos. Jo is one of 16 people who follow her.',
		'Should we update all 16 reading lists as soon as Ada publishes? Or wait until someone opens the site?',
	),
	page(
		'One story, three ways to deliver it',
		'[[Fan-out]] means one action branches into many. On a [[write]], Ada publishes once and we update every follower’s list. On a [[read]], Jo visits once and we gather stories from every writer she follows.',
		'We’ll test both. A third approach, [[Hybrid]], prepares some writers’ stories and fetches others when Jo visits. You’ll try that in the Junior Campaign “Moonrise Feed · Part 2 — The celebrity problem”.',
	),
	diagram,
	{
		...page(
			'Fan-out on write',
			'The article stays in the posts table. Each [[list write]] adds just a story number to a separate table in the same database.',
		),
		tables: {
			items: [{
				caption: 'Reading lists · 2 of 16 new entries',
				headers: ['Reader', 'Story ID'],
				rows: [['Jo', '9'], ['Bo', '9']],
			}],
			takeaway: 'One lookup gets Jo’s list of IDs. But she can miss story 9 if her job is still waiting. And we update Bo’s list even if he never visits.',
		},
		about: {
			title: 'How does the site know who follows Ada?',
			paragraphs: [
				'A follows table pairs each reader with each writer they follow. Looking up Ada gives us 16 readers. Looking up Jo gives us eight writers.',
			],
		},
	},
	page(
		'Fan-out on read',
		'With [[Build on read]], we save story 9 once and skip the queue. When Jo visits, Node.js asks PostgreSQL for Ada’s recent stories and does the same for Jo’s seven other writers. It merges the results and keeps the newest ten.',
		'Jo can see story 9 as soon as it’s saved. We do no work for Bo unless he visits. But if he follows the same writers and opens the site, we repeat all eight lookups.',
	),
	{
		...page(
			'A quiet preview',
			'The team has wired both routes and selected [[Prepare on publish]]. Three writers publish one story each. Only Jo opens her feed after each publication.',
			'Rae wants at least 95% of visits to show the right stories in the right order within [[200 ms]]. She can afford only [[10 list writes]] across the preview. Saving the original stories doesn’t count.',
		),
		example: {
			headers: ['For each story', 'People'],
			rows: [['Followers', '16'], ['Visitors', '1']],
			decision: 'Will the worker do less work because only Jo shows up?',
		},
		action: 'Test the preview',
	},
];
const second: StoryPage[] = [
	page(
		'The breakfast crowd',
		'At Moonrise News, [[Build on read]] worked when Jo had the database to herself. Now Rae puts a link to the feed in the breakfast newsletter.',
		'Replay the same three stories. This time eight readers open their feeds together 600 ms after each publication. They all follow the same eight writers.',
	),
	{
		...page(
			'What if Jo is last in line?',
			'Rae still wants at least 95% of visits to show a current list within [[200 ms]]. She’s lifted the write budget, but any list updates must finish within [[500 ms]] of publication.',
			'In this test the database handles one lookup at a time. Each takes 10 ms, including its share of the merge.',
		),
		example: {
			headers: ['Readers', 'Lookups on demand'],
			rows: [['1', '8'], ['8', '64']],
			decision: 'Can the last reader get a current list in time?',
		},
		action: 'Test the rush',
	},
];
function lesson(opening: StoryPage[], prepare: boolean): GuidedScript {
	const value = prepare ? 'Prepare on publish' : 'Build on read';
	const intro: StoryPage[] = [{
		...page(
			prepare ? 'Where did Jo’s time go?' : 'Who used those entries?',
			prepare
				? 'With [[Build on read]], seven readers ahead of Jo need 56 lookups before her eight. That’s 640 ms of database work. Most of Jo’s wait comes from other people’s requests.'
				: 'With [[Prepare on publish]], three stories times 16 followers means 48 list writes. Only Jo visited. The worker spent 45 of those writes on readers who never opened the site.',
			prepare
				? 'Preparing lists cuts the group’s 64 lookups to eight. Each of the 16 updates takes 20 ms of worker time. Can the worker finish within 500 ms?'
				: '[[Build on read]] skips all 48 writes. Each lookup takes 10 ms in this test. Can Jo afford eight of them plus travel time within 200 ms?',
		),
		action: 'Try it',
	}];
	return {
		opening,
		lesson: [...opening, ...intro, ...(prepare ? [page(
			'Further reading · CQRS',
			'The worker builds a list shaped for reading, while writers publish to the original stories table. A broader design pattern called [[CQRS]] separates the model used to change data from the model used to answer queries.',
			'CQRS stands for Command Query Responsibility Segregation. Both models can use the same database.',
		)] : [])],
		guideInspector: true,
		explainSuccess: true,
		objectives: [
			{
				id: 'baseline',
				title: 'Measure the existing list',
				detail: prepare
					? 'Select [[Measure]]. Check [[Longest visit]] against the 200 ms deadline.'
					: 'Select [[Measure]]. Compare [[List writes]] with Rae’s budget of 10.',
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
				detail: prepare
					? 'Close Node.js and select [[Measure]]. Check [[Longest update]] and [[Longest visit]].'
					: 'Close Node.js and select [[Measure]]. Check [[List writes]] and [[Longest visit]].',
				cue: { kind: 'measure' },
				done: (c) => c.passed,
			},
		],
		complete: prepare ? 'Breakfast readers got their lists in time.' : 'Jo found Ada’s latest story.',
		debrief: ({ metrics: m }) =>
			prepare
				? 'The worker made ' + m['List writes'] + ' list writes. The last update finished ' +
					m['Longest update (ms)'] + ' ms after publication, before readers arrived at 600 ms. Each reader needed just ' +
					m['Lookups per visit'] + ' lookup. Even the slowest visit took only ' + m['Longest visit (ms)'] + ' ms.'
				: 'Jo found Ada’s photos with ' + m['Lookups per visit'] + ' lookups per visit and ' +
					m['List writes'] + ' extra list writes. Her longest visit took ' + m['Longest visit (ms)'] +
					' ms. She could afford to look up each writer because she had the database to herself.',
		takeaways: prepare
			? [
					{
						subtitle: 'Fast and fresh are different promises',
						paragraphs: [
							'Jo’s prepared list is a [[materialized view]], a saved answer to “What’s new from my writers?” The worker keeps it in the same database as the stories.',
							'If Jo visits just after Ada publishes, the database can return her list immediately and still leave out story 9. Once the worker catches up, the story appears. That’s [[eventual consistency]].',
						],
					},
					{
						subtitle: 'When one story becomes a million writes',
						paragraphs: [
							'Imagine Rae hires a columnist with a million followers. One story now triggers a million list updates. This multiplication of work is called [[write amplification]].',
							'The columnist can finish publishing while the worker is still busy. If Ada publishes next, her 16 jobs could wait behind a million others. Even Jo could miss the photos again.',
						],
					},
					{
						subtitle: 'Does everyone need a delivery?',
						paragraphs: [
							'More workers could clear the queue sooner. They’d still have a million entries to write.',
							'A [[hybrid feed]] could prepare Ada’s stories as usual and fetch the celebrity’s posts only when a fan visits. That saves writes but adds work to each fan’s visit.',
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
const finding = ({ metrics: m }: Parameters<CampaignScript['finding']>[0]) => {
	if (m['Pending updates'] || m['Longest update (ms)'] > 500)
		return 'Which writer filled the queue? Compare the number of followers with the jobs waiting after publication.';
	if (m['Missing stories']) return m['Cache hits']
		? 'Compare expected and shown IDs after Kit publishes. Check whether a saved copy still contains the previous dispatch and whether every writer has a read path.'
		: 'Some IDs are missing. For each writer, trace how their latest story reaches Jo after publication. Is the app reading a source that has it?';
	if (m['Duplicate IDs']) return 'The same IDs arrived from multiple sources. The app removes duplicates, but you still pay for those lookups.';
	if (m['Longest visit (ms)'] > 200)
		return 'Check database lookups during the first rush. The last reader waits behind seven others, even if later refreshes are fast.';
	return 'Compare list writes with the number of subscribers who actually visited.';
};
export const campaigns: Record<string, CampaignScript> = {
	'delivery-backlog': campaign({
		title: 'A guest column from orbit',
		scene: 'You run the subscriber feed at Moonrise News. Jo follows Ada for local astronomy news. Tonight she also follows Kit, an astronaut sending dispatches from orbit. Rae wants both columns on Jo’s usual page, newest first.',
		path: 'The breakfast design prepares a list for everyone. Node.js saves Kit’s story in PostgreSQL and sends 256 jobs through RabbitMQ. Celery adds one story ID to one list every 20 ms. What happens when Ada’s 16 deliveries get in line behind Kit’s?',
		context: {
			title: 'Most subscribers are asleep',
			paragraphs: [
				'Kit posts twice with Ada’s story in between. Only Jo checks after each post.',
				'Node.js controls delivery and reading separately. It can read Jo’s prepared list and query individual writers’ recent posts. It merges the results by date, keeping each story once. A writer left out of both sources disappears from Jo’s page.',
			],
		},
		promise: 'Return current lists within 200 ms for at least 95% of visits. Leave zero updates pending and spend at most 10 list writes tonight.',
		compare: ['What if we stop sending deliveries but keep reading the same table? Compare expected and shown story IDs.'],
		trial: {
			tool: 'app', field: 'deliveryMax', value: 'Never',
			instruction: 'Set [[Queue follower updates]] to [[Never]] on Node.js. Leave the read path alone for this experiment.',
		},
		question: 'The stories are still in PostgreSQL. Where can Jo find both columns without paying for deliveries to sleeping readers?',
		success: 'With just two writers and one visitor at a time, Jo could afford to fetch both columns on demand. Nobody had to prepare hundreds of unused entries.',
		finding,
	}),
	'mixed-audience': campaign({
		title: 'Kit returns to Earth',
		scene: 'Looking up two writers per visit worked overnight at Moonrise News. Now Rae links to the feed as Kit lands. Eight readers each follow Kit and eight local writers.',
		path: 'Two local stories surround Kit’s landing report. Each local writer has 16 followers and Kit has 256. All eight readers arrive 600 ms after each story and refresh together 900 ms later.',
		context: {
			title: 'Who waits for the database?',
			paragraphs: [
				'Fetching nine writers for eight readers takes 72 lookups. The database handles one every 10 ms. Reading a prepared list takes one lookup per visitor, but preparing it costs 20 ms per follower.',
				'Node.js merges the sources you enable. Check the IDs as well as the time. A fast page can still miss Kit’s landing.',
			],
		},
		dataExample: {
			...page('Can readers share a lookup?', 'Optionally connect Node.js to Redis. Direct writer queries check it first. On a miss, Node.js fetches the IDs from PostgreSQL and saves a copy. Readers arriving together can all miss before it fills.'),
			code: { caption: 'One shared key per writer', text: 'author:kit → [9]', takeaway: 'After Kit publishes story 11, a hit on this old copy hides the landing. Check the lifetime and On edit policy.' },
		},
		promise: 'Return current lists within 200 ms for at least 95% of visits. Spend at most 40 list writes and finish every update within 500 ms of publication.',
		compare: ['Which work can you afford to repeat for each follower? Which can you afford to repeat for each visitor?'],
		question: 'Can Jo see every writer’s latest story in time?',
		success: 'You built a hybrid feed. Two local stories cost 32 list writes. Fetching Kit’s recent posts when readers arrived saved 256 deliveries while keeping each visit within budget.',
		finding,
	}),
};
export const summaries: Record<string, readonly string[]> = {
	'reading-list': [
		'Count both sides of the feed. How many lists would each publication update? How many writers would each visitor need to look up?',
		'Jo’s quiet preview favored building on read. The breakfast rush favored preparing lists. In the Junior Campaign “Moonrise Feed · Part 2 — The celebrity problem”, you’ll try mixing both when a famous writer’s fans arrive together.',
	],
	celebrity: [
		'Your hybrid feed prepared local stories for each reader and fetched Kit’s posts on each visit. That kept one popular writer from flooding the delivery queue.',
		'Redis can save repeated lookups for the same writer. Always check the first visit after publication as well as later refreshes. Fast replies can still carry old news.',
	],
};
