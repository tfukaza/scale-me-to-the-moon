import { guided as replicasScripts } from './replicas-scripts';
import { guided as linksScripts } from './links-scripts';
import { guided as feedsScripts } from './feeds-scripts';
import type { RecapPage } from './recaps';
import type { StackArt } from '../technologies';
import { publishingScripts } from './publishing-scripts';
import { fulfillmentScripts } from './fulfillment-scripts';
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

/** Machines and platforms use the same world coordinates as the game board. */
export interface StoryDiagram {
	description: string;
	platforms: { x: number; y: number; width: number; height: number }[];
	nodes: { id: string; tool: Tool; art?: Installed['art']; label: string; x: number; y: number }[];
	routes: { label: string; path: [string, string, ...string[]]; labels?: Record<string, string> }[];
}

interface StoryTable {
	caption: string;
	headers: string[];
	rows: string[][];
	highlightRows?: number[];
}

/** One page of a story popup. Pages in a sequence share one window and advance with `action`. */
export interface StoryPage {
	title: string;
	paragraphs: string[];
	path?: string[];
	diagram?: StoryDiagram;
	/** Illustrative data or code. Preserve line breaks and render as plain text. */
	code?: { caption: string; text: string; takeaway: string };
	tables?: { takeaway: string } & (
		| { inside?: undefined; items: StoryTable[] }
		| { inside: { label: string; art: StackArt }; items: [StoryTable, StoryTable] }
	);
	example?: { headers: string[]; rows: string[][]; decision: string };
	about?: { title: string; paragraphs: string[] };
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
	/** The option chosen for each answered `choice` objective, by objective id. */
	answers?: Readonly<Record<string, number>>;
}

export type ObjectiveCue =
	| { kind: 'look' }
	| { kind: 'build'; tool: Tool }
	| { kind: 'inspect'; station: (board: Installation) => Installed | undefined; point: string; choice?: string }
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
	guideInspector?: boolean;
	finding?: (context: GuideContext) => string | undefined;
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
	/** Show the goal explanation between its scorecard and the next goal. */
	explainSuccess?: boolean;
	/** Optional follow-up pages after the measured goal debrief. */
	takeaways?: readonly RecapPage[];
	/** Explain the passing design. Separate Worth knowing paragraphs with a blank line. */
	debrief?: (context: GuideContext) => string | undefined;
}

const backToBoard = 'Back to the board';

