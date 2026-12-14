// Make a video site (Senior capstone): one design interview played as acts on one board.
// Written to the quality bar in docs/game/curriculum.md and the capstone format in docs/game/senior-capstones.md:
// story, requirements, a first design, measure, then a twist with options.
import type { Installation, Installed, Tool } from './equipment';
import type { GuideContext, GuidedScript, ScriptedObjective, StoryPage } from './guided-scripts';
import { capacityField } from './workshop-design';
import { videoActById, videoMetrics as m } from './video-acts';
import { grade, scorecardAreas } from './video-plan';

const backToBoard = 'Back to the board';
const capacityPoint = 'policy:' + capacityField;

const tools = (board: Installation, tool: Tool) => board.nodes.filter(node => node.tool === tool);
const linked = (board: Installation, from: Installed, to: Installed) =>
	board.links.some(([a, b]) => a === from.id && b === to.id);
const apps = (board: Installation) => tools(board, 'app');
const missingLink = (tool: Tool) => (board: Installation) =>
	apps(board).find(app => !tools(board, tool).some(target => linked(board, app, target)));
const firstApp = (board: Installation) => apps(board)[0];
/** Every Node.js server is cabled to a machine with `tool`. */
const everyAppReaches = (board: Installation, tool: Tool) =>
	apps(board).length > 0 && apps(board).every(app => tools(board, tool).some(target => linked(board, app, target)));
/** Node.js has room for the watch pages: a larger server, or several behind a load balancer. */
const appRoom = (board: Installation) => apps(board).length > 1 || apps(board).some(app => app.level > 1);
const answered = (id: string, answer: number) => (context: GuideContext) => context.answers?.[id] === answer;
const measured = (metric: string) => (context: GuideContext) => context.metrics[metric] !== undefined;
const ms = (value: number | undefined) => value === undefined || !Number.isFinite(value) ? 'no reply' : Math.round(value) + ' ms';

const opening: StoryPage[] = [
	{
		title: 'Copper Pot Cooking School',
		paragraphs: [
			'You’re the backend engineer helping Copper Pot open its video library to the public. Until now one Node.js server has served a few hundred students behind a login.',
			'Next week anyone can watch. Chef Lina wants to publish her bread lesson before breakfast. Ari wants to press play with flour already on both hands.',
		],
		action: 'Next',
	},
	{
		title: 'Follow Ari’s first click',
		paragraphs: [
			'Opening the page fetches [[metadata]], small details like the title and teacher. Pressing play fetches a [[segment]], a 2 MB piece of the video.',
			'Lina sends a much larger file in the opposite direction. The site must convert it for playback and store it. All three requests share Node.js.',
		],
		action: 'Next',
	},
	{
		title: 'What counts as a good launch?',
		paragraphs: [
			'Keep [[p95]] at or below 200 ms for pages and 300 ms for segments. That means at least 95 of every 100 replies of each kind meet their deadline.',
			'Lose no uploads, keep overall failures at or below 1% and spend at most [[$48/hr]]. Start with the school’s current setup.',
		],
		action: 'Take a look',
	},
];

const storage: StoryPage[] = [
	{
		title: 'What belongs in each store?',
		paragraphs: [
			'Lina wants to fix a typo without rewriting gigabytes of footage. Keeping both in PostgreSQL would simplify updates, but every database backup would include the video too.',
			'Local disk saves a network trip. Choose shared storage here so a replacement server can fetch the same segments if the original fails.',
		],
		code: {
			caption: 'One lesson, two lookups',
			text: 'PostgreSQL · videos[7]\ntitle = "Bread"\nteacher = "Lina"\n\nS3 · videos/7/part-1.mp4\n2 MB of footage',
			takeaway: 'The video ID connects the title to its segments. The simulation bills for the S3 lease and outgoing bytes, excluding archive growth.',
		},
		action: 'Add PostgreSQL',
	},
];

const busyApp: StoryPage[] = [
	{
		title: 'Who is Ari waiting for?',
		paragraphs: [
			'Compare the page p95 with the 200 ms promise. A page needs very little work, but it shares Node.js with every segment and upload.',
			'[[Transcoding]] converts footage into a playable format. Here, one 40 MB conversion occupies the app for as long as twenty page requests. That shared processor can become the [[bottleneck]].',
		],
		action: 'Next',
	},
	{
		title: 'A larger server or a second one?',
		example: {
			headers: ['Node.js', 'Page p95', 'Bill/hr'],
			rows: [['2×', '105 ms', '$43.64'], ['Target', '≤200 ms', '≤$48']],
			decision: 'A single larger app fits at launch. What happens if it fails?',
		},
		paragraphs: [
			'A larger app removes the wait behind uploads. At 3× the school would exceed its budget.',
			'Two smaller apps behind NGINX can share traffic if each reaches both stores. A larger database alone leaves the conversion work on Node.js.',
		],
		action: 'Back to the board',
	},
];

function coachFirstDesign({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (!everyAppReaches(board, 'db') || !everyAppReaches(board, 'object')) return [{
		title: 'Not quite: a store is missing',
		paragraphs: ['Every Node.js server needs a cable to PostgreSQL for watch pages and to S3 for segments and uploads. Drag from each app’s rim to both stores.'],
		action: backToBoard,
	}];
	const page = metrics[m.pageP95], cost = metrics[m.cost];
	if (cost !== undefined && cost > 48) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'Watch pages were ' + ms(page) + ' at the 95th percentile, but the site costs $' + cost + ' an hour, above the school’s $48.',
			'S3 egress for the segments is billed on top of the machines. Choose the smallest design that keeps pages within 200 ms.',
		],
		action: backToBoard,
	}];
	if (page !== undefined && !(page <= 200)) return busyApp.slice(0, 1).map(p => ({ ...p, title: 'Not quite: watch pages took ' + ms(page), action: backToBoard }));
}

