// Festival poster teaches edge caching, invalidation and preserving past editions.
// Written to the quality bar in docs/game/curriculum.md: story, look around, measure, twist with options, granular steps.
import type { Installation, Installed, Tool } from './equipment';
import type { GuideContext, GuidedScript, StoryDiagram, StoryPage } from './guided-scripts';
import { recipeControl } from './workshop-design';

const backToBoard = 'Back to the board';
const publishKey = recipeControl('edge-ticket', 'publish');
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

const publisher = (board: Installation) => {
	const cdn = edge(board);
	return tools(board, 'app').find(app => cdn && linked(board, cdn, app)) ?? tools(board, 'app')[0];
};
const strategy = (board: Installation) => publisher(board)?.settings[publishKey] ?? 'Overwrite';

const landmarks: Pick<StoryDiagram, 'nodes' | 'platforms'> = {
	platforms: [
		{ x: 0, y: 96, width: 128, height: 288 },
		{ x: 352, y: 96, width: 128, height: 128 },
	],
	nodes: [
		{ id: 'station', tool: 'fiber', label: 'Station', x: 64, y: 320 },
		{ id: 'copy', tool: 'cdn', label: 'Nearby server', x: 64, y: 160 },
		{ id: 'festival', tool: 'app', label: 'Festival', x: 416, y: 160 },
	],
};

const rehearsal: StoryPage = {
	title: 'Follow the scans',
	paragraphs: [
		'Measure replays opening day. Watch how many replies arrive within 100 ms and how often each group of fans asks Node.js for a file.',
		'Look for the same poster making the same trip twice. Could the second fan get it sooner?',
	],
	action: backToBoard,
};

const distance: StoryPage[] = [
	{
		title: 'Two scans, two long trips',
		paragraphs: [
			'None of the scans met the 100 ms target. Fans near the festival waited about 175 ms. For fans on Mei’s train, it took about 245 ms.',
			'The server has time to spare. Most of the wait comes from sending each request to the festival and bringing the image back.',
		],
		action: 'Next',
	},
	{
		title: 'What if we kept a copy?',
		diagram: {
			description: 'Mei’s request travels through a nearby server to the festival and the poster comes back. Her friend’s request and reply only travel between the station and the nearby server.',
			...landmarks,
			routes: [
				{ label: 'Mei’s scan', path: ['station', 'copy', 'festival'] },
				{ label: 'Friend’s scan', path: ['station', 'copy'] },
			],
		},
		paragraphs: [
			'Imagine a server near the train station. When Mei scans, it gets the poster from the festival and saves a copy before sending it to her.',
			'Her friend scans a second later. The nearby server sends him the saved copy, skipping the long trip to the festival and back.',
			'Saving a copy for later requests is called [[caching]].',
		],
		action: 'Next',
	},
	{
		title: 'A copy near each group of fans',
		paragraphs: [
			'One server near the station helps Mei’s friends. Fans in other towns would benefit from servers near them, too.',
			'A [[content delivery network]] (CDN) is a network of servers that deliver files to people nearby. [[Cloudflare]] runs the CDN you can add here.',
			'We call those nearby locations the [[edge]] of the network. Saving copies there is [[edge caching]].',
		],
		action: 'Next',
	},
	{
		title: 'Who sends the poster?',
		paragraphs: [
			'Mei asks first. Cloudflare has no copy at her location, so it has to fetch the poster from the origin. That’s a [[cache miss]]. Mei still waits for the long trip.',
			'Her friend gets the saved copy. That’s a [[cache hit]]. His request never reaches Node.js.',
			'Each location starts empty. A scan in another town can still miss even after Mei gets her poster.',
		],
		action: 'Next',
	},
	{
		title: 'Which trip can we shorten?',
		paragraphs: [
			'A faster Node.js server could read the file sooner, but every scan would still travel to the festival. You could run a server in each town yourself, but then you’d have to update every one.',
			'With Cloudflare, [[Pass through, no caching]] always asks Node.js for the latest file. [[Cache copies]] saves the trip on repeat scans, but fans might see yesterday’s lineup.',
			'The poster and map stay the same throughout opening day. Try saving copies and check the speed of repeat scans.',
		],
		action: 'Add Cloudflare',
	},
];

