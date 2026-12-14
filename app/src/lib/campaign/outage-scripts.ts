// App outages (Junior): a second app behind NGINX so one can go offline, then sizing the database and the
// survivors for a bigger crowd. Written to the quality bar in docs/game/curriculum.md.
import type { Installation, Installed, Tool } from './equipment';
import type { GuideContext, GuidedScript, StoryPage } from './guided-scripts';

const backToBoard = 'Back to the board';
const budget = 60;
const tools = (board: Installation, tool: Tool) => board.nodes.filter(node => node.tool === tool);
const linked = (board: Installation, from: Installed, to: Installed) => board.links.some(([a, b]) => a === from.id && b === to.id);
const fromGateway = (board: Installation, app: Installed) => tools(board, 'gateway').some(gateway => linked(board, gateway, app));
const toDatabase = (board: Installation, app: Installed) => tools(board, 'db').some(db => linked(board, app, db));
/** Apps NGINX can send a fan to and that can read the seat map. */
const serving = (board: Installation) => tools(board, 'app').filter(app => fromGateway(board, app) && toDatabase(board, app));
const spare = (board: Installation) => tools(board, 'app').find(app => app.id !== tools(board, 'app')[0]?.id);
const database = (board: Installation) => tools(board, 'db')[0];
const databaseLevel = (board: Installation) => database(board)?.level ?? 0;
/** Capacity left after the largest serving app goes offline, in 1× app units. */
const survivorCapacity = (board: Installation) => {
	const levels = serving(board).map(app => app.level);
	return levels.reduce((sum, level) => sum + level, 0) - Math.max(0, ...levels);
};
/** Two 1× apps' worth must survive the loss of any one app to serve 120 lookups per second. */
const survivorsReady = (board: Installation) => survivorCapacity(board) >= 2;
const measured = (metric: string) => (context: GuideContext) => context.metrics[metric] !== undefined;

const opening: StoryPage[] = [
	{
		title: 'The night before tickets go on sale',
		paragraphs: [
			'You run the website for Nova Box Office, a concert ticket seller. Fans are checking the seat map tonight so they can pick a section before sales open tomorrow.',
			'When a fan opens the map, NGINX forwards the request to a single Node.js app. The app looks up the seats in PostgreSQL. It can easily handle tonight’s 32 requests per second.',
		],
		action: 'Next',
	},
	{
		title: 'Who serves seat maps during maintenance?',
		paragraphs: [
			'Tonight the team has to restart Node.js to install a security update. While it restarts, NGINX has nowhere to send fans, even though PostgreSQL is still running.',
			'Your job is to give requests another working path if an app goes offline. This extra capacity to handle a failure is called [[redundancy]].',
		],
		action: 'Next',
	},
	{
		title: 'Keep the map available',
		paragraphs: [
			'[[Measure]] shows one outage on the board. Behind the scenes it also tests every other app going offline one at a time.',
			'In every test, at least 90% of seat maps must arrive within 200 ms. Meet that target during the outage itself and across the whole run.',
		],
		action: "See an example",
	},
	{
		title: "One app goes offline",
		paragraphs: [],
		about: { title: 'About NGINX', paragraphs: ['NGINX distributes traffic among upstream app servers. During the simulated outage it immediately skips the unavailable app. Real detection can take time.'] },
		example: {
			headers: ["Deployment", "Apps still serving", "Requests per second per survivor"],
			rows: [
				["One larger app", "0", "No service"],
				["Two smaller apps", "1", "32"],
			],
			decision: "Scaling up adds capacity to one app. Scaling out adds another instance. Which removes the single point of failure? Trace a surviving route from NGINX through Node.js to PostgreSQL.",
		},
		action: 'What does NGINX do here?',
	},
	{
		title: 'NGINX as a load balancer',
		paragraphs: [
			'In Public market, NGINX decided which requests to let through. Here it can spread requests across several apps. That’s [[load balancing]].',
			'NGINX keeps a list of app servers that can answer a request, called its upstreams. Here it routes requests to the remaining apps immediately during an outage. In production, failure detection and retries depend on the NGINX configuration.',
			'Right now that list has a single entry.',
		],
		action: 'Take a look',
	},
];

