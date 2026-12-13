import type { Installation, Installed, Tool } from './equipment';
import { recipeControl } from './inspector-profiles';
import { dispatchScripts } from './dispatch-scripts';
import { festivalScripts } from './festival-scripts';
import { marketScripts } from './market-scripts';
import { outageScripts } from './outage-scripts';
import { onCallScripts } from './oncall-scripts';
import { packetScripts } from './packet-scripts';
import { videoScripts } from './video-scripts';
import { renderFarmScripts } from './render-farm-scripts';

export interface ObjectiveStep {
	title: string;
	state: 'done' | 'current' | 'todo';
}

/** One page of a story popup. Pages in a sequence share one window and advance with `action`. */
export interface StoryPage {
	title: string;
	paragraphs: string[];
	/** Optional labelled bullet lists, e.g. pros and cons. */
	lists?: { heading: string; tone?: 'good' | 'bad'; items: string[] }[];
	action: string;
}

/** Board facts a scripted objective can read. Everything else comes from the installation. */
export interface GuideContext {
	board: Installation;
	/** The player has panned or zoomed and spent a moment on the board. */
	looked: boolean;
	/** The graded measurement passed. */
	passed: boolean;
	/** Metrics from the latest graded measurement, empty before the first one. */
	metrics: Readonly<Record<string, number>>;
	/** The board as it was measured in that run, for objectives that depend on what was tested. */
	measured?: Installation;
	/** Stations the player opened while they had live or last-run readings to show. */
	inspected?: readonly string[];
	/** The option chosen for each answered `choice` objective, by objective id. */
	answers?: Readonly<Record<string, number>>;
}

export type ObjectiveCue =
	| { kind: 'look' }
	| { kind: 'build'; tool: Tool }
	| { kind: 'inspect'; station: (board: Installation) => Installed | undefined; point: string }
	| { kind: 'measure' }
	/**
	 * A question answered in the objective panel, such as a back-of-envelope estimate in a design interview.
	 * A wrong pick shows its explanation and the player tries again; the right one completes the objective.
	 */
	| { kind: 'choice'; options: readonly string[]; answer: number; explain: readonly string[] };

export interface ScriptedObjective {
	id: string;
	/** Short imperative shown as the objective headline. */
	title: string;
	/** One or two sentences telling the player exactly what to do. */
	detail: string;
	done: (context: GuideContext) => boolean;
	cue: ObjectiveCue;
	/** Story pages shown once, the first time this objective becomes current. */
	intro?: StoryPage[];
}

export interface GuidedScript {
	/** Story pages shown before the board on the first visit. */
	opening: StoryPage[];
	objectives: ScriptedObjective[];
	/** Pages reopened by Review lesson. */
	lesson: StoryPage[];
	/** Shown in the objective panel once every objective is done. */
	complete: string;
	/**
	 * Explains a failed run that completed no objective: what went wrong and which way to go.
	 * Return undefined to fall back to the generic "Not quite" page.
	 */
	coach?: (context: GuideContext) => StoryPage[] | undefined;
	/** A short note on a passing run, about the layout the player actually built. */
	debrief?: (context: GuideContext) => string | undefined;
}

const backToBoard = 'Back to the board';

/** Generic coaching for a failed run the script has no specific explanation for. */
export function notQuite(missedGoal?: string): StoryPage[] {
	return [{
		title: 'Not quite',
		paragraphs: [
			missedGoal ? 'This run missed a goal: ' + missedGoal + '.' : 'This run missed one of the goals.',
			'Check the objective in the top left, adjust the board, and Measure again. Review lesson in the result reopens the explanation.',
		],
		action: backToBoard,
	}];
}

const apps = (board: Installation) => board.nodes.filter(node => node.tool === 'app');
const hasSqliteFile = (node: Installed) => !!node.modules?.some(module => module.art === 'sqlite');
/** Matches the guestbook grader, which counts every standalone primary store as a database server. */
const databaseServers = (board: Installation) => board.nodes.filter(node => node.kind === 'primary');

const sqliteLesson: StoryPage[] = [
	{
		title: 'Is this overkill?',
		paragraphs: [
			'A few weeks in, the guestbook works. Guests leave a handful of notes a day, and one web server handles them easily.',
			'But you are also running a whole separate database server just to hold those notes. It is more than half of the $20/hr bill, and it is one more machine to patch, back up and keep online. You start wondering whether there is something simpler.',
		],
		action: 'Is there?',
	},
	{
		title: 'Meet SQLite',
		paragraphs: [
			'SQLite is a database that runs inside your app as a library. Instead of sending queries over the network to a database server, the app reads and writes one file on its own disk.',
		],
		lists: [
			{
				heading: 'Why it fits here',
				tone: 'good',
				items: [
					'No extra server to pay for, patch or keep online',
					'No network hop between the app and its data',
					'The whole database is one file, easy to back up',
				],
			},
			{
				heading: 'What you give up',
				tone: 'bad',
				items: [
					'Only one write at a time. Fine for a guestbook, painful for a busy shop',
					'The file lives on one machine. A second web server could not see these notes',
				],
			},
		],
		action: 'Let’s try it',
	},
];