const edgeOpening: StoryPage[] = [
	{
		title: 'A ticket to Tidepool',
		paragraphs: [
			'You run the website for Tidepool, a music festival with several stages. Mei is on the train with her friends, trying to find out which stage her favorite band will play on.',
			'She scans the QR code printed on her ticket. Her phone opens a link to a poster with the full lineup.',
		],
		action: 'Next',
	},
	{
		title: 'Where did the poster come from?',
		paragraphs: [
			'Mei’s phone asked the festival’s Node.js server for the image. The request traveled all the way to the festival town, and the poster traveled all the way back.',
			'That server holds the original poster and map. We call it the [[origin]]. The organizer only has to change one file to update the lineup for everyone.',
		],
		action: 'Next',
	},
	{
		title: 'The next seat over',
		paragraphs: [
			'Now Mei’s friend scans his ticket. He’s sitting right beside her, asking for exactly the same poster. His request makes the whole trip again.',
			'Thousands of fans are about to do the same thing. Each trip makes a fan wait and gives the festival server another request. Can we reduce both?',
		],
		action: 'Next',
	},
	{
		title: 'Your targets',
		paragraphs: [
			'Answer all 13 scans. At least five replies must arrive within 100 ms.',
			'Fans scan from two locations, near the festival and far away. Each location can ask the origin for files at most three times. Each such request is an [[origin fetch]].',
		],
		action: 'See an example',
	},
	{
		title: 'Two fans, one poster',
		paragraphs: [],
		example: {
			headers: ['Scan', 'File', 'Origin fetches so far'],
			rows: [['Mei', 'Poster', '1'], ['Her friend', 'Poster', '2']],
			decision: 'Both fans ask for the same file. Could we avoid sending the second request all the way to the festival?',
		},
		action: 'Take a look',
	},
];

const correction: StoryPage[] = [
	{
		title: 'A last-minute correction',
		paragraphs: [
			'Rain has flooded a stage at Tidepool Festival. Mei’s band is moving across the park. The organizer needs every fan to see the new stage when they scan their paper ticket.',
			'The QR codes are already printed. They all open the same web address, or [[URL]]. You can change the poster, but you can’t change the ink.',
		],
		action: 'Next',
	},
	{
		title: 'Who has a copy?',
		paragraphs: [
			'Cloudflare still saves copies near fans. At 4 s, the organizer asks Node.js to [[overwrite]] the poster. That replaces the file at the original address.',
			'What happens to the copies that Cloudflare saved before the rain?',
		],
		action: 'Next',
	},
	{
		title: 'Your targets',
		paragraphs: [
			'The organizer allows one second for the correction to reach everyone. After that [[grace period]], every poster scan from 5 s onward must show the new stage.',
			'Answer all 13 scans, at least five within 100 ms. Keep each location to three origin fetches or fewer.',
		],
		action: 'See an example',
	},
	{
		title: 'When is the old stage a problem?',
		paragraphs: [],
		example: {
			headers: ['Scan time', 'Poster shown', 'Allowed?'],
			rows: [['3.9 s', 'Old stage', 'Yes'], ['4.3 s', 'Old stage', 'Yes'], ['5 s', 'Old stage', 'No']],
			decision: 'Try the existing setup first. Look for a fast reply that sends someone to the wrong stage.',
		},
		action: 'Take a look',
	},
];

const invalidation: StoryPage[] = [
	{
		title: 'Why did the old poster survive?',
		paragraphs: [
			'With [[Overwrite]], Node.js replaces the original. Cloudflare can still answer from an old copy without checking the original. That copy is now [[stale]].',
			'Telling a cache to stop using a copy is called [[cache invalidation]]. A [[purge]] does this by removing the copy.',
		],
		action: 'Next',
	},
	{
		title: 'Same ticket, different trip',
		diagram: {
			...landmarks,
			description: 'Before the purge the nearby server answers from its old copy. After the purge the next scan has to reach the festival for the correction.',
			routes: [
				{ label: 'Before purge', path: ['station', 'copy'], labels: { copy: 'Old copy' } },
				{ label: 'After purge', path: ['station', 'copy', 'festival'], labels: { copy: 'Empty', festival: 'New stage' } },
			],
		},
		paragraphs: [
			'Switch between the two scans. After the purge, the first fan at each location waits for a fresh copy. Later fans can use it nearby.',
		],
		action: 'Next',
	},
	{
		title: 'What should Node.js publish?',
		paragraphs: [
			'[[Publish versioned files]] keeps both posters under different addresses. That preserves the original, but the printed ticket still points to it.',
			'[[Overwrite and purge]] keeps the address and asks Cloudflare to discard its old copies. In this replay the message reaches the festival immediately and the far location one second later.',
			'That fits the grace period. Try it on Node.js, where the organizer publishes the poster.',
		],
		action: backToBoard,
	},
];

