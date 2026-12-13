// Festival poster (New Grad): a CDN for static files, then keeping its copies fresh when a file changes.
// Written to the quality bar in docs/game/curriculum.md: story, look around, measure, twist with options, granular steps.
import type { Installation, Installed, Tool } from './equipment';
import type { GuideContext, GuidedScript, StoryPage } from './guided-scripts';
import { recipeControl } from './workshop-design';

const backToBoard = 'Back to the board';
/** Both goals share one Cloudflare setting, so the purge chosen for the tickets carries over to the app. */
const assetsKey = recipeControl('edge-ticket', 'assets');
const policyPoint = 'policy:' + assetsKey;

const tools = (board: Installation, tool: Tool) => board.nodes.filter(node => node.tool === tool);
const linked = (board: Installation, from: Installed, to: Installed) =>
	board.links.some(([a, b]) => a === from.id && b === to.id);
const fiber = (board: Installation) => tools(board, 'fiber')[0];
/** The Cloudflare that public traffic reaches, or any Cloudflare on the floor. */
const edge = (board: Installation) =>
	tools(board, 'cdn').find(cdn => tools(board, 'fiber').some(f => linked(board, f, cdn))) ?? tools(board, 'cdn')[0];
const policy = (board: Installation) => edge(board)?.settings[assetsKey] ?? 'Origin';
const fansReachCdn = (board: Installation) =>
	tools(board, 'fiber').some(f => tools(board, 'cdn').some(cdn => linked(board, f, cdn)));
const cdnReachesOrigin = (board: Installation) =>
	tools(board, 'cdn').some(cdn => tools(board, 'app').some(app => linked(board, cdn, app)));
const directCable = (board: Installation) =>
	tools(board, 'fiber').some(f => tools(board, 'app').some(app => linked(board, f, app)));
const measured = (metric: string) => (context: GuideContext) => context.metrics[metric] !== undefined;

const rehearsal: StoryPage = {
	title: 'Rehearse opening day',
	paragraphs: [
		'Measure replays a recording of fans scanning their tickets: a fan near the festival every second, and now and then a fan far away planning their trip.',
		'Fans expect the poster to appear within 100 ms. Partway through, the organizer publishes a corrected poster, and from then on fans must see the new one.',
	],
	action: 'Run the rehearsal',
};

const distance: StoryPage[] = [
	{
		title: 'Every scan makes the whole trip',
		paragraphs: [
			'Not one poster arrived within 100 ms. Fans near the festival waited about 175 ms, and fans far away about 245 ms.',
			'Node.js is not overloaded. The time goes into the trip: every scan crosses the network to the festival town, Node.js reads the file, and the image travels all the way back. A faster server would barely help, because the distance stays the same.',
			'And every fan asks for the same two images. Node.js sends the same poster again and again.',
		],
		action: 'What can I do?',
	},
	{
		title: 'Meet the CDN',
		paragraphs: [
			'A content delivery network, or CDN, is a set of servers spread around the world that keep copies of your files. Cloudflare is a popular one. Each fan’s request goes to the nearest Cloudflare location instead of to your server.',
			'If that location already has a copy, it answers right away: a cache hit. If not, it fetches the file from your server, called the origin, keeps a copy and answers: a cache miss. Every location keeps its own copies.',
		],
		lists: [
			{
				heading: 'Why it fits here',
				tone: 'good',
				items: [
					'Fans get the poster from a location near them, not from the festival town',
					'Node.js sends each file once per location instead of once per scan',
					'Images that rarely change, like posters and maps, are exactly what CDNs are built for',
				],
			},
			{
				heading: 'What you give up',
				tone: 'bad',
				items: [
					'Cloudflare serves its copy, not your latest file. When the poster changes, old copies can linger',
					'The first fan at each location still waits for the full trip',
				],
			},
			{
				heading: 'Not a fit this time',
				items: [
					'A bigger Node.js server answers a little sooner, but the trip across the network takes just as long',
					'A second server near the far fans works, but you would have to run it and keep every file in sync on both',
				],
			},
		],
		action: 'Add Cloudflare',
	},
];

const stale: StoryPage[] = [
	{
		title: 'The old poster',
		paragraphs: [
			'Scans are fast now. Most come straight from a nearby Cloudflare copy, and Node.js barely has to work.',
			'But at 4 s the organizer published the corrected poster, and fans kept getting the old one. Cloudflare did what it was built to do: it served the copy it already had. It never asks Node.js whether the file has changed.',
			'That is the basic trade-off of caching. A copy is fast because it does not check with the origin, and it can be out of date for the same reason.',
		],
		action: 'How do I fix it?',
	},
	{
		title: 'Your options',
		paragraphs: ['When a cached file changes, you either tell the cache to throw its copy away, or you give the new file a new name.'],
		lists: [
			{
				heading: 'Purge on publish',
				tone: 'good',
				items: [
					'When the poster changes, tell every Cloudflare location to drop its copy of that URL',
					'The next fan at each location gets a miss, and Cloudflare fetches the new poster',
					'The link stays the same, so the QR codes already printed on tickets keep working',
				],
			},
			{
				heading: 'The catch',
				tone: 'bad',
				items: [
					'A purge takes a moment to reach every location. Here the far one hears about it a second later',
					'Fans who scan during that second can still get the old poster. The organizer is fine with that',
				],
			},
			{
				heading: 'Not a fit this time',
				items: [
					'Versioned URLs publish the correction under a new name, like poster-v2. But every printed ticket still points at poster-v1',
					'A short cache lifetime makes copies expire on their own. The old poster still lingers until then, and every expiry sends fans back to Node.js',
				],
			},
		],
		action: 'Purge on publish',
	},
];