const linked = (board: Installation, from: Installed | undefined, to: Installed | undefined) =>
	!!from && !!to && board.links.some(([a, b]) => a === from.id && b === to.id);
const tools = (board: Installation, tool: Tool) => board.nodes.filter(node => node.tool === tool);
const measured = (metric: string) => (context: GuideContext) => context.metrics[metric] !== undefined;

const rehearsalPage: StoryPage = {
	title: 'Measure before you change',
	paragraphs: [
		'It is tempting to buy bigger servers straight away. Experienced engineers first replay realistic traffic and find out where it actually hurts. Otherwise you can spend money on a machine that was never the problem.',
		'Measure replays a recording of launch traffic against your board: shoppers opening product pages, plus a few merchants changing prices and checking their change.',
	],
	action: 'Run the rehearsal',
};

const bottleneckLesson: StoryPage[] = [
	{
		title: 'Shoppers are waiting',
		paragraphs: [
			'Fewer than 1 in 100 shoppers got their page within 200 ms. The site did not crash. Pages loaded eventually, just far too late.',
			'Every product page takes the same path: Public fiber, then Node.js, then a lookup in PostgreSQL, then back. When one server in that path is slower than the rest, requests line up in front of it. That server is the bottleneck, and it sets the pace for everyone.',
			'Here the line forms at PostgreSQL. Node.js hands it lookups faster than it can answer, so each shopper waits behind everyone who arrived first.',
		],
		action: 'What can I do?',
	},
	{
		title: 'Your options',
		paragraphs: ['There are a few common ways to take load off a busy database. The right one depends on what the traffic looks like.'],
		lists: [
			{
				heading: 'Scale up PostgreSQL',
				tone: 'good',
				items: [
					'Run the same database on a bigger machine with more CPU, so it answers each lookup sooner',
					'No code changes and nothing new to operate',
				],
			},
			{
				heading: 'The catch',
				tone: 'bad',
				items: [
					'Each size step adds $12/hr to the bill',
					'One machine can only grow so far, so this buys time rather than unlimited room',
				],
			},
			{
				heading: 'Not a fit this time',
				items: [
					'A Redis cache helps when many shoppers open the same few pages. This launch spreads shoppers across 1,600 products, so the page someone wants is rarely already cached',
					'A bigger Node.js server does not help, because requests are not waiting there',
					'Read replicas, copies of the database that share the reads, work well but add machines to run. Save them for when one machine is not enough',
				],
			},
		],
		action: 'Scale up PostgreSQL',
	},
];

const databases = (board: Installation) => board.nodes.filter(node => node.kind === 'primary');
/** Starter Node.js capacity on the catalog board. */
const catalogAppLevel = 2;
const catalogBudget = 52;

/** Whether every app can query a database itself, directly or through a connection pooler. */
const appsReachDatabase = (board: Installation) => tools(board, 'app').every(app =>
	databases(board).some(db => linked(board, app, db)
		|| tools(board, 'pool').some(pool => linked(board, app, pool) && linked(board, pool, db))));

/** Coaching for a board where an app only reaches PostgreSQL through Redis, which never queries it. */
const redisCannotFetch: StoryPage[] = [{
	title: 'Not quite: Redis cannot fetch from PostgreSQL',
	paragraphs: [
		'Every page now asks Redis first, and Redis is cabled to PostgreSQL. But Redis never talks to a database. It only stores what the app puts in it, so that cable carries no traffic.',
		'Real apps use Redis "cache-aside": the app checks Redis, and on a miss the app queries PostgreSQL itself, then saves the answer in Redis for next time. Connect Node.js to PostgreSQL as well, directly or through PgBouncer.',
	],
	action: backToBoard,
}];

function debriefCatalog({ board, metrics }: GuideContext): string | undefined {
	const notes: string[] = [];
	if (tools(board, 'cache').length)
		notes.push('Redis served only about 1 in 20 pages, because shoppers spread across 1,600 products. PostgreSQL did the real work, so removing Redis would save $5/hr.');
	if (tools(board, 'pool').length)
		notes.push('PgBouncer is not needed for steady launch traffic. It earns its place in the flash sale, when many queries arrive at once.');
	const lease = metrics['Installed lease ($/hr)'];
	if (!notes.length && lease > 40) notes.push('You passed at $' + lease + '/hr. PostgreSQL at 2× with Node.js at 2× also passes, for $40/hr.');
	return notes.join(' ') || undefined;
}

function debriefPool({ board, metrics }: GuideContext): string | undefined {
	const notes = ['PostgreSQL never had more than ' + (metrics['Peak database connections'] ?? 0) + ' busy connections, so every query ran at full speed and PgBouncer’s line cleared within a second.'];
	if (tools(board, 'cache').length)
		notes.push('Redis did not change much: the sale spreads shoppers across 1,600 products, so most lookups miss. Removing it saves $5/hr.');
	return notes.join(' ');
}

