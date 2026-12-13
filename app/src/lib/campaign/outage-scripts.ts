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
		title: 'Nova Box Office',
		paragraphs: [
			'You are the backend engineer at Nova Box Office, which sells tickets for concerts on the Moon. Before buying, fans open a seat map to see which seats are still free. It gets about 32 lookups per second.',
			'The setup is small. NGINX receives every request from the internet and forwards it to a Node.js app. Node.js looks up the free seats in PostgreSQL and sends the map back.',
			'Tonight Node.js has to go offline for maintenance: a security patch and a restart. Machines also go offline without warning, from a crash, a bad deploy or a lost power supply. Fans should not notice either way.',
		],
		action: 'What does NGINX do here?',
	},
	{
		title: 'NGINX as a load balancer',
		paragraphs: [
			'In the Public market level, NGINX guarded the front door. It has a second common job: load balancing.',
			'NGINX keeps a list of app servers that can answer a request, called its upstreams. It sends each new request to one of them, and when one stops answering it skips that one and uses the others.',
			'Right now that list has a single entry.',
		],
		action: 'Take a look',
	},
];

const rehearsal: StoryPage = {
	title: 'Rehearse the outage',
	paragraphs: [
		'Measure replays the evening once for each Node.js app on the board. In each test, that app goes offline part way through while fans keep opening the seat map.',
		'Every test has to pass: at least 90% of fans get the seat map within 200 ms, during the outage and across the whole run.',
	],
	action: 'Run the rehearsal',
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
					'The app has to be stateless: any copy must be able to answer any request. Here that holds, because the seats live in PostgreSQL, not in the app’s memory',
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
		'Every lookup from every Node.js lands on the same database, so adding apps does not give it any more room. Apps keep no data, so they are easy to copy. The database holds the data, so it is often the first thing to run out.',
		'This is not the problem PgBouncer solved at Orbit Supply. There, too many connections were fighting over a database that had the power to spare, and limiting them let it run at full speed. Here each lookup simply needs processing time, and PostgreSQL does not have enough of it. A pool would only change who waits in line. The database needs more capacity.',
	],
	action: 'Scale up PostgreSQL',
};

const salesOpening: StoryPage[] = [
	{
		title: 'Tickets on sale',
		paragraphs: [
			'Maintenance night went fine. Now ticket sales open, and the seat map gets about 120 lookups per second, almost four times as many.',
			'Apps can still go offline at any time, so the promise stays the same: whichever Node.js is offline, at least 90% of fans get the seat map within 200 ms.',
			'Finance has also set a limit: the whole installation may cost at most $60 per hour.',
		],
		action: 'Anything else?',
	},
	loadTest,
];

const salesRehearsal: StoryPage = {
	title: 'Rehearse the sale',
	paragraphs: ['PostgreSQL is ready. Measure replays opening sales at 120 lookups per second and takes each Node.js offline in turn.'],
	action: 'Run the rehearsal',
};

const survivor: StoryPage[] = [
	{
		title: 'The survivor gets everything',
		paragraphs: [
			'PostgreSQL keeps up. But when one Node.js goes offline, NGINX sends all 120 lookups per second to the other one. That is twice its usual share, and fans wait in its queue.',
			'Sharing the work between apps is not enough. The apps that are left after a failure have to carry the whole crowd on their own. Teams call this N+1: enough copies to serve everyone, plus one spare.',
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
		opening,
		lesson: [...opening, rehearsal, ...singlePoint],
		complete: 'Either app can go offline now. Select Next goal in the result: ticket sales are about to open.',
		coach: coachOutage,
		debrief: ({ board }) => serving(board).length > 2
			? 'With ' + serving(board).length + ' apps, NGINX always has somewhere to send fans. Each extra app also adds to the bill, so teams usually run just enough copies to cover one loss.'
			: 'When either Node.js goes offline, NGINX sends fans to the other one. The second app costs $8/hr more. That is the price of removing a single point of failure.',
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
				title: 'Rehearse the outage',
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
				title: 'Rehearse again',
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
				title: 'Rehearse the sale',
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
				title: 'Rehearse the sale',
				detail: 'Select Measure. Every outage test must keep 90% of fans under 200 ms, for at most $60/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
