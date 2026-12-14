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
			'You run the website for Nova Box Office, a concert ticket seller. Tonight fans are checking the seat map so they can pick a section before sales open.',
			'Your team needs to restart the app for a security update. Can fans keep browsing while it’s offline?',
		],
		action: 'Next',
	},
	{
		title: 'Follow a seat request',
		paragraphs: [
			'NGINX acts as a [[load balancer]]. It picks an available app from its list of servers. That app reads the seats from PostgreSQL and builds the map.',
			'Tonight the list has just one entry. That Node.js app easily handles 32 requests a second. Would making it faster help during the restart?',
		],
		example: {
			headers: ['Design', 'Apps available during restart'],
			rows: [['One larger app', '0'], ['Two smaller apps', '1']],
			decision: '[[Scaling up]] gives one machine more capacity. [[Scaling out]] adds another machine, with its own running costs and updates.',
		},
		about: { title: 'How quickly does NGINX notice?', paragraphs: [
			'The simulation skips a failed app immediately. In production, detection and retries depend on your configuration. The servers NGINX chooses from are called [[upstreams]].',
		] },
		action: 'Next',
	},
	{
		title: 'Test tonight’s maintenance',
		paragraphs: [
			'At least 90% of fans must get a map within [[200 ms]], both during the outage and over the whole run.',
			'Measure shows one outage on the board and tests each app offline in turn. Every test must pass.',
		],
		action: 'Try the current site',
	},
];

const singlePoint: StoryPage[] = [{
	title: 'The seat data was still there',
	paragraphs: [
		'PostgreSQL stayed online, but fans lost the only app that could build their map. That makes the app a [[single point of failure]].',
		'A second app can serve any fan because both read the same seats. Neither needs to remember earlier visits. That’s a [[stateless]] app.',
	],
	action: 'Add a second app',
}];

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
		paragraphs: ['NGINX only sends requests to apps on its list. Drag a cable from NGINX to the new Node.js.'],
		action: backToBoard,
	}];
	const unread = apps.find(app => !toDatabase(board, app));
	if (unread) return [{
		title: 'Not quite: the new app cannot read the seats',
		paragraphs: [
			'NGINX sent fans to the new Node.js, but it has no cable to PostgreSQL, so it could not look up the free seats.',
			'Drag a cable from the new Node.js to PostgreSQL.',
		],
		action: backToBoard,
	}];
}

const salesOpening: StoryPage[] = [
	{
		title: 'The ticket office opens',
		paragraphs: [
			'At Nova Box Office, the second app kept fans browsing during maintenance. Now tickets are on sale. Traffic jumps from 32 to 120 map requests per second.',
			'The team’s load test found a bottleneck. Every map needs a database lookup, so even with more apps, PostgreSQL still gets all 120 requests each second.',
		],
		about: { title: 'Would a connection pool help?', paragraphs: [
			'PgBouncer can limit competition for connections. Here the database needs more processing capacity even with a short line of clients.',
		] },
		action: 'Next',
	},
	{
		title: 'What happens when an app drops out?',
		paragraphs: ['Once the database keeps up, the next question is how many maps each remaining app has to build. Assume the apps share requests evenly.'],
		example: {
			headers: ['Apps', 'Per app normally', 'Per app after a failure'],
			rows: [['2', '60/s', '120/s'], ['3', '40/s', '60/s']],
			decision: 'If you upgrade just one app, what happens when that one fails?',
		},
		action: 'Next',
	},
	{
		title: 'Stay within $60/hr',
		paragraphs: ['Test each app offline in turn. At least 90% of maps must arrive within [[200 ms]] during each outage and across the full run.'],
		action: 'Test the sale',
	},
];