function coachCatalog({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const timely = metrics['Timely reads (%)'] ?? 0;
	const lease = metrics['Installed lease ($/hr)'] ?? 0;
	const stale = metrics['Stale public replies'] ?? 0;
	const database = Math.max(0, ...databases(board).map(node => node.level));
	const caches = tools(board, 'cache');
	const appGrew = tools(board, 'app').length > 1 || tools(board, 'app').some(node => node.level > catalogAppLevel);
	if (caches.length && !appsReachDatabase(board)) return redisCannotFetch;
	if (timely >= 95 && lease > catalogBudget) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'Pages were fast, but the bill came to $' + lease + '/hr and the limit is $' + catalogBudget + '/hr.',
			'More capacity almost always makes things faster. The skill is buying just enough. Find the smallest PostgreSQL size that keeps 95% of pages under 200 ms, and remove anything that is not pulling its weight.',
		],
		action: backToBoard,
	}];
	if (timely >= 95 || database >= 2) return;
	if (caches.length) return [{
		title: 'Not quite: Redis rarely had the page',
		paragraphs: [
			'Redis is wired in, and every page view now checks it first. That is the traffic you see flowing through it. But a cache only helps when it already holds what people ask for.',
			'These shoppers spread across 1,600 different products, so Redis almost never has the page yet. About 19 in 20 lookups miss and go on to PostgreSQL anyway. PostgreSQL gets nearly the same load as before, and it is still too small for it.',
			...(stale ? ['Redis also handed out ' + stale + ' old ' + (stale === 1 ? 'price' : 'prices') + ' after merchants changed them: a cached copy is served until it expires.'] : []),
			'Caches shine when many people want the same few things, like a viral post or a homepage. Here the work is spread out, so the database itself needs more room. Scale PostgreSQL to 2×. You can remove Redis to save its $5/hr.',
		],
		action: backToBoard,
	}];
	if (appGrew) return [{
		title: 'Not quite: Node.js was not the bottleneck',
		paragraphs: [
			'You gave Node.js more capacity, but shoppers were never waiting there. The line forms at PostgreSQL, and a faster web server only hands it lookups faster.',
			'Put Node.js back to 2× to save money, and give PostgreSQL more capacity instead.',
		],
		action: backToBoard,
	}];
	return [{
		title: 'Not quite: PostgreSQL is still the bottleneck',
		paragraphs: [
			'PostgreSQL is still at 1×, so lookups queue up in front of it just like in the first rehearsal.',
			'Open PostgreSQL and raise Capacity to 2×.',
		],
		action: backToBoard,
	}];
}
const flashBudget = 50;
const poolTuned = (pool: Installed) => serverConnections(pool) !== 20;

function coachPool({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const timely = metrics['Timely reads (%)'] ?? 0;
	const lease = metrics['Installed lease ($/hr)'] ?? 0;
	const pool = tools(board, 'pool')[0];
	const database = databases(board)[0];
	if (tools(board, 'cache').length && !appsReachDatabase(board)) return redisCannotFetch;
	if (timely >= 95 && lease > flashBudget) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'Pages were fast, but the bill came to $' + lease + '/hr and the sale’s limit is $' + flashBudget + '/hr.',
			'A bigger PostgreSQL rides out the rush, at $12/hr a step. PgBouncer gets there for $3/hr by keeping PostgreSQL at the few busy connections it runs fastest.',
		],
		action: backToBoard,
	}];
	if (timely >= 95 || !pool || !database) return;
	if (directApp(board)) return [{
		title: 'Not quite: Node.js still goes around PgBouncer',
		paragraphs: ['Node.js is still cabled straight to PostgreSQL, so it uses its own 20 connections instead of PgBouncer’s. Disconnect Node.js → PostgreSQL.'],
		action: backToBoard,
	}];
	const timeouts = metrics['Pool timeouts'] ?? 0;
	if (timeouts && serverConnections(pool) <= efficientPerLevel * database.level) return [{
		title: 'Not quite: ' + timeouts + ' shoppers gave up waiting',
		paragraphs: [
			'PgBouncer’s wait timeout is ' + pool.settings.waitTimeout + ' ms, so shoppers who waited longer in its line got an error instead of a page.',
			'The line clears quickly once PostgreSQL runs at full speed. Give callers longer: PgBouncer’s own default is 120 s, and the shopper’s 200 ms promise is what really matters.',
		],
		action: backToBoard,
	}];
	if (serverConnections(pool) > efficientPerLevel * database.level) return [{
		title: 'Not quite: PgBouncer let ' + serverConnections(pool) + ' through',
		paragraphs: [
			'PgBouncer opened ' + serverConnections(pool) + ' server connections, and in the rush all of them were busy at once. That is no better than Node.js opening its own 20: PostgreSQL slowed down just the same.',
			'PostgreSQL at ' + database.level + '× runs about ' + efficientPerLevel * database.level + ' busy connections at full speed. Open PgBouncer and set Server connections to ' + efficientPerLevel * database.level + '.',
		],
		action: backToBoard,
	}];
}