const gallery: StoryPage[] = [
	{
		title: 'The collector’s edition',
		paragraphs: [
			'Replacing the old poster worked when everyone needed the same stage directions. But a different artist illustrates each year’s poster, and fans collect the artwork. Mei saved a link to last year’s artwork and sent it to a friend.',
			'This year the festival is launching a gallery. Fans now open the poster in the [[festival app]] instead of scanning a printed ticket.',
		],
		action: 'Next',
	},
	{
		title: 'Which link does the app open?',
		paragraphs: [
			'At 4 s the organizer publishes this year’s poster. Assume the festival team gives the app the latest link immediately. They handle that update for you.',
			'The homepage follows that link. Mei’s [[bookmark]] keeps the exact address she saved last year. She expects to see the original artwork there, even after the new poster goes live.',
		],
		action: 'Next',
	},
	{
		title: 'Your targets',
		paragraphs: [
			'Return the requested edition every time. From 4 s onward the homepage needs this year’s poster. Every saved link must still open last year’s poster.',
			'Keep at least five replies within 100 ms and at most three origin fetches per location. Cloudflare still saves copies for you.',
		],
		action: 'See an example',
	},
	{
		title: 'Two readers after publication',
		paragraphs: [],
		example: {
			headers: ['Time', 'Link opened', 'Expected art'],
			rows: [['4.3 s', 'Shared link', 'Last year'], ['5.3 s', 'Homepage', 'This year'], ['6 s', 'Mei’s bookmark', 'Last year']],
			decision: 'Mei’s friend opens the shared link somewhere that has never cached the old poster. Try the previous publishing strategy. Can Node.js still send the original?',
		},
		action: 'Take a look',
	},
];

const editions: StoryPage[] = [
	{
		title: 'What can a purge recover?',
		paragraphs: [
			'With [[Overwrite and purge]], the homepage gets the new artwork. But the organizer replaced the only file at the address Mei saved. Even an instant purge can’t bring it back.',
			'Plain [[Overwrite]] might leave an old copy nearby for a while. That won’t help Mei’s friend at a location that never had it.',
		],
		action: 'Next',
	},
	{
		title: 'Give each edition its own address',
		paragraphs: [
			'With [[Publish versioned files]], Node.js keeps Poster-v1 and adds Poster-v2. The app puts the new address on its homepage. Mei’s link still asks for Poster-v1.',
			'A file whose contents never change at its address is an [[immutable asset]]. Here Cloudflare uses the address as a [[cache key]], the name it looks up to find a saved copy.',
		],
		action: 'Next',
	},
	{
		title: 'Which copy does Mei get?',
		paragraphs: ['Imagine both files are already cached at the station.'],
		code: {
			caption: 'Example cache entries at the station',
			text: '/poster-v1.png  → last year’s art\n/poster-v2.png  → this year’s art',
			takeaway: 'Each address on the left picks out one image on the right. Mei’s bookmark still asks for v1. The app’s homepage asks for v2. Neither request has to guess which image is newer.',
		},
		action: 'Next',
	},
	{
		title: 'Two files at the same origin',
		diagram: {
			...landmarks,
			description: 'At the far location both editions start uncached. The shared link fetches Poster-v1 and the homepage fetches Poster-v2 from the same Node.js server.',
			routes: [
				{ label: 'Shared link', path: ['station', 'copy', 'festival'], labels: { station: 'Friend', copy: 'Ask for v1', festival: 'Poster-v1' } },
				{ label: 'Homepage', path: ['station', 'copy', 'festival'], labels: { station: 'App', copy: 'Ask for v2', festival: 'Poster-v2' } },
			],
		},
		paragraphs: [
			'Compare the links at the far location. Each edition takes a long trip the first time. Both files take up storage, and the team has to keep old files for as long as it promises the links will work.',
		],
		action: backToBoard,
	},
];