/** Generic coaching for a failed run the script has no specific explanation for. */
export function notQuite(missedGoal?: string): StoryPage[] {
	return [{
		title: 'Not quite',
		paragraphs: [
			missedGoal ? 'This attempt missed a target: ' + missedGoal + '.' : 'This attempt missed a target.',
			'Check the current step in the top left, adjust the board, and Measure again. Review lesson in the result reopens the explanation.',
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
		title: 'Meet SQLite',
		paragraphs: [
			'Even when Jo’s note comes back intact, the inn still has two servers to pay for. Could Node.js open a database file on its own disk? [[SQLite]] is an [[embedded database]]. Its code runs inside the app, so each save and lookup avoids a trip to a second machine.',
		],
		example: {
			headers: ['Database backend', 'Where Jo’s note lives'],
			rows: [
				['Database server', 'On the PostgreSQL server'],
				['Embedded SQLite', 'In a file on the app server'],
			],
			decision: 'Both can return the same note. Adding the file gives Node.js a choice. The [[Database backend]] setting tells it which one to use.',
		},
		action: 'Next',
	},
	{
		title: 'What if two guests write at once?',
		paragraphs: [
			'SQLite allows one writer at a time per file. A second writer has to wait or retry. With a single lobby tablet and a handful of notes each day, that’s an easy trade for the inn.',
			'If a chain of inns ran several app servers, each local file would have different notes. A shared PostgreSQL server gives every app the same records and can handle many writers at once.',
		],
		about: { title: 'What happens to older notes?', paragraphs: ['Each measurement starts with a fresh test note. On a live site, you’d also copy existing notes, verify the move and back up the new file before retiring the old server.'] },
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
	action: 'Back to the board',
};

const bottleneckLesson: StoryPage[] = [
	{
		title: 'Shoppers are waiting',
		paragraphs: [
			'On the starter board, fewer than 1 in 100 shoppers get their page within 200 ms. Compare that baseline with the on-time percentage in your result.',
			'Every product page takes the same path: Public fiber, then Node.js, then a lookup in PostgreSQL, then back. When one server in that path is slower than the rest, requests line up in front of it. That server is the [[bottleneck]], and it sets the pace for everyone.',
			'Here the line forms at PostgreSQL. Node.js hands it lookups faster than it can answer, so each shopper waits behind everyone who arrived first.',
		],
		action: 'What can I do?',
	},
	{
		title: 'Which change increases query throughput?',
		paragraphs: ['There are a few common ways to take load off a busy database. The right one depends on what the traffic looks like.'],
		lists: [
			{
				heading: 'Scale up PostgreSQL',
				tone: 'good',
				items: [
					'Give PostgreSQL more CPU to process more lookups per second and shorten the queue',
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
					'Redis can keep a quick copy of a recent lookup, called a [[cache]] entry. This helps when many shoppers open the same few pages. This launch spreads shoppers across 1,600 products, so the page someone wants is rarely already cached',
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
	const notes = ['The shop kept up with page requests while both merchants saw their edits. Finishing lookups fast enough keeps Maya’s page from waiting behind a growing queue.'];
	if (tools(board, 'cache').length)
		notes.push('Redis served only about 1 in 20 pages, because shoppers spread across 1,600 products. PostgreSQL did the real work, so removing Redis would save $5/hr.');
	if (tools(board, 'pool').length)
		notes.push('PgBouncer is not needed for steady launch traffic. It earns its place in the flash sale, when many queries arrive at once.');
	const lease = metrics['Installed lease ($/hr)'];
	if (notes.length === 1 && lease > 40) notes.push('You passed at $' + lease + '/hr. PostgreSQL at 2× with Node.js at 2× also passes, for $40/hr.');
	return notes.join(' ') || undefined;
}

function debriefPool({ board, metrics }: GuideContext): string | undefined {
	const notes = ['PostgreSQL never had more than ' + (metrics['Peak database connections'] ?? 0) + ' busy connections. The shop met the page deadline for at least 95% of shoppers while both merchants saw their new prices.'];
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
			'PostgreSQL is still at 1×, so lookups queue up in front of it just like in the first measurement.',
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

function coachGuestbook({ board, metrics }: GuideContext): StoryPage[] | undefined {
	const bound = apps(board).some(node => hasSqliteFile(node) && node.settings.destination === 'Embedded SQLite');
	const servers = databaseServers(board).length;
	if (!bound && metrics['Matching records read back'] === 1 && metrics['Write acknowledgements delivered'] === 1) return [{
		title: 'Jo’s note came back',
		paragraphs: ['The tablet got a confirmation and the lookup returned Jo’s tip. Check [[Separate database servers]]. The inn still pays for a second machine. Can we keep both checks passing without it?'],
		action: backToBoard,
	}];
	if (!bound && !servers) return [{
		title: 'Not quite: the notes had nowhere to go',
		paragraphs: [
			'The separate server is gone and Node.js has no working local database.',
			'Add SQLite to Node.js, then set its Database backend to Embedded SQLite so notes go to the local file.',
		],
		action: backToBoard,
	}];
	if (!bound) return [{
		title: 'Check the path to storage',
		paragraphs: [
			'Check the route from the tablet to Node.js. Jo needs a working path to the app and a database on that same machine.',
			'Add SQLite to Node.js and point its Database backend at the local file.',
		],
		action: backToBoard,
	}];
	if (servers) return [{
		title: 'A separate server is still running',
		paragraphs: [
			'Node.js now writes to SQLite, but the separate database server is still on the board and on the bill.',
			'Open the separate database server and choose Remove equipment.',
		],
		action: backToBoard,
	}];
}

const connectionStory: StoryPage[] = [
	{
		title: 'A notification at noon',
		paragraphs: [
			'Orbit Supply’s launch is over. Maya is still watching the price of that telescope. At noon the shop will send a discount alert to everyone following a product.',
			'The catalog handled launch day with PostgreSQL at 2×. That database is already on your board. This time shoppers will tap their alerts together.',
		],
		action: 'Next',
	},
	{
		title: 'Twenty shoppers tap at once',
		paragraphs: [
			'Every alert opens a product page. To look up its price, Node.js borrows a [[connection]], a channel to PostgreSQL. It returns the connection when the query finishes. A set of reusable connections is a [[pool]].',
			'This shop runs two copies of the app with ten connections each. During the rush, up to twenty queries can run together. That overlap is called [[concurrency]].',
		],
		action: 'Next',
	},
	{
		title: 'Your targets',
		paragraphs: [
			'Return at least 95% of product pages within 200 ms. Both merchants must see their new prices after saving. The shop can spend up to $50/hr.',
			'The database has only so much processing power. Could Maya get her page sooner if some queries waited their turn?',
		],
		action: 'See an example',
	},
	{
		title: 'Twenty lookups, two possible limits',
		paragraphs: ['Imagine both copies of the app sharing one pool. Here is where the first twenty lookups would start.'],
		example: {
			headers: ['Pool limit', 'At PostgreSQL', 'Waiting'],
			rows: [['20', '20', '0'], ['10', '10', '10']],
			decision: 'A low limit can leave the database idle. A high one can make queries compete for processing time and slow them all down. Measure the direct route first. How many pages arrive on time?',
		},
		action: 'Try the direct route',
	},
];

const sharedPoolLesson: StoryPage[] = [
	{
		title: 'Where should Maya wait?',
		paragraphs: [
			'With the direct route, both apps can send all twenty lookups to PostgreSQL at once. Another step up in database size costs $12/hr, taking the $40/hr setup over budget.',
			'For $3/hr, [[PgBouncer]] can sit between Node.js and PostgreSQL and share one pool across both apps. Here each lookup borrows a connection for one unit of work, a [[transaction]]. The next shopper can use it as soon as that work finishes.',
		],
		action: 'Next',
	},
	{
		title: 'Two ways to limit waiting',
		paragraphs: [
			'[[Server connections]] limits how many lookups can use PostgreSQL at once. Start at 20 to see what adding PgBouncer alone changes.',
			'[[Wait timeout]] sets how long a lookup may wait for a connection. A short timeout frees callers sooner but can return an error. Leave it unchanged so we can isolate the effect of pool size. A late page still misses the 200 ms target.',
		],
		action: 'Add PgBouncer',
	},
];

const poolLesson: StoryPage[] = [
	{
		title: 'Twenty was too many',
		paragraphs: [
			'With the default limit of 20, PgBouncer can pass along just as many queries as the two apps could send directly. The same crowd can still slow down PostgreSQL.',
			'PostgreSQL at 2× runs about 10 busy connections at full speed. Try a limit of 10 and compare the share of pages that arrive on time. A short wait in PgBouncer can save Maya a longer wait in PostgreSQL.',
		],
		action: 'Size the pool',
	},
];

// Catalog launch uses the simulated database’s efficient concurrency per size step.
const efficientPerLevel = 5;
const serverConnections = (pool: Installed) => Number(pool.settings.connections ?? '20');
const directApp = (board: Installation) => tools(board, 'app').find(app => databases(board).some(db => linked(board, app, db)));

const primaryOpening: StoryPage[] = [
	{
		title: 'Your first launch',
		paragraphs: [
			'You’re a backend engineer at Orbit Supply, an online shop for stargazers. Maya opens a telescope page to check the price before this weekend’s meteor shower.',
			'The shop runs its app on the web server using [[Node.js]]. When Maya opens the page, the app asks a separate database server running [[PostgreSQL]] for the latest price.',
		],
		action: 'Next',
	},
	{
		title: 'Which price does Maya see?',
		paragraphs: ['Each product has a unique number, its [[primary key]]. Node.js sends a question, called a [[query]], in the database language [[SQL]]. Here it asks for the price in the row with ID 42.'],
		code: {
			caption: 'Example product row and SQL lookup',
			text: 'id: 42, price: 89\n\nSELECT price FROM products\nWHERE id = 42',
			takeaway: 'SELECT says which field to return. WHERE picks the matching product. Maya sees $89. When a merchant changes the price, the same lookup should return the new amount.',
		},
		action: 'Next',
	},
	{
		title: 'The whole catalog goes on sale',
		paragraphs: [
			'Tomorrow the shop will promote all 1,600 products. Merchants will still be adjusting prices as shoppers arrive.',
			'One lookup is quick. But if the app sends lookups faster than PostgreSQL answers them, Maya has to wait behind other shoppers. That line of unfinished work is a [[queue]].',
		],
		action: 'Next',
	},
	{
		title: 'Your targets',
		paragraphs: [
			'Return at least 95% of pages within 200 ms for $52/hr or less.',
			'Both merchants must see their own new price immediately after saving it. This is [[read-your-writes consistency]].',
		],
		action: 'See an example',
	},
	{
		title: "How a queue grows in one second",
		paragraphs: [],
		about: { title: 'About PostgreSQL', paragraphs: ['Node.js sends SQL queries to PostgreSQL over a connection. A product page needs one lookup here. More database capacity can reduce queueing even when the work per lookup stays the same.'] },
		example: {
			headers: ["Queries received", "Queries completed", "Still waiting or running"],
			rows: [
				["100", "40", "60"],
				["100", "100", "0"],
			],
			decision: "Start with an empty system. If another 100 arrive each second, which database keeps up? The number of queries completed per second is [[throughput]]. The time Maya waits for her page is [[latency]]. Even a fast query can spend most of its time waiting.",
		},
		action: 'Take a look',
	},
];

const embeddedOpening: StoryPage[] = [
	{
		title: 'A note for the next guest',
		paragraphs: [
			'You maintain the Driftwood Inn’s digital guestbook. Guests use a tablet in the lobby to pass along tips to the next person staying in their room.',
			'Jo is checking out of room 7. She taps Save on a tip for early risers. “Try the bakery. It opens at five!”',
		],
		action: 'Next',
	},
	{
		title: 'Where does the tip go?',
		paragraphs: ['The tablet sends Jo’s note to the inn’s app server. Node.js gives the note a unique ID and sends it across the network to a separate PostgreSQL server.'],
		code: {
			caption: 'Example guestbook row',
			text: 'note_id: 1\nroom: 7\nmessage: "Try the bakery. It opens at five!"',
			takeaway: 'The room tells the app which tips to show. The [[primary key]], note_id, identifies one exact note even when room 7 has several.',
		},
		action: 'Next',
	},
	{
		title: 'A server for a few notes?',
		paragraphs: [
			'The inn used the same design as its busy booking site. There, several app servers need to share one database.',
			'The guestbook has one tablet and only a few notes a day. The owner wants to stop paying for a separate database server. Can the app server handle both jobs?',
		],
		action: 'Next',
	},
	{
		title: 'Your targets',
		paragraphs: [
			'Jo should see a save confirmation, called a [[write acknowledgement]]. Then the test asks for that note by ID and checks that the text matches.',
			'Get both checks to pass with zero separate database servers. First, measure the current setup to see which target it misses.',
		],
		example: {
			headers: ['Check', 'What Jo sees'],
			rows: [['Write acknowledgement', '“Saved”'], ['Readback', 'The bakery tip']],
			decision: 'Getting “Saved” is only the first check. Can Jo open the note again?',
		},
		action: 'Take a look',
	},
];

export const guidedScripts: Readonly<Record<string, GuidedScript>> = {
	...replicasScripts, ...linksScripts, ...feedsScripts,
	...festivalScripts,
	...publishingScripts, ...dispatchScripts, ...fulfillmentScripts,
	...marketScripts,
	...outageScripts,
	...onCallScripts,
	...packetScripts,
	...videoScripts,
	...renderFarmScripts,
	'primary-capacity': {
		guideInspector: true,
		opening: primaryOpening,
		explainSuccess: true,
		lesson: [...primaryOpening, rehearsalPage, ...bottleneckLesson],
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
				title: 'Measure the launch',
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
				title: 'Measure again',
				detail: 'Select Measure. 95% of shoppers need their page within 200 ms, and the bill must stay at or under $52/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'connection-pool': {
		guideInspector: true,
		opening: connectionStory,
		lesson: [...connectionStory, ...sharedPoolLesson, ...poolLesson],
		complete: 'The flash sale holds up at noon. Head back to Scenarios for your next job.',
		coach: coachPool,
		debrief: debriefPool,
		objectives: [
			{
				id: 'baseline', title: 'Measure the direct path',
				detail: 'Select [[Measure]] before adding a pool. See how many pages arrive on time during the burst.',
				cue: { kind: 'measure' },
				done: c => c.passed || !!c.measured || tools(c.board, 'pool').length > 0,
			},
			{
				id: 'add-pool',
				intro: sharedPoolLesson,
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
				cue: { kind: 'inspect', station: board => tools(board, 'app')[0], point: 'disconnect:primary' },
			},
			{
				id: 'first-burst',
				title: 'Measure the flash sale',
				detail: 'Select Measure. PgBouncer starts with its default 20 server connections. Watch PostgreSQL’s connections while the noon rush plays.',
				done: c => c.passed || (!!c.measured && tools(c.measured,'pool').length > 0),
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
				title: 'Measure again',
				detail: 'Select Measure. 95% of pages within 200 ms, both merchant edits visible, and at most $' + flashBudget + '/hr.',
				done: context => context.passed,
				cue: { kind: 'measure' },
			},
		],
	},
	'embedded-store': {
		guideInspector: true,
		opening: embeddedOpening,
		lesson: [...embeddedOpening, ...sqliteLesson],
		complete: 'The guestbook runs on one host. Head back to Scenarios for your next job.',
		coach: coachGuestbook,
		debrief: () => 'The guest received a write acknowledgement and the next read returned the same note. SQLite keeps that data on the app host, so the inn can retire the database server. If the inn adds another app host, it will need a way for both hosts to access the same notes.',
		objectives: [
			{
				id: 'look',
				title: 'Look around',
				detail: 'Drag to pan and scroll to zoom. Find the Node.js web server and the PostgreSQL database behind it.',
				done: context => context.looked,
				cue: { kind: 'look' },
			},
			{
				id: 'baseline', title: 'Test the lobby tablet',
				detail: 'Select [[Measure]]. Did the note survive? Check how many separate database servers the inn still pays for.',
				cue: { kind: 'measure' },
				done: c => c.passed || !!c.measured || apps(c.board).some(hasSqliteFile),
			},
			{
				id: 'add-sqlite',
				title: 'Add SQLite',
				detail: 'Open [[Build]] and add [[SQLite]] to Node.js. The file lives on the app server at no extra lease cost.',
				done: ({ board }) => apps(board).some(hasSqliteFile),
				cue: { kind: 'build', tool: 'sqlite' },
				intro: sqliteLesson,
			},
			{
				id: 'bind-sqlite',
				title: 'Use the local file',
				detail: 'Open Node.js and set [[Database backend]] to [[Embedded SQLite]] so it uses the local file.',
				done: ({ board }) => apps(board).some(node => hasSqliteFile(node) && node.settings.destination === 'Embedded SQLite'),
				cue: { kind: 'inspect', station: board => apps(board).find(hasSqliteFile) ?? apps(board)[0], point: 'policy:destination' },
			},
			{
				id: 'remove-postgres',
				title: 'Retire the database server',
				detail: 'The app now uses its own file. Open the separate database server and choose [[Remove equipment]].',
				done: ({ board }) => databaseServers(board).length === 0,
				cue: { kind: 'inspect', station: board => databaseServers(board)[0], point: 'remove' },
			},
			{
				id: 'measure',
				title: 'Test the guestbook',
				detail: 'Select [[Measure]]. Check for one confirmation, one matching note and zero separate database servers.',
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