function coachGuestbook({ board }: GuideContext): StoryPage[] | undefined {
	const bound = apps(board).some(node => hasSqliteFile(node) && node.settings.destination === 'Embedded SQLite');
	const servers = databaseServers(board).length;
	if (!bound && !servers) return [{
		title: 'Not quite: the notes had nowhere to go',
		paragraphs: [
			'PostgreSQL is gone, but Node.js was still sending notes to it, so nothing was saved.',
			'Add SQLite to Node.js, then set its Storage binding to Embedded SQLite so notes go to the local file.',
		],
		action: backToBoard,
	}];
	if (!bound) return [{
		title: 'Not quite: still two machines',
		paragraphs: [
			'Node.js still saves every note on the separate PostgreSQL server. The goal is a guestbook that runs on one host.',
			'Add SQLite to Node.js and point its Storage binding at the local file.',
		],
		action: backToBoard,
	}];
	if (servers) return [{
		title: 'Not quite: PostgreSQL is still running',
		paragraphs: [
			'Node.js now writes to SQLite, but the separate database server is still on the board and on the bill.',
			'Nothing uses it any more. Open PostgreSQL and choose Remove equipment.',
		],
		action: backToBoard,
	}];
}

const connectionStory: StoryPage[] = [
	{
		title: 'The flash sale',
		paragraphs: [
			'The launch went smoothly. Now marketing wants a flash sale: at noon, a push notification offers 20% off everything.',
			'Shoppers tap it in the same second and browse all over the catalog. The sale budget is tight: at most $' + flashBudget + '/hr.',
		],
		action: 'What could go wrong?',
	},
	{
		title: 'Database connections',
		paragraphs: [
			'Before it can run a query, the app needs an open connection to PostgreSQL. Each connection is a whole PostgreSQL process. A few busy ones run at full speed, but past roughly two per CPU core they fight over the same CPU and every query slows down.',
			'Node.js keeps its own pool, 10 connections per process, so 20 at 2×. Normally only a couple are busy. When the noon rush piles up queries, Node.js puts all 20 to work at once.',
		],
		lists: [
			{
				heading: 'PgBouncer',
				tone: 'good',
				items: [
					'A small proxy between your app and PostgreSQL that keeps a shared pool of server connections',
					'Queries borrow a connection, run, and hand it back. Extra callers wait briefly in line instead of piling onto PostgreSQL',
					'You choose how many connections reach the database, independent of how many callers there are',
				],
			},
			{
				heading: 'Other choices',
				tone: 'bad',
				items: [
					'A bigger PostgreSQL rides out the rush, but costs $12/hr a step',
					'Redis will not help much: the sale spreads shoppers across 1,600 products',
				],
			},
		],
		action: 'Add PgBouncer',
	},
];

const poolLesson: StoryPage[] = [
	{
		title: 'Twenty was too many',
		paragraphs: [
			'PgBouncer starts with 20 server connections, its default. That is exactly as many as Node.js opened on its own, so in the rush all 20 were busy and PostgreSQL slowed down just the same.',
			'PostgreSQL at 2× runs about 10 busy connections at full speed. Fewer connections means a short line in PgBouncer, but every query finishes quickly, so the line clears in well under a second.',
		],
		action: 'Size the pool',
	},
];

// Midnight Drop (Junior): connection limits on a spread-out sale, then a cache for concentrated demand.
const midnightBudget = 65;
const doorbusterBudget = 70;
/** PostgreSQL's plan on the Midnight Drop board, and the busy connections it runs well per capacity level. */
const planConnections = 30;
const efficientPerLevel = 5;
const pools = (board: Installation) => tools(board, 'pool');
const caches = (board: Installation) => tools(board, 'cache');
const appsThroughPool = (board: Installation) =>
	tools(board, 'app').every(app => pools(board).some(pool => linked(board, app, pool)));
const directApp = (board: Installation) =>
	tools(board, 'app').find(app => databases(board).some(db => linked(board, app, db)));
const poolReachesDatabase = (board: Installation) =>
	pools(board).some(pool => databases(board).some(db => linked(board, pool, db)));
const serverConnections = (pool: Installed) => Number(pool.settings.connections ?? '20');
const appConnections = (board: Installation) => tools(board, 'app').reduce((sum, app) => sum + 10 * app.level, 0);

const midnightRehearsal: StoryPage = {
	title: 'Rehearse midnight',
	paragraphs: [
		'Measure replays a recording of last year’s sale: a quiet evening, then the notification lands at midnight and everyone taps it in the same second.',
		'Watch PostgreSQL while it runs. A database can be fast enough on average and still fall over in one bad second.',
	],
	action: 'Run the rehearsal',
};