function coach({ board, metrics }: GuideContext): StoryPage[] {
	const slow = policy(board) === 'Origin' || (metrics['Fast replies within 100 ms'] ?? 0) < 5;
	const archive = metrics['Correct editions (%)'] !== undefined;
	return [{
		title: slow ? 'Check the route to the poster' : archive ? 'What did the bookmark open?' : 'The link is printed in ink',
		paragraphs: [slow
			? 'Check that Public fiber connects to Cloudflare and Cloudflare connects to Node.js. Set Cloudflare to [[Cache copies]] so repeat scans can finish nearby.'
			: archive
				? 'Replacing the original breaks saved links. On Node.js, choose [[Publish versioned files]] to give both editions a permanent address.'
				: 'Printed tickets can’t follow a new address. On Node.js, choose [[Overwrite and purge]] to replace the poster and clear old copies.'],
		action: backToBoard,
	}];
}

function publishingGoal(archive: boolean): GuidedScript {
	const opening = archive ? gallery : correction;
	const comparison = archive ? editions : invalidation;
	const choice = archive ? 'Publish versioned files' : 'Overwrite and purge';
	return {
		guideInspector: true, explainSuccess: true,
		opening,
		lesson: [...opening, ...comparison],
		complete: archive ? 'Both editions are available. Return to Scenarios.' : 'Every ticket works. Select Next goal to open the gallery.',
		coach,
		debrief: ({ metrics }) => archive
			? 'All ' + metrics['Correct saved links'] + ' saved links opened the original artwork. The homepage got the latest edition from a different address.'
			: 'The purge cleared the old copies without changing a single printed link. Every scan from 5 s onward showed the correction.',
		objectives: [
			{
				id: 'rehearse',
				title: archive ? 'Measure the gallery' : 'Measure the correction',
				detail: archive ? 'Select Measure. Compare the latest link in the app with the links fans saved last year.' : 'Select Measure. See whether printed tickets show the new stage from 5 s onward.',
				done: measured('Viewer replies delivered'),
				cue: { kind: 'measure' },
			},
			{
				id: 'publish',
				title: archive ? 'Keep both editions' : 'Clear old copies',
				detail: 'Open Node.js and set [[Publishing strategy]] to [[' + choice + ']].',
				done: ({ board }) => strategy(board) === choice,
				cue: { kind: 'inspect', station: publisher, point: 'policy:' + publishKey },
				intro: comparison,
			},
			{
				id: 'measure',
				title: 'Measure again',
				detail: archive ? 'Select Measure. Check both the homepage and saved links.' : 'Select Measure. Check every scan after the grace period.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	};
}

export const festivalScripts: Readonly<Record<string, GuidedScript>> = {
	'edge-opening': {
		guideInspector: true, explainSuccess: true,
		opening: edgeOpening,
		lesson: [...edgeOpening, rehearsal, ...distance],
		complete: 'Repeat scans are fast. Select Next goal to handle a change of stage.',
		coach,
		debrief: ({ metrics }) => 'Nearby copies answered ' + (metrics['Viewer replies delivered'] - metrics['Origin fetches']) + ' scans. Node.js only had to send ' + metrics['Origin fetches'] + ' files.',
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
				title: 'Measure opening day',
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
				detail: 'Open Cloudflare and set CDN cache policy to Cache copies. A new Cloudflare passes every request through until you do.',
				done: ({ board }) => policy(board) !== 'Origin',
				cue: { kind: 'inspect', station: edge, point: policyPoint },
			},
			{
				id: 'retire-direct',
				title: 'Remove the direct cable',
				detail: 'Open Public fiber and disconnect Public fiber → Node.js, so every scan goes through Cloudflare.',
				done: ({ board }) => !directCable(board),
				cue: { kind: 'inspect', station: fiber, point: 'disconnect:app' },
			},
			{
				id: 'cached-run',
				title: 'Measure again',
				detail: 'Select Measure. Most scans should now come back from a nearby copy within 100 ms.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'edge-ticket': publishingGoal(false),
	'edge-cdn': publishingGoal(true),
};
