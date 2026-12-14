import type { GuidedScript, StoryPage, ScriptedObjective } from './guided-scripts';
import type { Installation, Tool } from './equipment';

const installed = 'NGINX routes requests to Node.js. PgBouncer provides ten shared database connections. ';
const priceChange: StoryPage[] = [
	{
		title: 'The tent just got cheaper',
		paragraphs: [
			'Suppose Jo opens a tent page and the app saves a copy in Redis. A merchant then halves the price in PostgreSQL.',
			'On the Redis panel, [[On edit]] controls how the app handles that cached copy.',
		],
		code: {
			caption: 'Example prices after an edit',
			text: 'PostgreSQL: item 42 = $50\nRedis: "item:42" = $100',
			takeaway: 'Both apps check the same key. What price will Jo see if she refreshes before the old copy expires?',
		},
		action: 'Next',
	},
	{
		title: 'Leave the copy or delete it?',
		paragraphs: [
			'[[Leave copy (write-around)]] updates only PostgreSQL. The merchant avoids extra cache work, but Jo can still see $100 until the copy expires.',
			'[[Delete copy (invalidate)]] removes the old copy after the database saves $50. The next shopper waits for a fresh lookup, then everyone can share the new price. This is [[cache invalidation]].',
		],
		action: 'Next',
	},
	{
		title: 'What if we update Redis?',
		paragraphs: [
			'[[Update copy (write-through)]] saves the price in both places before confirming the edit. Jo gets $50 without a cache miss, but the merchant waits for both writes.',
			'[[Redis first (write-behind)]] confirms the edit quickly and writes to PostgreSQL later. It needs a cable from Redis to PostgreSQL. Until the write arrives, the merchant can read the old price, and a cache failure can lose the edit.',
		],
		action: 'Back to the board',
	},
];