const connectionStorm: StoryPage[] = [
	{
		title: 'PostgreSQL said no',
		paragraphs: [
			'PostgreSQL refused connections, and shoppers got errors instead of pages. The servers were not even close to full a second earlier.',
			'Each Node.js process keeps its own pool of database connections, 10 by default, and opens more whenever queries pile up. Two servers at 2× are four processes, so up to 40 connections. Lumen’s PostgreSQL plan accepts ' + planConnections + '.',
			'The midnight rush queued a few queries for a moment. Every app opened more connections to catch up. Each busy connection is a whole PostgreSQL process competing for the same CPU, so every query got slower, more queued, and the apps opened even more. Then PostgreSQL hit its limit and started saying no.',
		],
		action: 'What are my options?',
	},
	{
		title: 'Your options',
		paragraphs: ['The problem is not how many servers you run, but how many connections reach the database.'],
		lists: [
			{
				heading: 'PgBouncer',
				tone: 'good',
				items: [
					'A small proxy that keeps a few PostgreSQL connections open and lends one to each query',
					'Extra queries wait a moment in PgBouncer’s line instead of opening more connections',
					'PostgreSQL stays at a handful of busy connections, the number it runs fastest',
				],
			},
			{
				heading: 'Tempting, but',
				tone: 'bad',
				items: [
					'Raising max_connections stops the refusals, but 40 busy processes still slow every query',
					'A bigger PostgreSQL works, at $12/hr a step, which blows the budget',
					'Redis helps only when shoppers repeat pages. They are spread across 6,000 products tonight',
				],
			},
		],
		action: 'Add PgBouncer',
	},
];

const doorbusterStory: StoryPage[] = [
	{
		title: 'Doorbusters',
		paragraphs: [
			'Midnight went smoothly. At 6 a.m. Lumen releases twelve doorbuster deals: a tent, a stove, a jacket and nine more, each at half price while stock lasts.',
			'Nearly every shopper opens one of those twelve pages, and twice as many people show up as at midnight.',
		],
		action: 'Rehearse the morning',
	},
];

const cacheOrPool: StoryPage[] = [
	{
		title: 'PgBouncer’s line is too long',
		paragraphs: [
			'No connections were refused this time. PgBouncer kept PostgreSQL at 10 busy connections, just as at midnight.',
			'But around 200 page views a second reach for PostgreSQL, and at 2× it answers about 120. Queries wait in PgBouncer’s line, and the line only grows. Pooling shares connections; it cannot make the database answer more.',
		],
		action: 'What now?',
	},
	{
		title: 'Same pages, again and again',
		paragraphs: [
			'This morning almost everyone wants the same twelve pages. That is exactly what a cache is for.',
		],
		lists: [
			{
				heading: 'Redis, cache-aside',
				tone: 'good',
				items: [
					'Node.js checks Redis first. Twelve pages fit easily, so nearly every check is a hit',
					'A hit never borrows a database connection, so PgBouncer’s line disappears',
					'On a miss Node.js still asks PostgreSQL through PgBouncer and saves the page in Redis',
				],
			},
			{
				heading: 'Why not at midnight?',
				tone: 'bad',
				items: [
					'With 6,000 products, Redis rarely held the page someone wanted',
					'Caching wins when demand is concentrated. Pooling manages whatever still reaches the database',
				],
			},
		],
		action: 'Add Redis',
	},
];

