// Make a video site (Senior capstone): one design interview played as acts on one board.
// Written to the quality bar in docs/game/curriculum.md and the capstone format in docs/game/senior-capstones.md:
// story, requirements, a first design, measure, then a twist with options.
import type { Installation, Installed, Tool } from './equipment';
import type { GuideContext, GuidedScript, StoryPage } from './guided-scripts';
import { capacityField } from './workshop-design';
import { videoActById, videoMetrics as m } from './video-acts';
import { grade, scorecardAreas } from './video-plan';

const backToBoard = 'Back to the board';
const capacityPoint = 'policy:' + capacityField;

const tools = (board: Installation, tool: Tool) => board.nodes.filter(node => node.tool === tool);
const linked = (board: Installation, from: Installed, to: Installed) =>
	board.links.some(([a, b]) => a === from.id && b === to.id);
const apps = (board: Installation) => tools(board, 'app');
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
			'Copper Pot teaches cooking online. Until now its recipe videos sat behind a login, and the few hundred students watched them on a single Node.js server.',
			'Next week the school opens every video to the public, and its teachers want to upload new ones every day. They have hired you to design the site.',
			'This is a design interview played for real. You start from a near-empty floor, settle the requirements, build a first design, and then defend it as the site grows.',
		],
		action: 'Take a look',
	},
];

const requirements: StoryPage[] = [
	{
		title: 'Settle the requirements first',
		paragraphs: [
			'Before drawing a single box, a good designer asks what the site must do and how big it will get. The answers decide where data lives and what costs money.',
			'The school’s numbers: 24 viewers a second open a watch page, 36 a second start a video, each start fetches a 2 MB segment, and a teacher uploads a 40 MB clip every 2.5 seconds.',
			'Answer three quick estimates in the objective panel. Round freely: an interviewer wants the order of magnitude, not the decimals.',
		],
		action: 'Start estimating',
	},
];

const storage: StoryPage[] = [
	{
		title: 'Two kinds of data',
		paragraphs: [
			'A video site keeps two very different things. Each video has a little metadata: its title, teacher, length and view count. And each video has its file: megabytes of footage.',
			'The metadata is small, read on every watch page, and changes now and then. The files are huge, written once and then only read.',
		],
		lists: [
			{
				heading: 'PostgreSQL for metadata',
				tone: 'good',
				items: [
					'Small rows, looked up by key on every watch page',
					'Transactions keep titles, teachers and counts consistent',
				],
			},
			{
				heading: 'Object storage for files',
				tone: 'good',
				items: [
					'Amazon S3 keeps any number of large files by key and never runs out of disk',
					'You pay per gigabyte stored and per gigabyte sent out (egress)',
				],
			},
			{
				heading: 'Not a fit',
				items: [
					'Video files inside PostgreSQL bloat every backup and push metadata out of memory',
					'Files on the Node.js disk are lost if the server goes, and a second server cannot see them',
				],
			},
		],
		action: 'Add PostgreSQL',
	},
];

const busyApp: StoryPage[] = [
	{
		title: 'Node.js is doing everything',
		paragraphs: [
			'The design works: pages, segments and uploads all reach their stores. But watch pages are too slow.',
			'Open Node.js and look at its queue. Every request passes through it: watch pages, a stream of 2 MB segments, and uploads it transcodes before storing. Transcoding a 40 MB clip takes as long as twenty watch pages.',
			'PostgreSQL and S3 are barely busy. The bottleneck is the one machine everything shares.',
		],
		action: 'What can I do?',
	},
	{
		title: 'Give Node.js room',
		paragraphs: ['For a first design, the simple fix is enough: more capacity where the queue is. Later acts will move the heavy work elsewhere.'],
		lists: [
			{
				heading: 'A larger Node.js',
				tone: 'good',
				items: ['Set Capacity to 2× on Node.js: one change, and every request gets a faster server'],
			},
			{
				heading: 'Two servers behind a load balancer',
				tone: 'good',
				items: [
					'Add NGINX and a second Node.js: the load is split and one server can fail',
					'Costs a little more: check the hourly cost against the budget',
				],
			},
			{
				heading: 'Not a fit',
				items: ['A larger PostgreSQL or a Redis cache: they speed up a machine that is not the bottleneck'],
			},
		],
		action: backToBoard,
	},
];