const rehearsal: StoryPage = {
	title: 'Measure the outage',
	paragraphs: [
		'Measure replays the evening once for each Node.js app on the board. In each test, that app goes offline part way through while fans keep opening the seat map.',
		'Every test has to pass: at least 90% of fans get the seat map within 200 ms, during the outage and across the whole run.',
	],
	action: 'Back to the board',
};

const singlePoint: StoryPage[] = [
	{
		title: 'Nobody left to answer',
		paragraphs: [
			'The moment Node.js went offline, every fan got an error. NGINX had nowhere else to send them.',
			'Node.js is a single point of failure: one part whose loss takes the whole service down with it. NGINX and PostgreSQL are single points too, but tonight’s maintenance is on the app, so start there.',
		],
		action: 'What are my options?',
	},
	{
		title: 'Scale up or scale out',
		paragraphs: ['There are two ways to give a service more room, and they behave very differently when something breaks.'],
		lists: [
			{
				heading: 'Scale up: a bigger machine',
				tone: 'bad',
				items: [
					'Simple. Nothing about the design changes',
					'But it is still one machine. When it goes offline, all of its capacity goes with it',
				],
			},
			{
				heading: 'Scale out: more copies of the app',
				tone: 'good',
				items: [
					'Run a second Node.js and add it to NGINX’s list. If one goes offline, the other keeps answering',
					'You can keep adding copies as the crowd grows',
				],
			},
			{
				heading: 'What scale out asks of you',
				items: [
					'Another machine to pay for and keep patched',
					'Each copy can answer any fan because PostgreSQL holds the seat data. The app needs no memory of earlier visits. It’s [[stateless]]',
					'Each copy needs its own cable to PostgreSQL',
				],
			},
		],
		action: 'Add a second app',
	},
];

function coachOutage({ board }: GuideContext): StoryPage[] | undefined {
	const apps = tools(board, 'app');
	if (apps.length < 2) return [{
		title: 'Not quite: still a single app',
		paragraphs: ['When Node.js went offline, NGINX had nowhere else to send fans. Build a second Node.js and wire NGINX to it.'],
		action: backToBoard,
	}];
	const unlisted = apps.find(app => !fromGateway(board, app));
	if (unlisted) return [{
		title: 'Not quite: NGINX does not know the new app',
		paragraphs: ['NGINX only sends requests to apps on its list. Open NGINX and connect its output to the new Node.js.'],
		action: backToBoard,
	}];
	const unread = apps.find(app => !toDatabase(board, app));
	if (unread) return [{
		title: 'Not quite: the new app cannot read the seats',
		paragraphs: [
			'NGINX sent fans to the new Node.js, but it has no cable to PostgreSQL, so it could not look up the free seats.',
			'Open the new Node.js and connect its output to PostgreSQL.',
		],
		action: backToBoard,
	}];
}

const loadTest: StoryPage = {
	title: 'The load test',
	paragraphs: [
		'Last week the team replayed 120 lookups per second against the box office. PostgreSQL fell behind and its queue filled up.',
		'Every app looks up seats in the same database. A third app could share the work of building pages, but PostgreSQL would still have to handle 120 lookups per second.',
		'A connection pool like PgBouncer helped in Catalog launch by limiting competition for connections. Here the database needs more time to process each batch than it has before the next one arrives. Check its [[Capacity]] before testing the apps.',
	],
	action: 'Check PostgreSQL',
};

const salesOpening: StoryPage[] = [
	{
		title: "Can the remaining apps handle the sale?",
		paragraphs: [
			"Tickets go on sale at Nova Box Office this morning. Fans who browsed the map last night are back to pick their seats. Traffic jumps from 32 to 120 map requests per second.",
			"NGINX can send fans to another Node.js app during an outage. But can the apps still running serve the entire crowd?",
		],
		action: 'Next',
	},
	{
		title: 'The opening rush',
		paragraphs: [
			"Stay within $60/hr. Measure shows one outage and tests each app offline in turn. In every test, at least 90% of seat maps must arrive within 200 ms both during the outage and across the whole run.",
		],
		action: "See an example",
	},
	{
		title: "Evenly distributed traffic at 120 requests/s",
		paragraphs: [],
		example: {
			headers: ["Apps installed", "Normal load per app", "Load per app after one failure"],
			rows: [
				["2", "60/s", "120/s"],
				["3", "40/s", "60/s"],
			],
			decision: "The surviving apps share the load, but every lookup still reaches PostgreSQL. Check database capacity first. Then compare adding instances with increasing each app’s capacity. Which failure leaves the least capacity?",
		},
		action: 'Anything else?',
	},
	loadTest,
];