function coachMidnight({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const timely = metrics['Timely reads (%)'] ?? 0;
	const lease = metrics['Installed lease ($/hr)'] ?? 0;
	const refused = metrics['Refused connections'] ?? 0;
	const pool = pools(board)[0];
	const database = databases(board)[0];
	if (caches(board).length && !appsReachDatabase(board)) return redisCannotFetch;
	if (timely >= 95 && lease > midnightBudget) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'Pages were fast, but the bill came to $' + lease + '/hr and the limit is $' + midnightBudget + '/hr.',
			database && database.level > 2
				? 'A bigger PostgreSQL has enough headroom that the rush never piles up, but each step costs $12/hr. PgBouncer gets the same result for $3/hr by keeping the connection count where PostgreSQL is fastest.'
				: 'Remove anything that is not pulling its weight. With shoppers spread across 6,000 products, Redis rarely has the page.',
		],
		action: backToBoard,
	}];
	if (timely >= 95) return;
	if (pool && directApp(board)) return [{
		title: 'Not quite: one Node.js still goes around PgBouncer',
		paragraphs: [
			directApp(board)!.label + ' is still cabled straight to PostgreSQL, so it opens its own connections on top of PgBouncer’s.',
			'Disconnect every Node.js → PostgreSQL cable so all queries share PgBouncer’s connections.',
		],
		action: backToBoard,
	}];
	if (pool && (!appsThroughPool(board) || !poolReachesDatabase(board))) return [{
		title: 'Not quite: PgBouncer is not in the path yet',
		paragraphs: ['Connect both Node.js servers to PgBouncer, and PgBouncer to PostgreSQL.'],
		action: backToBoard,
	}];
	if (pool && database && serverConnections(pool) > efficientPerLevel * database.level) return [{
		title: 'Not quite: PgBouncer let too many through',
		paragraphs: [
			'PgBouncer opens up to ' + serverConnections(pool) + ' server connections, its default. During the rush all of them were busy at once, and PostgreSQL slowed down just as before.',
			'A database runs fastest with only a few busy connections, roughly two per CPU core. PostgreSQL at ' + database.level + '× handles about ' + efficientPerLevel * database.level + '. Open PgBouncer and set Server connections to ' + efficientPerLevel * database.level + '. Extra queries wait a moment in line, and that line clears quickly because every query runs at full speed.',
		],
		action: backToBoard,
	}];
	if (!pool && database && Number(database.settings.maxConnections ?? '100') > planConnections) return [{
		title: 'Not quite: no refusals, still slow',
		paragraphs: [
			'With a higher max_connections PostgreSQL accepted every connection. ' + (metrics['Peak database connections'] ?? appConnections(board)) + ' were open during the rush, and each busy one is another process fighting for the same CPU, so every query crawled.',
			'The limit was protecting the database. Instead of letting more connections in, send fewer: put PgBouncer between Node.js and PostgreSQL.',
		],
		action: backToBoard,
	}];
	if (!pool && caches(board).length) return [{
		title: 'Not quite: Redis rarely had the page',
		paragraphs: [
			'Shoppers spread across 6,000 products, so Redis almost never held the page they wanted. Nearly every view still went to PostgreSQL, and PostgreSQL still refused ' + refused + ' connections.',
			'This is a connection problem, not a repeated-read problem. Add PgBouncer between Node.js and PostgreSQL. You can remove Redis to save its $5/hr.',
		],
		action: backToBoard,
	}];
	if (!pool) return [{
		title: 'Not quite: PostgreSQL refused ' + refused + ' connections',
		paragraphs: [
			'The two Node.js servers can open up to ' + appConnections(board) + ' connections between them, and Lumen’s PostgreSQL plan accepts ' + planConnections + '. In the rush they opened every one they could.',
			'Put PgBouncer between Node.js and PostgreSQL so only a few connections ever reach the database.',
		],
		action: backToBoard,
	}];
}

function debriefMidnight({ board, metrics }: GuideContext): string | undefined {
	const notes = ['PostgreSQL never had more than ' + (metrics['Peak database connections'] ?? 0) + ' connections open, against ' + appConnections(board) + ' the apps would have opened on their own.'];
	if (caches(board).length) notes.push('Redis barely helped: spread-out traffic needs its connections managed, not cached.');
	return notes.join(' ');
}