function debriefFirstDesign({ board, metrics }: GuideContext): string | undefined {
	const page = metrics[m.pageP95], cost = metrics[m.cost], egress = metrics[m.egress];
	if (page === undefined || cost === undefined) return;
	const design = apps(board).length > 1 ? 'Two Node.js servers' : 'A larger Node.js';
	return design + ' brought watch pages to ' + ms(page) + ' at the 95th percentile, for $' + cost + ' an hour. $' + egress +
		' of that is S3 egress, at this viewing rate. Hold on to that number: it comes back when a video goes viral.';
}

const firstOf = (tool: Tool) => (board: Installation) => tools(board, tool)[0];
/** RabbitMQ hands jobs to an FFmpeg that stores in S3. */
const queueReachesWorkers = (board: Installation) =>
	tools(board, 'queue').some(queue => tools(board, 'encode').some(encode => linked(board, queue, encode)));
const workersStore = (board: Installation) =>
	tools(board, 'encode').length > 0 && tools(board, 'encode').every(encode => tools(board, 'object').some(store => linked(board, encode, store)));

const uploadsOpening: StoryPage[] = [
	{
		title: 'Lina switches to 4K',
		paragraphs: [
			'The launch brought more teachers. They send 120 MB clips now. During three hand-in windows, uploads jump from two to six per second. That averages three per second.',
			'Ari still wants to watch breakfast recipes while those files arrive. Watch the amber markers at 3, 10 and 18 seconds.',
		],
		action: 'Next',
	},
	{
		title: 'Two deadlines for one upload',
		paragraphs: [
			'Lina needs an [[acknowledgement]] that her upload arrived. Ari needs a playable file. Keep p95 within one second for replies and ten seconds for readiness.',
			'Lose no uploads and leave at most five processing at the end. Keep the 200 ms page and 300 ms segment targets for $56/hr.',
		],
		action: 'Test the launch design',
	},
];

const transcoding: StoryPage[] = [
	{
		title: 'Who should convert Lina’s upload?',
		paragraphs: [
			'Converting each clip on Node.js costs about sixty page requests. Even 4× struggles. Using the teacher’s device would make her wait depend on its speed.',
			'Let Node.js acknowledge the job once RabbitMQ accepts it. FFmpeg can finish the conversion in the background and write to S3.',
			'Lina needs a processing status until then. Check [[Uploads still processing]] to see whether quick replies hide a growing backlog.',
		],
		action: 'Add RabbitMQ',
	},
];

const slots: StoryPage[] = [
	{
		title: 'Move the budget with the work',
		paragraphs: [
			'One FFmpeg slot handles one clip at a time for about 0.7 s. Two slots at 1× can finish fewer than three clips a second. A queue can absorb a surge, but cannot fix that average deficit.',
			'Four slots can drain the queue between waves. One 2× worker and two 1× workers both provide four. Where could you cut spending to pay for them?',
		],
		action: 'Size the workers',
	},
];

function coachUploads({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (!everyAppReaches(board, 'queue') || !queueReachesWorkers(board) || !workersStore(board)) return [{
		title: 'Not quite: the jobs have nowhere to go',
		paragraphs: ['Every Node.js needs a cable to RabbitMQ, RabbitMQ needs a cable to FFmpeg, and FFmpeg needs a cable to S3 to store what it made. A queue with no workers only collects jobs.'],
		action: backToBoard,
	}];
	const backlog = metrics[m.uploadsProcessing], cost = metrics[m.cost], ready = metrics[m.readyP95];
	if (backlog !== undefined && backlog > 5) return [{
		title: 'Not quite: FFmpeg falls behind',
		paragraphs: [
			backlog + ' uploads were still waiting or transcoding at the end of the replay.',
			'Each FFmpeg level has two slots, and a 120 MB clip keeps a slot busy for about 0.7 s. Three clips a second need more than two slots. Set FFmpeg to 2×, or add a second FFmpeg on the same queue.',
		],
		action: backToBoard,
	}];
	if (cost !== undefined && cost > 56) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'The site costs $' + cost + ' an hour, above the school’s $56. Node.js no longer transcodes, so it no longer needs to be large.',
			'Set Node.js back to 1× and spend the money on FFmpeg instead.',
		],
		action: backToBoard,
	}];
	if (ready !== undefined && ready > 10) return [{
		title: 'Not quite: videos take too long',
		paragraphs: ['95% of videos were ready only after ' + ready + ' s. Give FFmpeg more slots so jobs wait less in the queue.'],
		action: backToBoard,
	}];
}

function debriefUploads({ metrics }: GuideContext): string | undefined {
	const reply = metrics[m.uploadP95], ready = metrics[m.readyP95];
	if (reply === undefined || ready === undefined) return;
	return '95% of upload acknowledgements arrived in ' + ms(reply) + ', and 95% of videos were ready to play within ' + ready +
		' s. That gap is the price of the queue: the site must show a new video as processing until FFmpeg has stored it.';
}