const appOpening: StoryPage[] = [{
	title: 'The festival app',
	paragraphs: [
		'The festival was a hit, and next year there will be a festival app. Fans open the poster and the map from the app instead of scanning a ticket.',
		'The app asks your server which poster link to show. Unlike a QR code printed on paper, that link can change at any moment.',
		'The organizer has also tightened the promise. Once a correction is published, every fan must see it right away, near or far. The one-second grace from last time is gone.',
	],
	action: 'Take a look',
}];

const versioning: StoryPage[] = [
	{
		title: 'One second too early',
		paragraphs: [
			'Nearly perfect. One fan far away opened the app at 4.3 s and got the old poster.',
			'The correction went live at 4 s, and the purge cleared the nearby location at once. It reached the far location at 5 s. Until then that location still held the old copy, and it served it. Last time that second was allowed. Now it is not.',
		],
		action: 'What are my options?',
	},
	{
		title: 'A new name for every version',
		paragraphs: ['The app can show whatever link it likes. So instead of replacing the file behind the old link, publish the correction under a new one.'],
		lists: [
			{
				heading: 'Versioned URLs',
				tone: 'good',
				items: [
					'Each version gets its own URL: poster-v1, then poster-v2',
					'When the correction goes live, the app links to poster-v2. No location has a copy of it yet, so nobody can get an old one',
					'Nothing has to reach every location in time. Old copies of poster-v1 simply stop being asked for',
				],
			},
			{
				heading: 'The catch',
				tone: 'bad',
				items: [
					'The first fan at each location waits for a miss while Cloudflare fetches poster-v2',
					'It only works when you control the link. A printed QR code cannot change',
				],
			},
			{
				heading: 'Not a fit this time',
				items: [
					'A faster purge is up to Cloudflare, not you, and some delay always remains',
					'Turning the cache off makes every fan wait for the full trip again',
				],
			},
		],
		action: 'Use versioned URLs',
	},
];

const slowPage = (scans: string): StoryPage[] => [{
	title: 'Not quite: every ' + scans + ' still goes to Node.js',
	paragraphs: [
		'Not one poster came back within 100 ms, so Cloudflare is not answering from its copies yet.',
		'Check that Public fiber connects to Cloudflare and Cloudflare connects to Node.js, then open Cloudflare and choose a caching Asset policy.',
	],
	action: backToBoard,
}];