function coachFirstDesign({ board, metrics }: GuideContext): StoryPage[] | undefined {
	if (!everyAppReaches(board, 'db') || !everyAppReaches(board, 'object')) return [{
		title: 'Not quite: a store is missing',
		paragraphs: ['Every Node.js server needs a cable to PostgreSQL for watch pages and to S3 for segments and uploads. Open each Node.js and connect its outputs.'],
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
		' of that is S3 egress, and it grows with every viewer. Hold on to that number: it comes back when a video goes viral.';
}

const firstOf = (tool: Tool) => (board: Installation) => tools(board, tool)[0];
/** RabbitMQ hands jobs to an FFmpeg that stores in S3. */
const queueReachesWorkers = (board: Installation) =>
	tools(board, 'queue').some(queue => tools(board, 'encode').some(encode => linked(board, queue, encode)));
const workersStore = (board: Installation) =>
	tools(board, 'encode').length > 0 && tools(board, 'encode').every(encode => tools(board, 'object').some(store => linked(board, encode, store)));

const uploadsOpening: StoryPage[] = [
	{
		title: 'Teachers go 4K',
		paragraphs: [
			'The launch went well, and the teachers have noticed. They bought new cameras and now film every lesson in 4K.',
			'Each upload is now 120 MB instead of 40, and with more teachers on board three arrive every second. Viewers keep coming at the same rate as before.',
			'The school has one more wish: a teacher should get a reply to an upload within a second, and the video should be ready to play within 10 seconds.',
		],
		action: 'Take a look',
	},
];

const transcoding: StoryPage[] = [
	{
		title: 'Uploads crowd out viewers',
		paragraphs: [
			'Watch pages and segments are timing out, and most of them are turned away. Open Node.js: its queue is full.',
			'Node.js transcodes every upload before it replies, and a 120 MB clip takes as long as sixty watch pages. Three a second is more work than Node.js can do, so viewers wait behind teachers.',
			'Yet nobody needs that transcode right now. The teacher only needs to know the upload arrived.',
		],
		action: 'What can I do?',
	},
	{
		title: 'Do the slow work later',
		paragraphs: [
			'A job queue such as RabbitMQ takes work now and hands it out later. Node.js receives the file, puts a transcode job on the queue and replies with a receipt straight away. Workers such as FFmpeg take jobs from the queue one per slot, and store each finished video in S3.',
		],
		lists: [
			{
				heading: 'A queue and workers',
				tone: 'good',
				items: [
					'Teachers get a reply in milliseconds, and viewers stop waiting behind transcodes',
					'Workers can be sized for the uploads, apart from the web servers',
					'A burst of uploads waits in the queue instead of being turned away',
				],
			},
			{
				heading: 'What it costs',
				tone: 'bad',
				items: [
					'A video is not playable the moment its upload replies: the site has to show it as processing',
					'If the workers are too few, the queue grows without end and videos take longer and longer',
				],
			},
			{
				heading: 'Not a fit this time',
				items: [
					'A 4× Node.js still transcodes in the request, and costs more than a small worker',
					'Transcoding in the teacher’s browser saves the server, but phones and old laptops cannot keep up with 4K',
				],
			},
		],
		action: 'Add RabbitMQ',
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
			backlog + ' uploads were still waiting or transcoding when the run ended, and the pile was growing.',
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
	return 'Teachers got a receipt in ' + ms(reply) + ', and 95% of videos were ready to play within ' + ready +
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
		title: 'The bread video',
		paragraphs: [
			'Overnight, one teacher’s ten-minute sourdough lesson went viral. News sites link to it, and people share it everywhere.',
			'Five times as many viewers arrive as yesterday, and four in five of them want that one video. Teachers keep uploading as before.',
			'The school can spend up to $70 an hour while the rush lasts.',
		],
		action: 'Take a look',
	},
];

const hotKey: StoryPage[] = [
	{
		title: 'Everyone wants the same bytes',
		paragraphs: [
			'Every viewer of the bread video asks Node.js for the same watch page and S3 for the same first segments. Node.js and PostgreSQL do the same work hundreds of times a second, and the replies are identical.',
			'When most traffic asks for one thing, keep a copy of that thing close to the viewers. Two copies help here, one for each kind of request.',
		],
		lists: [
			{
				heading: 'Cloudflare for segments',
				tone: 'good',
				items: [
					'A CDN keeps copies of video segments in cities near the viewers, so most never reach your floor',
					'Segments never change once stored, so a copy is never wrong',
					'S3 sends far less, so the egress bill shrinks',
				],
			},
			{
				heading: 'Redis for watch pages',
				tone: 'good',
				items: [
					'The watch page’s title and description sit in memory in front of PostgreSQL',
					'PostgreSQL stops reading the same row hundreds of times a second',
				],
			},
			{
				heading: 'Not a fit this time',
				tone: 'bad',
				items: [
					'A 3× PostgreSQL reads the hot row faster but costs more than Redis, and does nothing for segments',
					'More Node.js alone still asks PostgreSQL and S3 for every request',
				],
			},
		],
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
	return 'Segments came back in ' + ms(segment) + ', most of them from Cloudflare, and S3 egress was only $' + egress +
		' an hour for five times the viewers. A hot key is the easiest load to handle: keep a copy of it.';
}

const logCounts = (board: Installation) =>
	tools(board, 'log').some(log => tools(board, 'report').some(report => linked(board, log, report)));

const viewsOpening: StoryPage[] = [
	{
		title: 'How many people watched?',
		paragraphs: [
			'The bread video made the school famous, and the teachers want to know how they are doing. Every video should show its view count, and the home page should list what is trending.',
			'Your engineer adds the obvious thing: each time someone presses play, Node.js runs UPDATE videos SET views = views + 1 on the video’s row in PostgreSQL.',
			'Viewers keep coming at the viral rate, so 120 views a second arrive, and four in five are for the bread video.',
		],
		action: 'Take a look',
	},
];

const hotRow: StoryPage[] = [
	{
		title: 'One row, one writer at a time',
		paragraphs: [
			'Almost every view times out, and the result names the reason: waiting for the row lock on video 0.',
			'PostgreSQL lets only one transaction change a row at a time. Each increment holds the bread video’s row until it commits, about 15 ms, so the row takes at most about 66 increments a second. Nearly a hundred arrive, and the rest wait in line, each holding a database connection.',
			'A bigger PostgreSQL has more cores, but the row is still one row. The fix is to stop writing it once per view.',
		],
		action: 'What can I do?',
	},
	{
		title: 'Count in batches',
		paragraphs: [
			'Kafka is an event log: Node.js appends a small view event and gets an answer at once, with no lock to wait for. Once a second Kafka hands the views it holds to ClickHouse, which adds a whole batch in one go. The bread video’s count goes up by ninety in one write instead of ninety writes.',
		],
		lists: [
			{
				heading: 'Kafka and ClickHouse',
				tone: 'good',
				items: [
					'Views never wait on a row lock, so they cannot crowd out watch pages',
					'ClickHouse adds up millions of events cheaply, which the trending list needs anyway',
					'Kafka keeps the events, so a new report can replay them later',
				],
			},
			{
				heading: 'What it costs',
				tone: 'bad',
				items: [
					'Counts are a second or two behind: a viewer may not see their own view at once',
					'Two more systems to run and pay for',
				],
			},
			{
				heading: 'Not a fit this time',
				items: [
					'A 3× PostgreSQL costs more and still writes one row one increment at a time',
					'Counting in Redis is fast, but a restart can lose counts, and it does not give you a trending list',
				],
			},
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
	return counted + ' views were counted, each within ' + delay + ' s of the play. A counter that everyone writes is a hot row; batching turns thousands of writes into one a second.';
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
const replicaInB = (board: Installation) => tools(board, 'replica').find(replica => siteOf(replica) === 'Site B');
const replicaServes = (board: Installation) => {
	const replica = replicaInB(board);
	return !!replica && tools(board, 'db').some(db => linked(board, db, replica)) && apps(board).every(app => linked(board, app, replica));
};

const drillOpening: StoryPage[] = [
	{
		title: 'The zone drill',
		paragraphs: [
			'An email from the cloud provider: next Tuesday they will cut power to each data center zone in turn, to prove their customers can survive it.',
			'Every machine on your floor sits in Site A unless you say otherwise. Cloudflare, S3 and your managed RabbitMQ, Kafka, FFmpeg and ClickHouse already run across both sites. Node.js, PostgreSQL and Redis do not.',
			'Site A goes dark from 6 s to 12 s, and Site B from 16 s to 22 s. Viewers should barely notice.',
		],
		action: 'Take a look',
	},
];

const zones: StoryPage[] = [
	{
		title: 'One site is one point of failure',
		paragraphs: [
			'While Site A is dark, Node.js, PostgreSQL and Redis are gone, and every watch page, view and upload fails. Moving them all to Site B only moves the problem to the second outage.',
			'Each part needs a copy in the other site that can carry the load alone. Cloudflare already checks its origins, so it sends viewers to whichever Node.js still answers.',
		],
		lists: [
			{
				heading: 'A second site',
				tone: 'good',
				items: [
					'A Node.js in Site B, cabled to everything the first one uses',
					'A read replica of PostgreSQL in Site B, so watch pages can still read the metadata',
					'The replica must carry every read on its own while Site A’s Redis is dark',
				],
			},
			{
				heading: 'What it costs',
				tone: 'bad',
				items: [
					'You pay for machines that sit half idle until a site fails',
					'Requests in flight on a machine when its power goes are lost; clients retry them',
					'A replica cannot take writes until it is promoted, which the Availability chapter covers',
				],
			},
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
	if (cost !== undefined && cost > 110) return [{
		title: 'Not quite: over budget',
		paragraphs: ['The site costs $' + cost + ' an hour, above $120. A Redis in Site B or a 3× replica is enough; you do not need both.'],
		action: backToBoard,
	}];
}

function debriefDrill({ metrics }: GuideContext): string | undefined {
	const failed = metrics[m.failed];
	if (failed === undefined) return;
	return 'Through both outages only ' + failed + '% of requests failed, all of them in flight on a machine at the moment its power went. Every part now has a copy in the other site that can carry the load alone.';
}

const reviewOpening: StoryPage[] = [
	{
		title: 'The final review',
		paragraphs: [
			'The interviewer leans back. “You started with one Node.js. Let’s see the whole thing at once: the viral viewers, a view for every watch, the 4K uploads, and the zone drill.”',
			'“Then I have three questions about running it.”',
			'The school’s finance team has also set a ceiling: $90,000 a month for the whole site.',
		],
		action: 'Take a look',
	},
];

const followUps: StoryPage[] = [
	{
		title: 'Questions about running it',
		paragraphs: [
			'A design review does not end when the numbers pass. The interviewer wants to hear that you know what each part costs, how it fails, and what a user will notice.',
			'Answer the three questions in the objectives, then run everything at once. A wrong answer explains itself, and you can try again.',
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
		' a month; the interviewer’s reference is the same shape at about $78,000. Each part earned its place: object storage for files, a queue for slow work, copies for hot data, a log for counters, and a second site for failure.';
}

export const videoScripts: Readonly<Record<string, GuidedScript>> = {
	'video-first-design': {
		opening,
		lesson: [...opening, ...requirements, ...storage, ...busyApp],
		complete: 'The first design serves pages, segments and uploads within budget. Select Next goal in the result: the teachers have bought new cameras.',
		coach: coachFirstDesign,
		debrief: debriefFirstDesign,
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Today the Public fiber reaches one Node.js server, and nothing else.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'mix',
				title: 'Estimate: what will the site serve most?',
				detail: '36 viewers a second start a video and 24 open a watch page. One teacher uploads every 2.5 seconds. Which requests carry the most bytes?',
				done: answered('mix', 1),
				cue: { kind: 'choice', answer: 1, options: ['Uploads', 'Video segments', 'Watch pages'], explain: [
					'Uploads are big, but rare: 0.4 a second × 40 MB is 16 MB/s. Viewers far outnumber teachers.',
					'Right. 36 segments a second × 2 MB is 72 MB/s, against 16 MB/s of uploads and almost nothing for pages. Video sites are read-heavy: real ones see around a thousand views per upload.',
					'Watch pages are the most frequent request after segments, but each is a few kilobytes of metadata.',
				] },
				intro: requirements,
			},
			{
				id: 'storage',
				title: 'Estimate: new video per day',
				detail: 'A 40 MB upload every 2.5 seconds, around the clock. Roughly how much new video arrives each day?',
				done: answered('storage', 1),
				cue: { kind: 'choice', answer: 1, options: ['About 14 GB', 'About 1.4 TB', 'About 140 TB'], explain: [
					'Too small by a factor of a hundred. 0.4 uploads a second is about 35,000 a day.',
					'Right. 0.4 × 86,400 s ≈ 35,000 uploads × 40 MB ≈ 1.4 TB a day, and about 500 TB a year. That is far too much for a database or a server disk: files belong in object storage.',
					'Too large by a factor of a hundred. 0.4 uploads a second is about 35,000 a day, not 3.5 million.',
				] },
			},
			{
				id: 'egress',
				title: 'Estimate: what does serving video cost?',
				detail: 'S3 charges about $0.05 for every gigabyte it sends out. At 72 MB a second of segments, roughly what is the egress bill per hour?',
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
				detail: 'Open Build and place PostgreSQL. It keeps each video’s title, teacher and counts.',
				done: ({ board }) => tools(board, 'db').length > 0,
				cue: { kind: 'build', tool: 'db' },
				intro: storage,
			},
			{
				id: 'wire-db',
				title: 'Connect Node.js to PostgreSQL',
				detail: 'Open Node.js and connect its output to PostgreSQL, so watch pages can read their metadata.',
				done: ({ board }) => everyAppReaches(board, 'db'),
				cue: { kind: 'inspect', station: firstApp, point: 'destination' },
			},
			{
				id: 'add-object',
				title: 'Add Amazon S3',
				detail: 'Open Build and place Amazon S3. It keeps the video files.',
				done: ({ board }) => tools(board, 'object').length > 0,
				cue: { kind: 'build', tool: 'object' },
			},
			{
				id: 'wire-object',
				title: 'Connect Node.js to S3',
				detail: 'Open Node.js and connect its output to Amazon S3. Segments are fetched from it, and transcoded uploads are stored in it.',
				done: ({ board }) => everyAppReaches(board, 'object'),
				cue: { kind: 'inspect', station: firstApp, point: 'destination' },
			},
			{
				id: 'rehearse',
				title: 'Rehearse launch day',
				detail: 'Select Measure to replay launch-day viewers and teachers against your design. Watch pages must come back within 200 ms and segments within 300 ms.',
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
				detail: 'Select Measure. Pages within 200 ms, segments within 300 ms, every upload stored, and the whole site within $48 an hour.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'video-uploads': {
		opening: uploadsOpening,
		lesson: [...uploadsOpening, ...transcoding],
		complete: 'Uploads get a receipt at once and FFmpeg keeps up. Select Next goal in the result: one video is about to go viral.',
		coach: coachUploads,
		debrief: debriefUploads,
		objectives: [
			{
				id: 'rehearse',
				title: 'Rehearse with 4K uploads',
				detail: 'Select Measure to replay the new uploads against your first design. Pages within 200 ms, segments within 300 ms, upload replies within a second.',
				done: measured(m.failed),
				cue: { kind: 'measure' },
			},
			{
				id: 'add-queue',
				title: 'Add RabbitMQ',
				detail: 'Open Build and place RabbitMQ. It will hold transcode jobs until a worker is free.',
				done: ({ board }) => tools(board, 'queue').length > 0,
				cue: { kind: 'build', tool: 'queue' },
				intro: transcoding,
			},
			{
				id: 'wire-queue',
				title: 'Send uploads to RabbitMQ',
				detail: 'Open Node.js and connect its output to RabbitMQ. Node.js then queues each upload’s transcode and replies at once.',
				done: ({ board }) => everyAppReaches(board, 'queue'),
				cue: { kind: 'inspect', station: firstApp, point: 'destination' },
			},
			{
				id: 'add-encode',
				title: 'Add FFmpeg',
				detail: 'Open Build and place FFmpeg. Each level of FFmpeg runs two transcodes at a time.',
				done: ({ board }) => tools(board, 'encode').length > 0,
				cue: { kind: 'build', tool: 'encode' },
			},
			{
				id: 'wire-encode',
				title: 'Connect RabbitMQ to FFmpeg',
				detail: 'Open RabbitMQ and connect its output to FFmpeg, so FFmpeg’s slots take jobs from the queue.',
				done: ({ board }) => queueReachesWorkers(board),
				cue: { kind: 'inspect', station: firstOf('queue'), point: 'destination' },
			},
			{
				id: 'wire-store',
				title: 'Connect FFmpeg to S3',
				detail: 'Open FFmpeg and connect its output to Amazon S3, where finished videos are stored.',
				done: ({ board }) => workersStore(board),
				cue: { kind: 'inspect', station: firstOf('encode'), point: 'destination' },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. Replies within a second, 95% of videos ready within 10 s, no backlog building up, and the site within $56 an hour.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'video-viral': {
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
				detail: 'Open Build and place Cloudflare. It keeps copies of video segments near the viewers.',
				done: ({ board }) => tools(board, 'cdn').length > 0,
				cue: { kind: 'build', tool: 'cdn' },
				intro: hotKey,
			},
			{
				id: 'cdn-front',
				title: 'Put Cloudflare in front',
				detail: 'Open Public fiber. Disconnect Node.js and connect Cloudflare, then open Cloudflare and connect it to Node.js.',
				done: ({ board }) => cdnInFront(board),
				cue: { kind: 'inspect', station: firstOf('fiber'), point: 'connections' },
			},
			{
				id: 'add-cache',
				title: 'Add Redis',
				detail: 'Open Build and place Redis. It keeps the hot watch page in memory.',
				done: ({ board }) => tools(board, 'cache').length > 0,
				cue: { kind: 'build', tool: 'cache' },
			},
			{
				id: 'cache-front',
				title: 'Put Redis in front of PostgreSQL',
				detail: 'Connect Node.js to Redis and Redis to PostgreSQL. Node.js then asks Redis first.',
				done: ({ board }) => cacheInFront(board),
				cue: { kind: 'inspect', station: firstOf('cache'), point: 'destination' },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. Pages within 200 ms, segments within 300 ms, uploads flowing, and the site within $70 an hour.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'video-views': {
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
				detail: 'Open Build and place Kafka. Node.js will append views to it instead of writing the row.',
				done: ({ board }) => tools(board, 'log').length > 0,
				cue: { kind: 'build', tool: 'log' },
				intro: hotRow,
			},
			{
				id: 'wire-log',
				title: 'Send views to Kafka',
				detail: 'Open Node.js and connect its output to Kafka.',
				done: ({ board }) => everyAppReaches(board, 'log'),
				cue: { kind: 'inspect', station: firstApp, point: 'destination' },
			},
			{
				id: 'add-report',
				title: 'Add ClickHouse',
				detail: 'Open Build and place ClickHouse. It adds up each batch of views.',
				done: ({ board }) => tools(board, 'report').length > 0,
				cue: { kind: 'build', tool: 'report' },
			},
			{
				id: 'wire-report',
				title: 'Connect Kafka to ClickHouse',
				detail: 'Open Kafka and connect its output to ClickHouse, so each second’s views are counted.',
				done: ({ board }) => logCounts(board),
				cue: { kind: 'inspect', station: firstOf('log'), point: 'destination' },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. Fewer than 1% of requests may fail, views counted within 10 s, and the site within $85 an hour.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'video-zone-failure': {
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
				cue: { kind: 'build', tool: 'app' },
				intro: zones,
			},
			{
				id: 'app-site',
				title: 'Move it to Site B',
				detail: 'Open the new Node.js and set Serving site to Site B. Set its Capacity to match the first one.',
				done: ({ board }) => !!appIn('Site B')(board) && !!appIn('Site A')(board),
				cue: { kind: 'inspect', station: board => apps(board)[apps(board).length - 1], point: 'policy:site' },
			},
			{
				id: 'app-wired',
				title: 'Cable the Site B Node.js',
				detail: 'Connect Cloudflare to it, and connect it to everything the Site A Node.js uses: PostgreSQL, Redis, S3, RabbitMQ and Kafka.',
				done: ({ board }) => secondAppWired(board),
				cue: { kind: 'inspect', station: board => appIn('Site B')(board) ?? firstApp(board), point: 'destination' },
			},
			{
				id: 'add-replica',
				title: 'Add a replica in Site B',
				detail: 'Open Build and place a PostgreSQL replica, then set its Serving site to Site B.',
				done: ({ board }) => !!replicaInB(board),
				cue: { kind: 'build', tool: 'replica' },
			},
			{
				id: 'replica-wired',
				title: 'Let Node.js read from the replica',
				detail: 'Connect PostgreSQL to the replica so it copies the data, and connect every Node.js to the replica.',
				done: ({ board }) => replicaServes(board),
				cue: { kind: 'inspect', station: firstOf('db'), point: 'destination' },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. Fewer than 5% of requests may fail, pages and segments within 300 ms, and the site within $120 an hour.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'video-debrief': {
		opening: [...reviewOpening, ...followUps],
		lesson: [...reviewOpening, ...followUps],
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
					'Right. The Site B copies only earn their keep during a zone outage, so removing them saves money without touching everyday speed. Say what it costs: during an outage, the site is down until Site A returns. That is the school’s call, not yours.',
					'Without them, views go back to incrementing the bread video’s row, and half of all requests time out on its lock.',
				] },
			},
			{
				id: 'processing',
				title: 'Question: stuck processing',
				detail: '“A teacher says her new video has said ‘processing’ for ten minutes. Where do you look first?”',
				done: answered('processing', 0),
				cue: { kind: 'choice', answer: 0, options: ['RabbitMQ’s queue depth and FFmpeg’s slots', 'Cloudflare’s cache', 'The PostgreSQL replica'], explain: [
					'Right. A video is processing until FFmpeg has stored it. A long queue means too few slots; an empty queue means her job failed and needs a retry or a dead-letter queue.',
					'Cloudflare only serves finished segments. It never sees a video that is still transcoding.',
					'The replica copies metadata. The upload already has its receipt; the transcode is the slow part.',
				] },
			},
			{
				id: 'counts',
				title: 'Question: my view did not count',
				detail: '“A viewer watches a video and refreshes the page, but the view count has not moved. Is that a bug?”',
				done: answered('counts', 2),
				cue: { kind: 'choice', answer: 2, options: ['Yes: Kafka lost the view', 'Yes: Redis is serving an old page', 'No: views are counted in batches'], explain: [
					'Kafka keeps every event it acknowledged. The view is there, waiting for the next batch.',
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