/** Viewers enter through Cloudflare: every fiber cables only to a CDN, and the CDN reaches Node.js. */
const cdnInFront = (board: Installation) => {
	const fibers = tools(board, 'fiber'), cdns = tools(board, 'cdn');
	return cdns.length > 0 && fibers.every(fiber => board.links.some(([from, to]) => from === fiber.id && cdns.some(cdn => cdn.id === to)) &&
		!apps(board).some(app => linked(board, fiber, app))) && cdns.some(cdn => apps(board).some(app => linked(board, cdn, app)));
};
const cacheInFront = (board: Installation) =>
	everyAppReaches(board, 'cache') && tools(board, 'cache').some(cache => tools(board, 'db').some(db => linked(board, cache, db)));

const viralOpening: StoryPage[] = [
	{
		title: 'Ari shares the bread lesson',
		paragraphs: [
			'Three newsletters link to Lina’s recipe. The site sees five times the usual viewing traffic on average, and four in five requests are for her lesson.',
			'That one popular video is a [[hot key]]. Compare watch pages and segments during each newsletter wave. Which work repeats?',
		],
		action: 'Next',
	},
	{
		title: 'Keep the lesson playing',
		paragraphs: [
			'Keep page p95 within 200 ms, segment p95 within 300 ms and upload replies within one second at p95. Lose no uploads and leave at most five processing.',
			'You have [[$70/hr]]. Look at storage egress as well as the equipment bill.',
		],
		action: 'Test the rush',
	},
];

const hotKey: StoryPage[] = [
	{
		title: 'One popular video, two different costs',
		paragraphs: [
			'A bigger app would still fetch the same segments from S3. In this design the CDN handles footage while titles, uploads and view events still reach Node.js.',
		],
		example: {
			headers: ['Cache', 'Reuses', 'Saves'],
			rows: [['Cloudflare', 'Segments', 'S3 egress'], ['Redis', 'Titles', 'SQL reads']],
			decision: 'The first segment still needs a trip through the app. A title can go stale after an edit. Four in five requests reuse this lesson, so both caches earn their keep.',
		},
		action: 'Add Cloudflare',
	},
];