const salesRehearsal: StoryPage = {
	title: 'Measure the sale',
	paragraphs: ['PostgreSQL is ready. Measure replays opening sales at 120 lookups per second and takes each Node.js offline in turn.'],
	action: 'Back to the board',
};

const survivor: StoryPage[] = [
	{
		title: 'The survivor gets everything',
		paragraphs: [
			'PostgreSQL keeps up. But when one Node.js goes offline, NGINX sends all 120 lookups per second to the other one. That is twice its usual share, and fans wait in its queue.',
			'Sharing the work between apps is not enough. The apps that are left after a failure have to carry the whole crowd on their own. If N copies are enough for the whole crowd, running one extra is called [[N+1 redundancy]].',
		],
		action: 'How do I size them?',
	},
	{
		title: 'Make room for the survivors',
		paragraphs: ['Whichever app goes offline, the rest need about two 1× apps’ worth of capacity between them.'],
		lists: [
			{
				heading: 'Add a third Node.js',
				tone: 'good',
				items: [
					'With three apps, the two survivors share the crowd: 60 lookups per second each',
					'Cheapest here: $8/hr more, $52 in total',
					'Wire it like the second: NGINX → Node.js → PostgreSQL',
				],
			},
			{
				heading: 'Scale up both apps to 2×',
				items: [
					'One 2× survivor can carry the whole crowd alone. $16/hr more, which lands exactly on the $60 budget',
					'Upgrade both, not one. Either one could be the app that goes offline',
				],
			},
			{
				heading: 'The catch',
				tone: 'bad',
				items: [
					'Most of the day, that spare capacity sits idle. It is what you pay for staying online',
				],
			},
		],
		action: 'Make room',
	},
];

function coachSurvivors({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const lease = metrics['Installed lease ($/hr)'] ?? 0;
	const unwired = tools(board, 'app').find(app => !fromGateway(board, app) || !toDatabase(board, app));
	if (unwired) return [{
		title: 'Not quite: an app is not wired in',
		paragraphs: [
			'One Node.js is missing a cable, so it cannot take its share of the crowd.',
			'Every app needs a cable from NGINX and a cable to PostgreSQL. Open it and check its connections.',
		],
		action: backToBoard,
	}];
	if (databaseLevel(board) < 2) return [{ ...loadTest, title: 'Not quite: PostgreSQL ran out of capacity', action: backToBoard,
		paragraphs: [...loadTest.paragraphs.slice(1), 'Open PostgreSQL and set Capacity to 2×.'] }];
	if (!survivorsReady(board)) {
		const levels = serving(board).map(app => app.level);
		return [{
			...survivor[0],
			title: 'Not quite: the survivor gets everything',
			paragraphs: levels.length === 2 && Math.max(...levels) >= 2
				? [
					'One Node.js is at 2×, the other at 1×. When the bigger one goes offline, the 1× app gets the whole crowd and falls behind.',
					'Any app could be the one that fails. Scale up both, or add a third Node.js instead.',
				]
				: survivor[0].paragraphs,
			action: backToBoard,
		}];
	}
	if (lease > budget) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'Every outage test passed, but the installation costs $' + lease + '/hr against a $' + budget + '/hr limit.',
			'You only need PostgreSQL at 2× plus room for the survivors. A third 1× Node.js is the cheapest way to get that room.',
		],
		action: backToBoard,
	}];
}