function coachDoorbusters({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const timely = metrics['Timely reads (%)'] ?? 0;
	const lease = metrics['Installed lease ($/hr)'] ?? 0;
	const cache = caches(board)[0];
	if (cache && !appsReachDatabase(board)) return redisCannotFetch;
	if (timely >= 95 && lease > doorbusterBudget) return [{
		title: 'Not quite: over budget',
		paragraphs: [
			'Pages were fast, but the bill came to $' + lease + '/hr and the limit is $' + doorbusterBudget + '/hr.',
			'A bigger PostgreSQL answers more queries, at $12/hr a step. These shoppers keep asking for the same twelve pages, and Redis can answer those for $5/hr.',
		],
		action: backToBoard,
	}];
	if (timely >= 95) return;
	const skipping = tools(board, 'app').find(app => !caches(board).some(c => linked(board, app, c)));
	if (cache && skipping) return [{
		title: 'Not quite: one Node.js skips Redis',
		paragraphs: [
			skipping.label + ' is not connected to Redis, so its half of the shoppers still queue for PostgreSQL.',
			'Connect every Node.js server to Redis.',
		],
		action: backToBoard,
	}];
	if (!cache) return cacheOrPool.slice(0, 1).map(page => ({ ...page, title: 'Not quite: ' + page.title, action: backToBoard }));
}

function debriefDoorbusters({ board }: GuideContext): string | undefined {
	return pools(board).length
		? 'Redis answered the repeated pages, so only its rare misses borrowed a PgBouncer connection. Redis alone would carry this morning, but at midnight it was PgBouncer that kept PostgreSQL alive. Real sites usually run both.'
		: 'You removed PgBouncer and Redis carried the morning on its own, because hits never touch PostgreSQL. On a spread-out night like midnight, the misses would flood the database again.';
}

const midnightLesson = [midnightRehearsal, ...connectionStorm];

export const guidedScripts: Readonly<Record<string, GuidedScript>> = {
	...festivalScripts,
	...dispatchScripts,
	...marketScripts,
	...outageScripts,
	...onCallScripts,
	...packetScripts,
	...videoScripts,
	...renderFarmScripts,
	'primary-capacity': {
		opening: [
			{
				title: 'Orbit Supply',
				paragraphs: [
					'You are the new backend engineer at Orbit Supply, an online shop for space gear.',
					'Tomorrow is the big storewide launch. All 1,600 products go on sale at once, and merchants will be adjusting prices all day. Each merchant needs to see their change as soon as it is saved.',
					'The shop runs a classic setup: a Node.js web server that builds product pages, and a PostgreSQL database that stores the products and prices. Every page view is one lookup in PostgreSQL.',
				],
				action: 'Take a look',
			},
		],
		lesson: [rehearsalPage, ...bottleneckLesson],
		complete: 'The catalog is ready for launch. Select Next goal in the result to prepare for the flash sale.',
		coach: coachCatalog,
		debrief: debriefCatalog,
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Follow a page request from the Public fiber to Node.js and on to PostgreSQL.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Rehearse the launch',
				detail: 'Select Measure to replay launch traffic against the shop as it is. Shoppers need their page within 200 ms.',
				done: measured('Timely reads (%)'),
				cue: { kind: 'measure' },
				intro: [rehearsalPage],
			},
			{
				id: 'scale-database',
				title: 'Scale up the database',
				detail: 'Open PostgreSQL and raise Capacity to 2×. Each step adds $12/hr to the bill.',
				done: ({ board }) => databases(board).some(node => node.level >= 2),
				cue: { kind: 'inspect', station: board => databases(board)[0], point: 'policy:$level' },
				intro: bottleneckLesson,
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. 95% of shoppers need their page within 200 ms, and the bill must stay at or under $52/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'connection-pool': {
		opening: connectionStory,
		lesson: [...connectionStory, ...poolLesson],
		complete: 'The flash sale holds up at noon. Head back to Scenarios for your next job.',
		coach: coachPool,
		debrief: debriefPool,
		objectives: [
			{
				id: 'add-pool',
				title: 'Add PgBouncer',
				detail: 'Open Build and place PgBouncer on the floor. It will sit between Node.js and PostgreSQL.',
				done: ({ board }) => tools(board, 'pool').length > 0,
				cue: { kind: 'build', tool: 'pool' },
			},
			{
				id: 'app-to-pool',
				title: 'Connect Node.js to PgBouncer',
				detail: 'Open Node.js and connect its output to PgBouncer, so queries go to the pool.',
				done: ({ board }) => tools(board, 'app').some(app => tools(board, 'pool').some(pool => linked(board, app, pool))),
				cue: { kind: 'inspect', station: board => tools(board, 'app')[0], point: 'destination' },
			},
			{
				id: 'pool-to-database',
				title: 'Connect PgBouncer to PostgreSQL',
				detail: 'Open PgBouncer and connect its output to PostgreSQL. This is where the pooled connections go.',
				done: ({ board }) => tools(board, 'pool').some(pool => databases(board).some(db => linked(board, pool, db))),
				cue: { kind: 'inspect', station: board => tools(board, 'pool')[0], point: 'destination' },
			},
			{
				id: 'retire-direct',
				title: 'Remove the direct cable',
				detail: 'Open Node.js and disconnect Node.js → PostgreSQL. Every query should borrow a pooled connection instead.',
				done: ({ board }) => !tools(board, 'app').some(app => databases(board).some(db => linked(board, app, db))),
				cue: { kind: 'inspect', station: board => tools(board, 'app')[0], point: 'connections' },
			},
			{
				id: 'first-burst',
				title: 'Rehearse the flash sale',
				detail: 'Select Measure. PgBouncer starts with its default 20 server connections. Watch PostgreSQL’s connections while the noon rush plays.',
				done: measured('Timely reads (%)'),
				cue: { kind: 'measure' },
			},
			{
				id: 'tune-pool',
				title: 'Size the pool',
				detail: 'Open PgBouncer and set Server connections to 10, about what PostgreSQL at 2× runs well.',
				done: ({ board }) => tools(board, 'pool').some(poolTuned),
				cue: { kind: 'inspect', station: board => tools(board, 'pool')[0], point: 'policy:connections' },
				intro: poolLesson,
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. 95% of pages within 200 ms, both merchant edits visible, and at most $' + flashBudget + '/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'embedded-store': {
		opening: [
			{
				title: 'The Driftwood Inn',
				paragraphs: [
					'You just joined the two-person IT team at the Driftwood Inn, a twelve-room hotel by the sea.',
					'The owner wants a digital guestbook. Guests sign in on the lobby tablet and leave a note for whoever stays in their room next. Nothing fancy.',
					'You built the first version the way you learned in school: one web server running Node.js, and one PostgreSQL database server to keep the notes.',
				],
				action: 'Take a look',
			},
		],
		lesson: sqliteLesson,
		complete: 'The guestbook runs on one host. Head back to Scenarios for your next job.',
		coach: coachGuestbook,
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Find the Node.js web server and the PostgreSQL database behind it.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'add-sqlite',
				title: 'Add SQLite',
				detail: 'Open Build and add SQLite to the Node.js server. It is free: just a file on the same machine.',
				done: ({ board }) => apps(board).some(hasSqliteFile),
				cue: { kind: 'build', tool: 'sqlite' },
				intro: sqliteLesson,
			},
			{
				id: 'bind-sqlite',
				title: 'Use the local file',
				detail: 'Open Node.js and set Storage binding to Embedded SQLite, so notes go to the file instead of the network.',
				done: ({ board }) => apps(board).some(node => hasSqliteFile(node) && node.settings.destination === 'Embedded SQLite'),
				cue: { kind: 'inspect', station: board => apps(board).find(hasSqliteFile) ?? apps(board)[0], point: 'policy:destination' },
			},
			{
				id: 'remove-postgres',
				title: 'Retire PostgreSQL',
				detail: 'Nothing uses the database server now. Open PostgreSQL and choose Remove equipment.',
				done: ({ board }) => databaseServers(board).length === 0,
				cue: { kind: 'inspect', station: board => databaseServers(board)[0], point: 'remove' },
			},
			{
				id: 'measure',
				title: 'Test the guestbook',
				detail: 'Select Measure. A guest’s note should save and read back with no database server running.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'wide-surge': {
		opening: [
			{
				title: 'Lumen Outfitters',
				paragraphs: [
					'You joined the platform team at Lumen Outfitters, an outdoor store, two weeks before its biggest night of the year.',
					'At midnight all 6,000 products go on sale and a notification goes out to every customer. Shoppers browse everywhere at once: tents, boots, stoves, socks. Merchants will be adjusting prices all night.',
					'Last year the team scaled out to two Node.js servers, both reading PostgreSQL directly. Nobody has looked at the database since.',
				],
				action: 'Take a look',
			},
		],
		lesson: midnightLesson,
		complete: 'Midnight is covered. Select Next goal in the result to prepare for the doorbusters.',
		coach: coachMidnight,
		debrief: debriefMidnight,
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Both Node.js servers send their queries straight to PostgreSQL.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'rehearse',
				title: 'Rehearse midnight',
				detail: 'Select Measure to replay last year’s sale against the board as it is.',
				done: measured('Timely reads (%)'),
				cue: { kind: 'measure' },
				intro: [midnightRehearsal],
			},
			{
				id: 'add-pool',
				title: 'Add PgBouncer',
				detail: 'Open Build and place PgBouncer. It will sit between Node.js and PostgreSQL.',
				done: ({ board }) => pools(board).length > 0,
				cue: { kind: 'build', tool: 'pool' },
				intro: connectionStorm,
			},
			{
				id: 'pool-to-database',
				title: 'Connect PgBouncer to PostgreSQL',
				detail: 'Open PgBouncer and connect its output to PostgreSQL. These are the only connections PostgreSQL will see.',
				done: ({ board }) => poolReachesDatabase(board),
				cue: { kind: 'inspect', station: board => pools(board)[0], point: 'destination' },
			},
			{
				id: 'apps-to-pool',
				title: 'Send both apps through PgBouncer',
				detail: 'Open each Node.js server and connect its output to PgBouncer.',
				done: ({ board }) => pools(board).length > 0 && appsThroughPool(board),
				cue: { kind: 'inspect', station: board => tools(board, 'app').find(app => !pools(board).some(pool => linked(board, app, pool))), point: 'destination' },
			},
			{
				id: 'retire-direct',
				title: 'Remove the direct cables',
				detail: 'Disconnect each Node.js → PostgreSQL cable, so every query borrows one of PgBouncer’s connections.',
				done: ({ board }) => !directApp(board),
				cue: { kind: 'inspect', station: directApp, point: 'connections' },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. 95% of pages within 200 ms, both merchant edits visible, and at most $' + midnightBudget + '/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	doorbusters: {
		opening: doorbusterStory,
		lesson: [...doorbusterStory, ...cacheOrPool],
		complete: 'Lumen survived midnight and the doorbusters. Head back to Scenarios for your next job.',
		coach: coachDoorbusters,
		debrief: debriefDoorbusters,
		objectives: [
			{
				id: 'rehearse',
				title: 'Rehearse the morning',
				detail: 'Select Measure. PgBouncer from last night is still in place.',
				done: measured('Timely reads (%)'),
				cue: { kind: 'measure' },
			},
			{
				id: 'add-redis',
				title: 'Add Redis',
				detail: 'Open Build and place Redis.',
				done: ({ board }) => caches(board).length > 0,
				cue: { kind: 'build', tool: 'cache' },
				intro: cacheOrPool,
			},
			{
				id: 'apps-to-redis',
				title: 'Connect both apps to Redis',
				detail: 'Open each Node.js server and connect its output to Redis. Keep the PgBouncer cables: misses still need the database.',
				done: ({ board }) => caches(board).length > 0 && tools(board, 'app').every(app => caches(board).some(c => linked(board, app, c))),
				cue: { kind: 'inspect', station: board => tools(board, 'app').find(app => !caches(board).some(c => linked(board, app, c))), point: 'destination' },
			},
			{
				id: 'measure',
				title: 'Rehearse again',
				detail: 'Select Measure. 95% of pages within 200 ms, both merchant edits visible, and at most $' + doorbusterBudget + '/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
};

/** The first objective that is not yet done, or -1 when every objective is complete. */
export function currentObjectiveIndex(script: GuidedScript, context: GuideContext) {
	return script.objectives.findIndex(objective => !objective.done(context));
}