function coachViral({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (!cdnInFront(board)) return [{
		title: 'Not quite: viewers skip Cloudflare',
		paragraphs: ['Public fiber must cable only to Cloudflare, and Cloudflare to Node.js. While the fiber still cables straight to Node.js, half the viewers bypass the copies.'],
		action: backToBoard,
	}];
	const page = metrics[m.pageP95], cost = metrics[m.cost];
	if (page !== undefined && !(page <= 200) && !cacheInFront(board)) return [{
		title: 'Not quite: PostgreSQL still reads the hot row every time',
		paragraphs: ['Cloudflare answers segments, but watch pages still reach PostgreSQL. Put Redis between Node.js and PostgreSQL.'],
		action: backToBoard,
	}];
	if (page !== undefined && !(page <= 200)) return [{
		title: 'Not quite: watch pages took ' + ms(page),
		paragraphs: ['Node.js handles five times yesterday’s pages. Set it to 2× so pages stop waiting in its queue.'],
		action: backToBoard,
	}];
	if (cost !== undefined && cost > 70) return [{
		title: 'Not quite: over budget',
		paragraphs: ['The site costs $' + cost + ' an hour, above $70. Copies are cheaper than bigger machines: keep Cloudflare and Redis, and trim the rest.'],
		action: backToBoard,
	}];
}

function debriefViral({ metrics }: GuideContext): string | undefined {
	const segment = metrics[m.segmentP95], egress = metrics[m.egress];
	if (segment === undefined || egress === undefined) return;
	return 'Segment p95 was ' + ms(segment) + ' and S3 egress cost $' + egress +
		' an hour. Reusing the same segments let Ari share the lesson without a fresh storage request for every play.';
}

const logCounts = (board: Installation) =>
	tools(board, 'log').some(log => tools(board, 'report').some(report => linked(board, log, report)));

const viewsOpening: StoryPage[] = [
	{
		title: 'Did Ari’s play count?',
		paragraphs: [
			'Lina wants to see how many people watched. The team adds one to a PostgreSQL counter on each play. With modest traffic this gives a current total using the existing database.',
			'Three more waves arrive. Of 120 plays per second on average, about 96 update the very same row.',
		],
		action: 'Next',
	},
	{
		title: 'How fresh is fresh enough?',
		paragraphs: [
			'Lina can wait [[10 seconds]] for a view to count. Keep failures at or below 1%, page p95 within 200 ms and segment p95 within 300 ms.',
			'Lose no uploads and leave at most five processing. Stay within [[$85/hr]]. Check the Views row in the result.',
		],
		action: 'Test the counter',
	},
];

const hotRow: StoryPage[] = [
	{
		title: 'A line for one row',
		paragraphs: [
			'A [[row lock]] makes the next writer wait until the current update commits. In this model an increment holds the row for 15 ms. That allows about 66 updates per second against 96 arrivals.',
			'More database cores help different rows run in parallel. They cannot let two writers hold this same lock. Check for lock waits in the slowest requests.',
		],
		action: 'Next',
	},
	{
		title: 'Would a delayed total work?',
		paragraphs: [
			'Node.js appends each play to Kafka, an [[event log]] that keeps the sequence of plays. ClickHouse can then add them up in groups. This site uses one second of events per [[batch]].',
			'It costs two extra services. Ari may refresh before the next batch and see the previous total for another second. This [[eventual consistency]] fits Lina’s ten-second limit. A live auction would need a different promise.',
		],
		action: 'Add Kafka',
	},
];

function coachViews({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (!everyAppReaches(board, 'log')) return [{
		title: 'Not quite: views still go to PostgreSQL',
		paragraphs: ['Connect every Node.js to Kafka. While Node.js has no event log, it increments the row in PostgreSQL.'],
		action: backToBoard,
	}];
	if (!logCounts(board)) return [{
		title: 'Not quite: nobody reads Kafka',
		paragraphs: ['Kafka holds every view, but nothing counts them, so the counts never move. Connect Kafka to ClickHouse.'],
		action: backToBoard,
	}];
	const cost = metrics[m.cost];
	if (cost !== undefined && cost > 85) return [{
		title: 'Not quite: over budget',
		paragraphs: ['The site costs $' + cost + ' an hour, above $85. With views off PostgreSQL, nothing else needs to grow.'],
		action: backToBoard,
	}];
}

function debriefViews({ metrics }: GuideContext): string | undefined {
	const counted = metrics[m.viewsCounted], delay = metrics[m.countDelay];
	if (counted === undefined || delay === undefined) return;
	return 'Lina’s dashboard counted ' + counted + ' views. The longest measured delay was ' + delay +
		' s. Batching trades a short wait for fewer updates to the same row.';
}

const siteOf = (node: Installed) => node.settings.site ?? 'Site A';
const appIn = (site: string) => (board: Installation) => apps(board).find(app => siteOf(app) === site);
/** Every place the Site A Node.js sends work, the Site B one does too, and Cloudflare reaches it. */
const secondAppWired = (board: Installation) => {
	const first = appIn('Site A')(board), second = appIn('Site B')(board);
	if (!first || !second) return false;
	const sends = board.links.filter(([from]) => from === first.id).map(([, to]) => to);
	return sends.every(to => board.links.some(([from, target]) => from === second.id && target === to)) &&
		board.links.some(([from, to]) => to === second.id && tools(board, 'cdn').some(cdn => cdn.id === from));
};
const backupTargets: readonly [Tool, string, string][] = [
	['db', 'PostgreSQL', 'read metadata'],
	['cache', 'Redis', 'reuse cached titles'],
	['object', 'Amazon S3', 'fetch video segments'],
	['queue', 'RabbitMQ', 'accept uploads'],
	['log', 'Kafka', 'record plays'],
];
const backupLinks = backupTargets.map(([tool, name, reason]): ScriptedObjective => ({
	id: 'backup-' + tool,
	title: 'Connect Site B to ' + name,
	detail: 'Connect the Site B app to [[' + name + ']] to ' + reason + '.',
	done: ({ board }) => {
		const a = appIn('Site A')(board), b = appIn('Site B')(board);
		return !!a && !!b && tools(board, tool).every(target => !linked(board, a, target) || linked(board, b, target));
	},
	cue: { kind: 'connect', from: appIn('Site B'), to: board => tools(board, tool).find(target => { const a = appIn('Site A')(board), b = appIn('Site B')(board); return a && b && linked(board, a, target) && !linked(board, b, target); }) },
}));

const replicaInB = (board: Installation) => tools(board, 'replica').find(replica => siteOf(replica) === 'Site B');
const replicaServes = (board: Installation) => {
	const replica = replicaInB(board);
	return !!replica && tools(board, 'db').some(db => linked(board, db, replica)) && apps(board).every(app => linked(board, app, replica));
};

const drillOpening: StoryPage[] = [
	{
		title: 'A power cut during breakfast',
		paragraphs: [
			'Copper Pot schedules a resilience test. Ari wants to keep watching even if a whole [[failure domain]], a group of machines sharing power, goes offline.',
			'In this drill Cloudflare, S3 and the managed job and analytics services span both sites. The app, Redis and database start in Site A.',
		],
		action: 'Next',
	},
	{
		title: 'Two outages, one rehearsal',
		paragraphs: [
			'Site A loses power from [[6 to 12 s]]. Site B goes offline from [[16 to 22 s]]. Follow the four timeline markers to see each loss and recovery.',
			'Keep failures at or below 5% and both page and segment p95 within 300 ms. The budget is [[$120/hr]].',
		],
		action: 'Run the drill',
	},
];

const zones: StoryPage[] = [
	{
		title: 'What survives Site A?',
		paragraphs: [
			'Two apps on the same power supply can survive one server crash. Neither can serve breakfast viewers during a blackout.',
			'With an app at each site, Cloudflare can route to the survivor. Which of its dependencies also need a second home?',
		],
		action: 'Next',
	},
	{
		title: 'Ari still needs the title',
		example: {
			headers: ['Site B', 'Bill/hr', 'Page p95'],
			rows: [['3× replica', '$115.81', '80 ms'], ['1× + Redis', '$106.81', '79 ms']],
			decision: 'Both designs pass this example drill. Which one depends on repeated reads?',
		},
		paragraphs: [
			'Site A takes Redis down with it. Site B’s [[read replica]] must handle every title lookup unless you also provide a local cache.',
			'A recent edit may still be in transit. The drill tests viewing during an outage, so the replica stays read-only.',
		],
		action: 'Add a second Node.js',
	},
];

function coachDrill({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (!appIn('Site B')(board)) return [{
		title: 'Not quite: nothing serves from Site B',
		paragraphs: ['Every Node.js is in Site A, so the first outage takes the whole site down. Open a Node.js and set its Serving site to Site B.'],
		action: backToBoard,
	}];
	if (!appIn('Site A')(board)) return [{
		title: 'Not quite: nothing serves from Site A',
		paragraphs: ['Every Node.js is in Site B, so the second outage takes the whole site down. Keep one Node.js in each site.'],
		action: backToBoard,
	}];
	if (!secondAppWired(board)) return [{
		title: 'Not quite: the Site B Node.js is missing cables',
		paragraphs: ['Cloudflare must connect to it, and it must connect to everything the Site A Node.js uses: PostgreSQL, Redis, S3, RabbitMQ and Kafka.'],
		action: backToBoard,
	}];
	if (!replicaServes(board)) return [{
		title: 'Not quite: watch pages lose their database',
		paragraphs: ['While Site A is dark, PostgreSQL is too. Add a PostgreSQL replica, set it to Site B, connect PostgreSQL to it, and connect every Node.js to it.'],
		action: backToBoard,
	}];
	const page = metrics[m.pageP95], cost = metrics[m.cost];
	if (page !== undefined && !(page <= 300)) return [{
		title: 'Not quite: the replica is swamped',
		paragraphs: ['While Site A is dark, its Redis is too, so every watch page reaches the replica. Add a Redis in Site B and connect both Node.js servers to it, or set the replica to 3×.'],
		action: backToBoard,
	}];
	if (cost !== undefined && cost > 120) return [{
		title: 'Not quite: over budget',
		paragraphs: ['The site costs $' + cost + ' an hour, above $120. A Redis in Site B or a 3× replica is enough; you do not need both.'],
		action: backToBoard,
	}];
}

function debriefDrill({ metrics }: GuideContext): string | undefined {
	const failed = metrics[m.failed];
	if (failed === undefined) return;
	return 'Across both outages, ' + failed + '% of requests failed. Redundancy kept the site available, though requests already in flight could still be lost.';
}

const reviewOpening: StoryPage[] = [
	{
		title: 'Copper Pot’s final review',
		paragraphs: [
			'The school has three questions about costs, delays and failures. Then you’ll test the whole site. Lina uploads in 4K, viewers stream and generate counts, and the team repeats the drill. This time A is down from 8 to 14 s and B from 20 to 26 s.',
			'Finance asks for a monthly estimate. The simulation multiplies the hourly rate by 730. Stay within [[$90,000/month]].',
		],
		action: 'Next',
	},
	{
		title: 'What happens to the slowest viewers?',
		paragraphs: [
			'The review tests [[tail latency]]. A page or segment [[p99]] of 500 ms means at least 99% finish within half a second. A good average can hide a slow tail.',
			'Keep upload p95 within one second for replies and ten seconds for readiness. Count views within ten seconds and keep failures at or below 5%.',
		],
		action: 'Answer the questions',
	},
];

function debriefReview({ metrics }: GuideContext): string | undefined {
	const monthly = metrics[m.monthly];
	const act = videoActById.get('video-debrief');
	if (monthly === undefined || !act) return;
	const card = scorecardAreas.map(({ area, metrics: names }) => area + ': ' + grade(act, metrics, names)).join(' · ');
	return 'Interviewer’s scorecard. ' + card + '. Your site costs about $' + monthly.toLocaleString('en-US') +
		' a month. The reference design with a second Redis costs about $78,000. Which cost would change first if Ari started watching twice as many videos?';
}

export const videoScripts: Readonly<Record<string, GuidedScript>> = {
	'video-first-design': {
		guideInspector: true,
		opening,
		lesson: [...opening, ...storage, ...busyApp],
		complete: 'The first design serves pages, segments and uploads within budget. Select Next goal in the result: the teachers have bought new cameras.',
		coach: coachFirstDesign,
		debrief: debriefFirstDesign,
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Trace the cable from Public fiber to Node.js.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'mix',
				title: 'Estimate: what will the site serve most?',
				detail: 'Each second viewers fetch 36 segments of 2 MB and 24 small watch pages. Teachers upload 40 MB every 2.5 seconds. Which requests carry the most bytes?',
				done: answered('mix', 1),
				cue: { kind: 'choice', answer: 1, options: ['Uploads', 'Video segments', 'Watch pages'], explain: [
					'Uploads are big, but rare: 0.4 a second × 40 MB is 16 MB/s. Viewers far outnumber teachers.',
					'Right. 36 segments a second × 2 MB is 72 MB/s, against 16 MB/s of uploads and almost nothing for pages. This workload is read-heavy.',
					'Watch pages are the most frequent request after segments, but each is a few kilobytes of metadata.',
				] },
			},
			{
				id: 'storage',
				title: 'Estimate: new video per day',
				detail: 'A 40 MB upload every 2.5 seconds, around the clock. Roughly how much new video arrives each day?',
				done: answered('storage', 1),
				cue: { kind: 'choice', answer: 1, options: ['About 14 GB', 'About 1.4 TB', 'About 140 TB'], explain: [
					'Too small by a factor of a hundred. 0.4 uploads a second is about 35,000 a day.',
					'Right. 0.4 × 86,400 s ≈ 35,000 uploads × 40 MB ≈ 1.4 TB a day, and about 500 TB a year. How would you back up all that footage?',
					'Too large by a factor of a hundred. 0.4 uploads a second is about 35,000 a day, not 3.5 million.',
				] },
			},
			{
				id: 'egress',
				title: 'Estimate: what does serving video cost?',
				detail: 'S3 egress, the data sent out of storage, costs $0.05 per GB here. At 72 MB a second of segments, roughly what is the egress bill per hour?',
				done: answered('egress', 1),
				cue: { kind: 'choice', answer: 1, options: ['About $1', 'About $13', 'About $130'], explain: [
					'Too low. 72 MB/s for an hour is about 250 GB.',
					'Right. 72 MB/s × 3,600 s ≈ 250 GB an hour × $0.05 ≈ $13 an hour, more than PostgreSQL costs. Egress grows with viewers, not with machines.',
					'Too high. 72 MB/s for an hour is about 250 GB, not 2.5 TB.',
				] },
			},
			{
				id: 'add-db',
				title: 'Add PostgreSQL',
				detail: 'Place PostgreSQL for the video records.',
				done: ({ board }) => tools(board, 'db').length > 0,
				cue: { kind: 'build', tool: 'db', near: 'app' },
				intro: storage,
			},
			{
				id: 'wire-db',
				title: 'Connect Node.js to PostgreSQL',
				detail: 'Drag a cable from Node.js to PostgreSQL, so watch pages can read their metadata.',
				done: ({ board }) => everyAppReaches(board, 'db'),
				cue: { kind: 'connect', from: missingLink('db'), to: 'db' },
			},
			{
				id: 'add-object',
				title: 'Add Amazon S3',
				detail: 'Place Amazon S3 beside the app.',
				done: ({ board }) => tools(board, 'object').length > 0,
				cue: { kind: 'build', tool: 'object', near: 'app' },
			},
			{
				id: 'wire-object',
				title: 'Connect Node.js to S3',
				detail: 'Connect Node.js to Amazon S3 for both uploads and playback.',
				done: ({ board }) => everyAppReaches(board, 'object'),
				cue: { kind: 'connect', from: missingLink('object'), to: 'object' },
			},
			{
				id: 'rehearse',
				title: 'Rehearse launch day',
				detail: 'Select Measure. Which takes longer than promised, opening a page or fetching a segment?',
				done: measured(m.failed),
				cue: { kind: 'measure' },
			},
			{
				id: 'room',
				title: 'Give Node.js room',
				detail: 'Open Node.js and set Capacity to 2×, or add a load balancer with a second Node.js wired to both stores.',
				done: ({ board }) => appRoom(board),
				cue: { kind: 'inspect', station: firstApp, point: capacityPoint },
				intro: busyApp,
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Measure again. Compare page p95 with the first run and check the hourly bill.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'video-uploads': {
		guideInspector: true,
		opening: uploadsOpening,
		lesson: [...uploadsOpening, ...transcoding, ...slots],
		complete: 'Uploads get an acknowledgement at once and FFmpeg keeps up. Select Next goal in the result: one video is about to go viral.',
		coach: coachUploads,
		debrief: debriefUploads,
		objectives: [
			{
				id: 'rehearse',
				title: 'Rehearse with 4K uploads',
				detail: 'Select Measure. Compare the time until Lina gets a reply with the time until Ari can press play.',
				done: measured(m.failed),
				cue: { kind: 'measure' },
			},
			{
				id: 'add-queue',
				title: 'Add RabbitMQ',
				detail: 'Place RabbitMQ between the app and the conversion workers.',
				done: ({ board }) => tools(board, 'queue').length > 0,
				cue: { kind: 'build', tool: 'queue', near: 'app' },
				intro: transcoding,
			},
			{
				id: 'wire-queue',
				title: 'Send uploads to RabbitMQ',
				detail: 'Connect Node.js to RabbitMQ to hand off the slow step.',
				done: ({ board }) => everyAppReaches(board, 'queue'),
				cue: { kind: 'connect', from: missingLink('queue'), to: 'queue' },
			},
			{
				id: 'add-encode',
				title: 'Add FFmpeg',
				detail: 'Place FFmpeg for the first two conversion slots.',
				done: ({ board }) => tools(board, 'encode').length > 0,
				cue: { kind: 'build', tool: 'encode', near: 'queue' },
			},
			{
				id: 'wire-encode',
				title: 'Connect RabbitMQ to FFmpeg',
				detail: 'Connect RabbitMQ to FFmpeg so the worker can take jobs.',
				done: ({ board }) => queueReachesWorkers(board),
				cue: { kind: 'connect', from: firstOf('queue'), to: 'encode' },
			},
			{
				id: 'wire-store',
				title: 'Connect FFmpeg to S3',
				detail: 'Drag a cable from FFmpeg to Amazon S3, where finished videos are stored.',
				done: ({ board }) => workersStore(board),
				cue: { kind: 'connect', from: firstOf('encode'), to: 'object' },
			},
			{
				id: 'worker-slots',
				title: 'Make room for each wave',
				detail: 'Set FFmpeg [[Capacity]] to [[2×]] for four conversion slots.',
				done: ({ board }) => tools(board, 'encode').reduce((sum, worker) => sum + worker.level, 0) >= 2,
				cue: { kind: 'inspect', station: firstOf('encode'), point: capacityPoint },
				intro: slots,
			},
			{
				id: 'trim-app',
				title: 'Reassign the budget',
				detail: 'Set Node.js [[Capacity]] to [[1×]]. FFmpeg now handles the slow conversions.',
				done: ({ board }) => apps(board).every(app => app.level === 1),
				cue: { kind: 'inspect', station: board => apps(board).find(app => app.level > 1), point: capacityPoint },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Measure again. Check how many uploads are still processing after the last wave.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'video-viral': {
		guideInspector: true,
		opening: viralOpening,
		lesson: [...viralOpening, ...hotKey],
		complete: 'Cloudflare and Redis absorb the rush within budget. Select Next goal in the result: the teachers want view counts.',
		coach: coachViral,
		debrief: debriefViral,
		objectives: [
			{
				id: 'rehearse',
				title: 'Rehearse the rush',
				detail: 'Select Measure to replay the viral traffic against your current site.',
				done: measured(m.failed),
				cue: { kind: 'measure' },
			},
			{
				id: 'add-cdn',
				title: 'Add Cloudflare',
				detail: 'Place Cloudflare at the entrance to the site.',
				done: ({ board }) => tools(board, 'cdn').length > 0,
				cue: { kind: 'build', tool: 'cdn', near: 'fiber' },
				intro: hotKey,
			},
			{
				id: 'remove-direct',
				title: 'Stop bypassing the CDN',
				detail: 'Disconnect Node.js from [[Public fiber]] so requests go through the edge cache.',
				done: ({ board }) => !tools(board, 'fiber').some(f => apps(board).some(a => linked(board, f, a))),
				cue: { kind: 'disconnect', from: firstOf('fiber'), to: 'app' },
			},
			{
				id: 'edge-entry',
				title: 'Route viewers to the edge',
				detail: 'Connect [[Public fiber]] to Cloudflare to check for cached segments first.',
				done: ({ board }) => tools(board, 'fiber').some(f => tools(board, 'cdn').some(c => linked(board, f, c))),
				cue: { kind: 'connect', from: firstOf('fiber'), to: 'cdn' },
			},
			{
				id: 'cdn-front',
				title: 'Send misses to the app',
				detail: 'Connect Cloudflare to [[Node.js]] so a missing segment can reach storage.',
				done: ({ board }) => cdnInFront(board),
				cue: { kind: 'connect', from: firstOf('cdn'), to: 'app' },
			},
			{
				id: 'app-traffic',
				title: 'Handle the extra pages',
				detail: 'Set Node.js [[Capacity]] to [[2×]]. All watch pages still reach the app.',
				done: ({ board }) => appRoom(board),
				cue: { kind: 'inspect', station: firstApp, point: capacityPoint },
			},
			{
				id: 'add-cache',
				title: 'Add Redis',
				detail: 'Place Redis for titles. A 3× database would exceed the budget.',
				done: ({ board }) => tools(board, 'cache').length > 0,
				cue: { kind: 'build', tool: 'cache', near: 'app' },
			},
			{
				id: 'app-cache',
				title: 'Look up the title',
				detail: 'Connect Node.js to [[Redis]] to reuse popular titles.',
				done: ({ board }) => everyAppReaches(board, 'cache'),
				cue: { kind: 'connect', from: missingLink('cache'), to: 'cache' },
			},
			{
				id: 'cache-front',
				title: 'Fetch a missing title',
				detail: 'Connect Redis to [[PostgreSQL]] for cache misses.',
				done: ({ board }) => cacheInFront(board),
				cue: { kind: 'connect', from: firstOf('cache'), to: 'db' },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Measure again. How did the S3 bill and watch page latency change?',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'video-views': {
		guideInspector: true,
		opening: viewsOpening,
		lesson: [...viewsOpening, ...hotRow],
		complete: 'Views are counted in batches and the pages stay fast. Select Next goal in the result: the cloud provider is planning a zone drill.',
		coach: coachViews,
		debrief: debriefViews,
		objectives: [
			{
				id: 'rehearse',
				title: 'Rehearse with view counts',
				detail: 'Select Measure to replay the viral traffic with a view for every watch.',
				done: measured(m.failed),
				cue: { kind: 'measure' },
			},
			{
				id: 'add-log',
				title: 'Add Kafka',
				detail: 'Place Kafka to take view updates off the hot row.',
				done: ({ board }) => tools(board, 'log').length > 0,
				cue: { kind: 'build', tool: 'log', near: 'app' },
				intro: hotRow,
			},
			{
				id: 'wire-log',
				title: 'Send views to Kafka',
				detail: 'Drag a cable from Node.js to Kafka.',
				done: ({ board }) => everyAppReaches(board, 'log'),
				cue: { kind: 'connect', from: missingLink('log'), to: 'log' },
			},
			{
				id: 'add-report',
				title: 'Add ClickHouse',
				detail: 'Place ClickHouse beside Kafka.',
				done: ({ board }) => tools(board, 'report').length > 0,
				cue: { kind: 'build', tool: 'report', near: 'log' },
			},
			{
				id: 'wire-report',
				title: 'Connect Kafka to ClickHouse',
				detail: 'Drag a cable from Kafka to ClickHouse, so each second’s views are counted.',
				done: ({ board }) => logCounts(board),
				cue: { kind: 'connect', from: firstOf('log'), to: 'report' },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Measure again. Compare lock waits with the delay before a play appears in Lina’s count.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'video-zone-failure': {
		guideInspector: true,
		opening: drillOpening,
		lesson: [...drillOpening, ...zones],
		complete: 'The site rides out both outages within budget. Select Next goal in the result for the final review.',
		coach: coachDrill,
		debrief: debriefDrill,
		objectives: [
			{
				id: 'rehearse',
				title: 'Rehearse the drill',
				detail: 'Select Measure to replay the traffic with Site A, then Site B, losing power.',
				done: measured(m.failed),
				cue: { kind: 'measure' },
			},
			{
				id: 'add-app',
				title: 'Add a second Node.js',
				detail: 'Open Build and place Node.js.',
				done: ({ board }) => apps(board).length > 1,
				cue: { kind: 'build', tool: 'app', near: 'app' },
				intro: zones,
			},
			{
				id: 'app-site',
				title: 'Move it to Site B',
				detail: 'Set the new app’s [[Serving site]] to [[Site B]] so it survives the first outage.',
				done: ({ board }) => !!appIn('Site B')(board) && !!appIn('Site A')(board),
				cue: { kind: 'inspect', station: board => apps(board)[apps(board).length - 1], point: 'policy:site' },
			},
			{
				id: 'app-size',
				title: 'Carry the full load',
				detail: 'Set the Site B app’s [[Capacity]] to [[2×]] so it can serve viewers alone.',
				done: ({ board }) => (appIn('Site B')(board)?.level ?? 0) >= 2,
				cue: { kind: 'inspect', station: appIn('Site B'), point: capacityPoint },
			},
			{
				id: 'edge-backup',
				title: 'Route to the surviving app',
				detail: 'Connect Cloudflare to the [[Site B]] Node.js for failover.',
				done: ({ board }) => tools(board, 'cdn').some(cdn => apps(board).some(app => siteOf(app) === 'Site B' && linked(board, cdn, app))),
				cue: { kind: 'connect', from: firstOf('cdn'), to: appIn('Site B') },
			},
			...backupLinks,
			{
				id: 'add-replica',
				title: 'Add a replica in Site B',
				detail: 'Place a [[PostgreSQL replica]] to keep a second copy of the titles.',
				done: ({ board }) => tools(board, 'replica').length > 0,
				cue: { kind: 'build', tool: 'replica', near: 'db' },
			},
			{
				id: 'replica-site',
				title: 'Keep the copy online',
				detail: 'Set the replica’s [[Serving site]] to [[Site B]] so it survives loss of the primary.',
				done: ({ board }) => !!replicaInB(board),
				cue: { kind: 'inspect', station: firstOf('replica'), point: 'policy:site' },
			},
			{
				id: 'replica-source',
				title: 'Copy the metadata',
				detail: 'Connect PostgreSQL to the [[replica]] to supply its data.',
				done: ({ board }) => tools(board, 'db').some(db => tools(board, 'replica').some(r => siteOf(r) === 'Site B' && linked(board, db, r))),
				cue: { kind: 'connect', from: firstOf('db'), to: replicaInB },
			},
			{
				id: 'replica-wired',
				title: 'Give both apps a fallback',
				detail: 'Connect this Node.js to the [[replica]] so it can read titles during an outage.',
				done: ({ board }) => replicaServes(board),
				cue: { kind: 'connect', from: board => apps(board).find(app => !tools(board, 'replica').some(r => siteOf(r) === 'Site B' && linked(board, app, r))), to: replicaInB },
			},
			{
				id: 'replica-size',
				title: 'Handle reads without Site A',
				detail: 'Set replica [[Capacity]] to [[3×]] for uncached reads, or connect both apps to a Site B Redis.',
				done: ({ board }) => (replicaInB(board)?.level ?? 0) >= 3 || tools(board, 'cache').some(cache => siteOf(cache) === 'Site B' && apps(board).every(app => linked(board, app, cache))),
				cue: { kind: 'inspect', station: replicaInB, point: capacityPoint },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Measure again. Check the slowest pages during each outage and the cost of keeping both sites ready.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'video-debrief': {
		guideInspector: true,
		opening: reviewOpening,
		lesson: reviewOpening,
		complete: 'You designed, scaled and defended a video site. That is the whole interview.',
		debrief: debriefReview,
		objectives: [
			{
				id: 'budget',
				title: 'Question: the budget is cut',
				detail: '“Finance cuts the budget by a third next quarter. What do you remove first, and what does it cost the school?”',
				done: answered('budget', 1),
				cue: { kind: 'choice', answer: 1, options: ['Cloudflare', 'The Site B copies', 'Kafka and ClickHouse'], explain: [
					'Cloudflare looks like a line item, but it answers most segments. Without it, S3 egress and Node.js load jump, and the bill goes up.',
					'Right. The Site B copies cost money every hour. Removing them saves rent but leaves no fallback. Say what it costs: during an outage, the site is down until Site A returns. That is the school’s call, not yours.',
					'Without them, views go back to incrementing the bread video’s row, so writers contend for the same lock again.',
				] },
			},
			{
				id: 'processing',
				title: 'Question: stuck processing',
				detail: '“A teacher says her new video has said ‘processing’ for ten minutes. Where do you look first?”',
				done: answered('processing', 0),
				cue: { kind: 'choice', answer: 0, options: ['RabbitMQ’s queue depth and FFmpeg’s slots', 'Cloudflare’s cache', 'The PostgreSQL replica'], explain: [
					'Right. A video is processing until FFmpeg has stored it. A growing queue suggests too little capacity. If it’s empty, check running jobs, failures and storage.',
					'Cloudflare only serves finished segments. It never sees a video that is still transcoding.',
					'The replica copies metadata. The upload already has its acknowledgement; the transcode is the slow part.',
				] },
			},
			{
				id: 'counts',
				title: 'Question: my view did not count',
				detail: '“A viewer watches a video and refreshes the page, but the view count has not moved. Is that a bug?”',
				done: answered('counts', 2),
				cue: { kind: 'choice', answer: 2, options: ['Yes: Kafka lost the view', 'Yes: Redis is serving an old page', 'No: views are counted in batches'], explain: [
					'A brief delay alone cannot prove loss. Check the next batch before investigating missing events.',
					'Redis may hold the page briefly, but the count itself only changes when ClickHouse adds the batch.',
					'Right. ClickHouse adds each second’s views in one batch, so a count is a second or two behind. That is eventual consistency, and it is the price of never locking the hot row. Say so in the interview.',
				] },
			},
			{
				id: 'measure',
				title: 'Run everything at once',
				detail: 'Select Measure. The result grades each part of your design on the interviewer’s scorecard.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};