function coachTickets({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const assets = policy(board);
	if (assets === 'Origin' || (metrics['Fast replies within 100 ms'] ?? 0) < 5) return slowPage('scan');
	if (assets === 'CDN + versioned URLs') return [{
		title: 'Not quite: the tickets still say poster-v1',
		paragraphs: [
			'The correction went out as poster-v2, but the QR code printed on every ticket opens poster-v1. Those scans kept getting the old poster for the rest of the festival.',
			'Versioned URLs only help when you can change the link. Here the link is printed on paper, so keep the URL and purge the old copies instead: set Asset policy to Cache, purge on publish.',
		],
		action: backToBoard,
	}];
	if (assets === 'CDN') return [{
		title: 'Not quite: the old poster lingered',
		paragraphs: [
			'Cloudflare kept serving its copy of the old poster after the correction, because nothing told it the file had changed.',
			'Open Cloudflare and set Asset policy to Cache, purge on publish.',
		],
		action: backToBoard,
	}];
}

function coachApp({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const assets = policy(board);
	if (assets === 'Origin' || (metrics['Fast replies within 100 ms'] ?? 0) < 5) return slowPage('request');
	if (assets === 'CDN + invalidate') return versioning.slice(0, 1).map(page => ({
		...page, title: 'Not quite: ' + page.title.toLowerCase(), action: backToBoard,
		paragraphs: [...page.paragraphs.slice(1), 'Set Asset policy to Cache, versioned URLs, so the corrected poster has a URL no location has cached yet.'],
	}));
	if (assets === 'CDN') return [{
		title: 'Not quite: the old poster lingered',
		paragraphs: [
			'Without a purge or a new URL, Cloudflare served its old copy for the rest of the run.',
			'The app can change its link, so set Asset policy to Cache, versioned URLs.',
		],
		action: backToBoard,
	}];
}

function debriefTickets({ metrics }: GuideContext): string | undefined {
	const delivered = metrics['Viewer replies delivered'], fetches = metrics['Origin fetches'];
	if (delivered === undefined || fetches === undefined) return;
	return 'Cloudflare answered ' + (delivered - fetches) + ' of ' + delivered + ' scans from a nearby copy, and Node.js sent only ' + fetches +
		'. One far fan still saw the old poster at 4.3 s, before the purge arrived. The organizer allowed that this time.';
}

export const festivalScripts: Readonly<Record<string, GuidedScript>> = {
	'edge-ticket': {
		opening: [{
			title: 'Tidepool Festival',
			paragraphs: [
				'You are the only developer at Tidepool, a three-day music festival on the coast.',
				'Every ticket has a QR code printed on it. Scanning it opens the festival poster with the lineup, stage times and venue. Another code opens the site map. Fans scan them all season: some in the festival town, some from far away while they plan the trip.',
				'Right now one Node.js server in the festival town serves both images from its own disk. Every scan travels all the way to that server and back.',
			],
			action: 'Take a look',
		}],
		lesson: [rehearsal, ...distance, ...stale],
		complete: 'Scans are fast and the correction reaches every fan. Select Next goal in the result for next year’s app.',
		coach: coachTickets,
		debrief: debriefTickets,
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Follow a scan from the Public fiber to Node.js, which stores the poster and the map.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Rehearse opening day',
				detail: 'Select Measure to replay ticket scans against the site as it is. Fans expect the poster within 100 ms.',
				done: measured('Fast replies within 100 ms'),
				cue: { kind: 'measure' },
				intro: [rehearsal],
			},
			{
				id: 'add-cdn',
				title: 'Add Cloudflare',
				detail: 'Open Build and place Cloudflare on the floor. It will sit between the Public fiber and Node.js.',
				done: ({ board }) => tools(board, 'cdn').length > 0,
				cue: { kind: 'build', tool: 'cdn' },
				intro: distance,
			},
			{
				id: 'fiber-to-cdn',
				title: 'Send fans to Cloudflare',
				detail: 'Open Public fiber and connect its output to Cloudflare, so scans reach the CDN first.',
				done: ({ board }) => fansReachCdn(board),
				cue: { kind: 'inspect', station: fiber, point: 'destination' },
			},
			{
				id: 'cdn-to-app',
				title: 'Connect Cloudflare to Node.js',
				detail: 'Open Cloudflare and connect its output to Node.js. On a miss, Cloudflare fetches the file from here.',
				done: ({ board }) => cdnReachesOrigin(board),
				cue: { kind: 'inspect', station: edge, point: 'destination' },
			},
			{
				id: 'cache-on',
				title: 'Turn on caching',
				detail: 'Open Cloudflare and set Asset policy to Cache copies. A new Cloudflare passes every request through until you do.',
				done: ({ board }) => policy(board) !== 'Origin',
				cue: { kind: 'inspect', station: edge, point: policyPoint },
			},
			{
				id: 'retire-direct',
				title: 'Remove the direct cable',
				detail: 'Open Public fiber and disconnect Public fiber → Node.js, so every scan goes through Cloudflare.',
				done: ({ board }) => !directCable(board),
				cue: { kind: 'inspect', station: fiber, point: 'connections' },
			},
			{
				id: 'cached-run',
				title: 'Rehearse again',
				detail: 'Select Measure. Most scans should now come back from a nearby copy within 100 ms.',
				done: context => (context.metrics['Fast replies within 100 ms'] ?? 0) >= 5,
				cue: { kind: 'measure' },
			},
			{
				id: 'purge',
				title: 'Purge on publish',
				detail: 'Open Cloudflare and set Asset policy to Cache, purge on publish.',
				done: ({ board }) => policy(board) === 'CDN + invalidate',
				cue: { kind: 'inspect', station: edge, point: policyPoint },
				intro: stale,
			},
			{
				id: 'measure',
				title: 'Rehearse the correction',
				detail: 'Select Measure. From 5 s on every scan must show the corrected poster, and each location may fetch from Node.js at most three times.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'edge-cdn': {
		opening: appOpening,
		lesson: [...appOpening, ...versioning],
		complete: 'Every fan sees the correction the moment it goes live. Head back to Scenarios for your next job.',
		coach: coachApp,
		debrief: () => 'Each location fetched poster-v2 from Node.js once, for the first fan who asked, and served everyone after from its copy. A purge is still the tool for links you cannot change, like the printed tickets.',
		objectives: [
			{
				id: 'rehearse',
				title: 'Rehearse with the app',
				detail: 'Select Measure to replay the festival with the app, using the purge setup from last time.',
				done: measured('Fresh asset delivery (%)'),
				cue: { kind: 'measure' },
			},
			{
				id: 'version',
				title: 'Version the poster',
				detail: 'Open Cloudflare and set Asset policy to Cache, versioned URLs.',
				done: ({ board }) => policy(board) === 'CDN + versioned URLs',
				cue: { kind: 'inspect', station: edge, point: policyPoint },
				intro: versioning,
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. Every fan must get the corrected poster from the moment it is published, and each location may fetch from Node.js at most three times.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