const survivor: StoryPage[] = [{
	title: 'Budget for a failure',
	paragraphs: [
		'To serve this crowd, the surviving apps need two 1× units of capacity between them. Keeping one extra copy beyond the number needed is called [[N+1 redundancy]].',
	],
	example: {
		headers: ['Design', 'After one failure', 'Total lease'],
		rows: [['Three 1× apps', 'Two 1× apps', '$52/hr'], ['Two 2× apps', 'One 2× app', '$60/hr']],
		decision: 'With PostgreSQL at 2×, the third app costs less. Upgrading both apps leaves fewer machines to manage.',
	},
	action: 'Choose a design',
}];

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
	if (databaseLevel(board) < 2) return [{ title: 'Not quite: PostgreSQL ran out of capacity', action: backToBoard,
		paragraphs: ['The shared database is falling behind at 120 lookups per second.', 'Open PostgreSQL and set Capacity to 2×.'] }];
	if (!survivorsReady(board)) {
		const levels = serving(board).map(app => app.level);
		return [{

			title: 'Not quite: the survivor gets everything',
			paragraphs: levels.length === 2 && Math.max(...levels) >= 2
				? [
					'One Node.js is at 2×, the other at 1×. When the bigger one goes offline, the 1× app gets the whole crowd and falls behind.',
					'Any app could be the one that fails. Scale up both, or add a third Node.js instead.',
				]
				: ['Check the capacity left when your largest app is offline. Aim for at least two 1× units.'],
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
		lesson: [...opening, ...singlePoint],
		complete: 'Either app can go offline now. Select Next goal in the result: ticket sales are about to open.',
		coach: coachOutage,
		debrief: ({ board }) => serving(board).length > 2
			? 'With ' + serving(board).length + ' apps providing [[redundancy]], NGINX always has somewhere to send fans. Each extra app also adds to the bill, so teams usually run just enough copies to cover one loss.'
			: 'You added [[redundancy]]. Either app can now serve the map during a restart. The database and load balancer still have no backup. Which failures does tonight’s test leave out?',
		objectives: [
			{
				id: 'rehearse',
				title: 'Measure the outage',
				detail: 'Select Measure and watch the requests when Node.js restarts.',
				done: measured('Qualified fault cases (%)'),
				cue: { kind: 'measure' },
			},
			{
				id: 'add-app',
				title: 'Build a second Node.js',
				detail: 'Open Build and place another Node.js on the floor.',
				done: ({ board }) => tools(board, 'app').length > 1,
				cue: { kind: 'build', tool: 'app', near: 'app' },
				intro: singlePoint,
			},
			{
				id: 'gateway-to-app',
				title: 'Add it to NGINX’s list',
				detail: 'Drag a cable from NGINX to the new Node.js, so NGINX can send fans there.',
				done: ({ board }) => tools(board, 'app').length > 1 && tools(board, 'app').every(app => fromGateway(board, app)),
				cue: { kind: 'connect', from: board => tools(board, 'gateway')[0], to: board => tools(board, 'app').find(app => !fromGateway(board, app)) },
			},
			{
				id: 'app-to-db',
				title: 'Connect it to PostgreSQL',
				detail: 'Drag a cable from the new Node.js to PostgreSQL, so it can look up the free seats.',
				done: ({ board }) => serving(board).length > 1 && tools(board, 'app').every(app => toDatabase(board, app)),
				cue: { kind: 'connect', from: board => tools(board, 'app').find(app => !toDatabase(board, app)) ?? spare(board), to: 'db' },
			},
			{
				id: 'measure',
				title: 'Measure again',
				detail: 'Select Measure. Check how many outage tests passed.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'survivor-capacity': {
		opening: salesOpening,
		lesson: [...salesOpening, ...survivor],
		complete: 'The box office survives any one app going offline at full crowd, within budget. Head back to Scenarios for your next job.',
		coach: coachSurvivors,
		debrief: ({ board, metrics }) => {
			const lease = metrics['Installed lease ($/hr)'];
			const bill = lease === undefined ? '' : ' The installation costs $' + lease + '/hr.';
			return serving(board).length > 2
				? 'PostgreSQL has room for the full crowd, and when any app goes offline, the others share its load.' + bill + ''
				: 'PostgreSQL has room for the full crowd, and either 2× app can carry it alone.' + bill + '';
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
				detail: 'Select Measure. Watch the queue at the surviving app.',
				done: ({ measured }) => !!measured && databaseLevel(measured) >= 2,
				cue: { kind: 'measure' },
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
				detail: 'Select Measure and check the lease alongside the outage results.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