function change(id: string, tool: Tool, index: number, level: number, title: string, why: string): ScriptedObjective {
	const station = (board: Installation) => board.nodes.filter((n) => n.tool === tool)[index];
	return {
		id,
		title,
		detail: 'Set [[Capacity]] to [[' + level + '×]]. ' + why,
		cue: { kind: 'inspect', station, point: 'policy:$level' },
		done: (c) => c.passed || !station(c.board) || station(c.board).level === level,
	};
}
function incident(
	title: string,
	scene: string,
	promise: string,
	cost: number,
	explanation: string,
	steps: ScriptedObjective[],
	success: string,
	prices = false,
	diagnosis?: StoryPage,
): GuidedScript {
	const opening: StoryPage[] = [
		{ title, paragraphs: [scene], action: 'Next' },
		{
			title: 'The installed system',
			paragraphs: [promise],
			action: 'Next',
		},
		...(diagnosis ? [diagnosis] : []),
		{
			title: 'During all three waves',
			paragraphs: [
				'Serve 95% of pages within 200 ms. Both edits must be visible to their authors. Stay within $' +
					cost +
					'/hr.' +
					(prices ? ' No shopper may receive a stale price.' : ''),
			],
			action: 'Test the design',
		},
	];
	const intro: StoryPage = { title: 'Where is the work?', paragraphs: [explanation], action: 'Try a change' };
	steps[0].intro = [intro];
	return {
		opening,
		guideInspector: true,
		explainSuccess: !!diagnosis,
		lesson: [...opening, intro, ...(prices ? priceChange : [])],
		objectives: [
			{
				id: 'baseline',
				title: 'Locate the delay',
				detail: 'Select [[Measure]]. Compare database activity with the waiting requests at each app.',
				cue: { kind: 'measure' },
				done: (c) => !!c.measured || c.passed,
			},
			...steps,
			{
				id: 'verify',
				title: 'Test the changes',
				detail: 'Select [[Measure]] and check every target.',
				cue: { kind: 'measure' },
				done: (c) => c.passed,
			},
		],
		complete: success,
		debrief: () => success,
		finding: ({ metrics, passed }) =>
			passed
				? undefined
				: metrics['Installed lease ($/hr)'] > cost
					? 'The lease is too high. Which stage has unused capacity?'
					: prices && metrics['Stale public replies'] > 0
						? 'Shoppers received ' + metrics['Stale public replies'] + ' outdated prices. Check On edit.'
						: undefined,
	};
}
export const onCallScripts: Record<string, GuidedScript> = {
	'oncall-alert': incident(
		'The early shift at Pulse Fitness',
		'You’re the engineer on call at Pulse Fitness, a chain of gyms. Members pick a class online before reserving a spot. At 7 a.m. booking opens and Sam can’t get the cycling schedule to load.',
		installed + 'One app faces about 100 page views a second. Instructors are also changing class details and reopening the pages to check their edits.',
		50,
		'On the original board Node.js handles about 88 requests per second. Even at peak, PostgreSQL uses only 73% of its processing capacity. Buying more database capacity leaves the app queue untouched. Another app can share traffic but needs routing. Scaling the existing app costs the same here.',
		[change('app', 'app', 0, 2, 'Give the app room', 'Clear the queue before the next reminder.')],
		'Sam can open the schedule in time to choose a class. The app had been holding work back. A busier database can be a good sign when pages also get faster.',
		false,
		{
			title: 'Is the database keeping up?',
			paragraphs: ['Each database [[core]] can process a query. The queue tells you who’s waiting. Core activity tells you how hard the database is working.'],
			example: {
				headers: ['Example symptom', 'Where to look'],
				rows: [['App queue grows, cores idle', 'Node.js'], ['Queries pile up, cores busy', 'PostgreSQL']],
				decision: 'A service that cannot keep up with arriving work has reached [[saturation]]. Compare the app queue with [[Database cores busy at peak]].',
			},
			action: 'Next',
		},
	),
	'oncall-sale': incident(
		'Saturday at Pulse Fitness',
		'Pulse Fitness is running a half-price Saturday sale. Your team has expanded from one app to three, yet Sam’s cycling schedule is slow again.',
		'All three apps send queries to the same PostgreSQL server. Expect about 160 reads per second across 3,000 classes while instructors edit the schedule.',
		70,
		'Another app would send more work into the same database queue. For $12/hr, what would two extra cores do to the gap between arriving and completed queries?',
		[change('database', 'db', 0, 3, 'Test more database capacity', 'Compare the six-core service with the first run.')],
		'Sam’s schedule loaded promptly. The extra apps could send work faster than four database cores could finish it. More database throughput let the queue drain between bursts.',
		false,
		{
			title: 'A spike or a growing queue?',
			paragraphs: ['[[Throughput]] is how much work finishes each second. A short burst can exceed capacity without causing lasting delays if the queue drains afterward.'],
			code: {
				caption: 'Example · one second with no drops',
				text: 'queries received = 160\nqueries finished = 120\nextra unfinished = 160 - 120 = 40',
				takeaway: 'If that gap persists, even requests from an idle app have to wait. Compare [[Database asked at peak]] with [[Database answered at peak]] and check the page deadline.',
			},
			action: 'Next',
		},

	),
	'wide-surge': { ...incident(
		'Midnight at Lumen Outfitters',
		'You run the online shop at Lumen Outfitters. Jo has her eye on a tent for a camping trip. At midnight the entire catalog goes on sale. Three waves of notifications will bring shoppers to 6,000 different product pages.',
		installed + 'Both apps check Redis first. A shopper looking at hiking boots can’t reuse Jo’s tent page. How much work will reach PostgreSQL?',
		65,
		'[[Locality]] describes how often requests return to the same data. With little reuse, nearly every page still needs PostgreSQL. Shift spare app capacity to storage. Raising the database alone costs $68/hr in total.',
		[
			change('one', 'app', 0, 1, 'Trim the first app', 'Leave funds for database work.'),
			change('two', 'app', 1, 1, 'Trim the second app', 'Two small apps can share this crowd.'),
			change(
				'db',
				'db',
				0,
				2,
				'Expand the database',
				'The catalog has too many different pages for Redis to absorb the rush.',
			),
		],
		'Shoppers could browse on time. They rarely revisited the same products, so PostgreSQL still had to answer most lookups. The extra database capacity kept that queue moving.',
	), explainSuccess: true },
	doorbusters: incident(
		'Twelve deals at Lumen',
		'The midnight sale at Lumen Outfitters brought shoppers to 6,000 pages. This morning the shop promotes just twelve deals, including Jo’s tent. Merchants are still marking prices down as shoppers open the links.',
		'The two smaller apps now face about 200 requests per second. Both look in the same Redis cache before asking PostgreSQL. Can Jo trust the price she sees?',
		70,
		'Redis absorbs repeated lookups, but every reply still crosses an app. Look at the queue that grew while the database was quiet. Which machines still handle every request?',
		[
			change('one', 'app', 0, 2, 'Expand the first app', 'Give it room for more hits.'),
			change('two', 'app', 1, 2, 'Balance the pair', 'Both apps receive traffic.'),
			{
				id: 'check-prices',
				title: 'Check Jo’s price',
				detail: 'Select [[Measure]] before changing Redis. Compare on-time pages with [[Stale public replies]]. Can a page be fast and wrong?',
				cue: { kind: 'measure' },
				done: (c) => c.passed || (c.measured?.nodes.filter(n => n.tool === 'app' && n.level === 2).length ?? 0) >= 2,
			},
			{
				id: 'price',
				title: 'Protect the new price',
				intro: priceChange,
				detail: 'Only two prices change. Lumen can afford two extra lookups. Try [[Delete copy (invalidate)]] under [[On edit]], or use write-through to keep the next read fast.',
				cue: { kind: 'inspect', station: (b) => b.nodes.find((n) => n.tool === 'cache'), point: 'policy:writes' },
				done: (c) =>
					c.passed ||
					c.board.nodes.some(
						(n) =>
							n.tool === 'cache' &&
							['Delete copy (invalidate)', 'Update copy (write-through)'].includes(n.settings.writes),
					),
			},
		],
		'Jo gets the new price. The popular pages save database work without hiding the sale.',
		true,
	),
};