export const outageScripts: Readonly<Record<string, GuidedScript>> = {
	'lose-an-app': {
		guideInspector: true, explainSuccess: true,
		opening,
		lesson: [...opening, rehearsal, ...singlePoint],
		complete: 'Either app can go offline now. Select Next goal in the result: ticket sales are about to open.',
		coach: coachOutage,
		debrief: ({ board }) => serving(board).length > 2
			? 'With ' + serving(board).length + ' apps, NGINX always has somewhere to send fans. Each extra app also adds to the bill, so teams usually run just enough copies to cover one loss.'
			: 'When either Node.js goes offline, NGINX sends fans to the other one. Both apps can read the same seats from PostgreSQL, so fans can still open the map during maintenance.',
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Follow a seat-map request from the Public fiber through NGINX and Node.js to PostgreSQL.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Measure the outage',
				detail: 'Select Measure. Node.js goes offline part way through while fans keep opening the seat map.',
				done: measured('Qualified fault cases (%)'),
				cue: { kind: 'measure' },
				intro: [rehearsal],
			},
			{
				id: 'add-app',
				title: 'Build a second Node.js',
				detail: 'Open Build and place another Node.js on the floor.',
				done: ({ board }) => tools(board, 'app').length > 1,
				cue: { kind: 'build', tool: 'app' },
				intro: singlePoint,
			},
			{
				id: 'gateway-to-app',
				title: 'Add it to NGINX’s list',
				detail: 'Open NGINX and connect its output to the new Node.js, so NGINX can send fans there.',
				done: ({ board }) => tools(board, 'app').length > 1 && tools(board, 'app').every(app => fromGateway(board, app)),
				cue: { kind: 'inspect', station: board => tools(board, 'gateway')[0], point: 'destination' },
			},
			{
				id: 'app-to-db',
				title: 'Connect it to PostgreSQL',
				detail: 'Open the new Node.js and connect its output to PostgreSQL, so it can look up the free seats.',
				done: ({ board }) => serving(board).length > 1 && tools(board, 'app').every(app => toDatabase(board, app)),
				cue: { kind: 'inspect', station: board => tools(board, 'app').find(app => !toDatabase(board, app)) ?? spare(board), point: 'destination' },
			},
			{
				id: 'measure',
				title: 'Measure again',
				detail: 'Select Measure. Each Node.js goes offline in turn, and every test must keep 90% of fans under 200 ms.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'survivor-capacity': {
		opening: salesOpening,
		lesson: [...salesOpening, salesRehearsal, ...survivor],
		complete: 'The box office survives any one app going offline at full crowd, within budget. Head back to Scenarios for your next job.',
		coach: coachSurvivors,
		debrief: ({ board, metrics }) => {
			const lease = metrics['Installed lease ($/hr)'];
			const bill = lease === undefined ? '' : ' The installation costs $' + lease + '/hr.';
			return serving(board).length > 2
				? 'PostgreSQL has room for the full crowd, and when any app goes offline, the others share its load.' + bill + ' Scaling out the apps and scaling up the database is a very common pairing.'
				: 'PostgreSQL has room for the full crowd, and either 2× app can carry it alone.' + bill + ' Most of the day, half of that app capacity waits for a failure. A third 1× app would cover the same loss for less.';
		},
		objectives: [
			{
				id: 'scale-database',
				title: 'Scale up PostgreSQL',
				detail: 'Open PostgreSQL and raise Capacity to 2×, as the load test showed. It adds $12/hr to the bill.',
				done: ({ board }) => databaseLevel(board) >= 2,
				cue: { kind: 'inspect', station: database, point: 'policy:$level' },
			},
			{
				id: 'rehearse',
				title: 'Measure the sale',
				detail: 'Select Measure to replay opening sales at 120 lookups per second, with each Node.js offline in turn.',
				done: ({ measured }) => !!measured && databaseLevel(measured) >= 2,
				cue: { kind: 'measure' },
				intro: [salesRehearsal],
			},
			{
				id: 'survivors',
				title: 'Make room for the survivors',
				detail: 'Build a third Node.js and wire it from NGINX to PostgreSQL. Or open each Node.js and raise Capacity to 2×.',
				done: ({ board }) => survivorsReady(board),
				cue: {
					kind: 'inspect', point: 'policy:$level',
					station: board => serving(board).find(app => app.level < 2) ?? tools(board, 'app')[0],
				},
				intro: survivor,
			},
			{
				id: 'measure',
				title: 'Measure the sale',
				detail: 'Select Measure. Every outage test must keep 90% of fans under 200 ms, for at most $60/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
