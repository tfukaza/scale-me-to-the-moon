import { returnsTitle, returnsBrief, returnsActs } from './returns-acts';
import { scenarioTitle } from './series';
import { platformTitle,platformBrief,platformActs,legacyPlatform } from './platform-acts';
import { stories } from './ai-stories';
// The curriculum: every chapter, grouped by rank in play order. Workloads in one chapter share the installation.
// See docs/game/curriculum.md for the rank guideline and the quality bar each level should meet.
import { clusterChapters } from './infrastructure';
import { seasons } from './seasons';
import { tierSlug } from './availability';
import type { Tier } from './runtime';

export type ScenarioType = 'Tutorial' | 'Campaign';
const guidedScenarios = new Set([
	'breaking-news',
	'reading-list', 'product-catalog', 'history-store', 'people',
	'morning-edition',
	'short-links', 'sharding', 'unexpected-query', 'hash-ring',
	'catalog', 'guestbook', 'blog-data', 'edge-cdn', 'dispatch', 'fulfillment', 'public-market', 'app-outages',
	'request-path', 'render-farm', 'midnight-drop', 'on-call', 'video-site',
]);

interface CatalogScenario extends Chapter {
	readonly type: ScenarioType;
}

export interface Chapter {
	readonly tier: Tier;
	readonly id: string;
	readonly title: string;
	readonly series?: import('./series').SeriesPart;
	readonly brief: string;
	readonly workloads: readonly string[];
	/** Kept in the curriculum but not listed in Scenarios until it meets the quality bar. */
	readonly hidden?: boolean;
	/** Each goal keeps its own board instead of carrying the last goal's design forward. */
	readonly separateBoards?: boolean;
}

const chapter = (tier: Tier, id: string, title: string, brief: string, workloads: readonly string[], hidden = false): CatalogScenario =>
	({ tier, id, ...scenarioTitle(id, title), brief, workloads, hidden, type: guidedScenarios.has(id) ? 'Tutorial' : 'Campaign' });

// New Grad: fundamentals. A regular database first, then alternatives, edges, queues and access.
const newGrad = (id: string, title: string, brief: string, workloads: readonly string[], hidden = false) =>
	chapter('New Grad', id, title, brief, workloads, hidden);
// Junior: design concepts that matter at scale, rather than specific stacks.
const junior = (id: string, title: string, brief: string, workloads: readonly string[], hidden = false) =>
	chapter('Junior', id, title, brief, workloads, hidden);
// Senior: capstones, each one full system design interview on one board (docs/game/senior-capstones.md).
const senior = (id: string, title: string, brief: string, workloads: readonly string[], hidden = false) =>
	chapter('Senior', id, title, brief, workloads, hidden);

export const chapters: readonly CatalogScenario[] = [
	newGrad('catalog', 'Catalog launch',
		'Orbit Supply puts 1,600 products on sale tomorrow. Keep product pages fast for the launch crowd, then survive a flash sale where every shopper taps at once.',
		['primary-capacity', 'connection-pool']),
	newGrad('guestbook', 'Guestbook',
		'The Driftwood Inn pays for a database server to store a few guest notes a day. Run the guestbook on one host and verify that guests can read each saved note.',
		['embedded-store']),
	newGrad('blog-data', 'The publishing platform',
		'Moonrise News is moving online. Import the archive, then balance faster reads against extra edits when a newsletter brings 180 readers at once.',
		['three-tier-blog', 'blog-schema-design']),
	newGrad('product-catalog', 'The expanding catalog', 'Orbit Books starts selling laptops and shirts. Fit new specifications into the catalog and keep supplier details accurate.', ['new-products','product-page','supplier-edit']),
 newGrad('morning-edition', 'The morning edition',
		'Moonrise News has more readers than one database can handle. Keep the morning edition fast and let Rae check her corrections as soon as she saves them.',
		['morning-rush', 'old-headline']),
	newGrad('edge-cdn', 'Festival poster',
		'Speed up Tidepool Festival’s ticket scans, correct a stage change and keep fans’ favorite posters available in the gallery.',
		['edge-opening', 'edge-ticket', 'edge-cdn']),
	newGrad('short-links', 'Short links',
		'Help Studio 29 print short links to movie trailers on its tickets. Can an editor check each link before the printer starts?',
		['follow-link', 'creator-links']),
	newGrad('unexpected-query','The unexpected query','Jo needs Japanese-language comedies for the festival. Search Tiny Orbit’s trailer catalog without a code or studio name.', ['new-filter','daily-filter']),
	newGrad('sharding', 'Sharding',
		'Dozens of studios are printing festival tickets at once. Spread new links across PostgreSQL servers so the printers can keep up.',
		['split-links']),
	newGrad('dispatch', 'Dispatch desk',
		'Comet Parcel scans urgent and routine parcels into one queue for two workers. Balance both delivery deadlines on a fixed budget.',
		['priority-fairness']),
	{ ...newGrad('fulfillment', 'Order fulfillment',
		'Help Comet Parcel reserve stock, print the latest address and remember which orders are ready after a restart.',
		['task-chain', 'keyed-order', 'order-recovery']), separateBoards: true },
	newGrad('reading-list', 'The reading list',
		'Moonrise News lets readers follow their favorite writers. Get new stories onto each reader’s list without making everyone wait when the newsletter arrives.',
		['assemble-list', 'prepare-list']),
	newGrad('public-market', 'Public market',
		'Copernicus Market is opening its online shops to the public. Let guests browse without exposing sellers’ earnings, then protect a product listing when it changes hands.',
		['firewall-rules', 'market-day-policy']),
	newGrad('blog', 'The viral blog',
		'A blog post goes viral just as the editor needs to publish a correction. Keep up with the readers while limiting outdated replies, then choose what stays in a small cache.',
		['redis-hot-key', 'cache-eviction']),
	newGrad('byline', 'The byline correction',
		'Ada needs her full name on 73 articles. Confirm the edit within 200 ms. After that, even her oldest story must show the new name.',
		['blog-author-rename']),
	newGrad('night', 'The night shift',
		'One front door serves several teams overnight. Send each request to the right service, let the sales report read totals without touching prices, and ride out a flood of redirects.',
		['api-gateway', 'the-night-shift-policy', 'ingress-rate-limit']),
	newGrad('premiere', 'Premiere Night',
		'A film festival opens in six seconds and needs eight playable previews, with HD copies to follow. Later the public network goes down mid-publish.',
		['worker-capacity', 'private-render']),
	newGrad('seats', 'Last seat',
		'Two fans race for the last front-row seat at Orbit Hall. When the first fan abandons checkout, let the next fan buy it without honoring an expired reservation.',
		['last-seat-expiry']),

	junior('app-outages', 'App outages',
		'Nova Box Office runs its seat map on one Node.js app, and tonight it goes offline for maintenance. Keep the map up through any app outage, then again when ticket sales open and nearly four times as many fans arrive.',
		['lose-an-app', 'survivor-capacity']),
	junior('breaking-news', 'Breaking news',
		'A database connection breaks just as the newsroom posts a correction. Protect confirmed edits and get the reporters writing again after an outage.',
		['missing-correction', 'broken-connection', 'newsroom-outage']),
	junior('request-path', 'Size the request path',
		'Images are missing from the dashboard at Kestrel Peak Observatory. Trace the path from camera to server, handle a burst of images, then keep the service running on a smaller grant.',
		['network-bandwidth', 'server-queue', 'packet-budget']),
	junior('render-farm', 'Shared render farm',
		'Paper Kite Studio’s artists share one render farm. Artists wait for previews while long renders occupy the workers. Decide when to reserve workers for previews and when idle workers can help.',
		['render-lane', 'render-lending', 'render-review']),
	junior('upload-intake', 'Upload intake',
		'Festival artists need a quick acknowledgement. Help judges track previews without flooding the API, then handle large videos and dropped connections.',
		['buffer-admission', 'upload-status', 'async-receipt']),
	junior('worker-recovery', 'Worker recovery',
		'Background workers save customer changes from a queue, and one crashes mid-job. Finish every valid job exactly once, and deal with one job that will never succeed.',
		['worker-ack'], true),
	junior('receipts', 'Lost acknowledgement',
		'Orbit Supply awards loyalty points after checkout. Make sure every valid order earns points exactly once, even after a worker crashes or a store goes offline.',
		['idempotent-writes', 'dead-letters']),
	junior('indexes', 'Index updates',
		'Mooncab riders use search to find nearby drivers and pickup guides. Recover updates that arrived during a disconnect and avoid writing the same page twice.',
		['location-index', 'search-index']),
	junior('auction-practice', 'Bid race', 'Archived introductory race.', ['auction-night-check'], true),
	junior('auction-night', 'Auction Night',
		'Lunar Lots already checks bids at commit. Eighteen more lots open as the closing bell approaches. The winning bid must be right, replies must stay fast, and a bid that arrives a moment too late must lose.',
		['auction-night-queue', 'auction-night-closing']),
	junior('midnight-drop', 'Midnight Drop',
		'Join Lumen Outfitters for its biggest sale. Keep 6,000 product pages fast at midnight, then handle a morning rush for just twelve deals.',
		['wide-surge', 'doorbusters']),
	junior('history-store','Activity history','Find the latest events in a growing account history, even across month boundaries.', ['find-events','latest-events','archive-events']),
 junior('people','People you may know','Help Jo discover new connections through people she knows without searching the entire network.', ['direct-friends','mutual-friends','popular-friends']),
 { ...junior('hash-ring','The hash ring','Grow Tiny Orbit from four servers to five while movie fans follow existing links.', ['move-keys','balance-ring','live-move']), separateBoards:true },
 junior('growing-pains','Growing pains','Expand a running URL shortener before a televised premiere. Keep every printed ticket working.', ['live-growth']),
 junior('viral-link', 'The viral link',
		'One publisher creates thousands of links. Then everyone opens the same one. Keep redirects fast as the busiest part of the system changes.',
		['big-publisher', 'hot-link']),
	junior('marketplace','The marketplace','Route orders, product pages, activity and recommendations while keeping the store within budget.', ['market-storage']),
 junior('celebrity', 'The celebrity problem',
		'A celebrity joins Moonrise News. Keep reading lists current for fans and local readers when a single story triggers a flood of deliveries.',
		['delivery-backlog', 'mixed-audience']),
	{
		...junior('on-call', 'On call',
			'You are on call at Pulse Fitness when the class schedule slows down at 7 a.m. Find out whether requests pile up at the app or the database before you fix it, then do it again on a busier Saturday.',
			['oncall-alert', 'oncall-sale']),
		separateBoards: true,
	},
	junior('launch', 'Launch day',
		'A sports site goes live at kickoff and fans keep arriving. Grow with the crowd, plan the servers you lease, and take one out of service without dropping anyone.',
		['watch-party', 'service-growth', 'fleet-planning', 'graceful-drain'], true),
	junior('chat', 'Chat catch-up',
		'A busy chat channel keeps moving while people scroll back through history. A reader’s connection drops and returns, and a late subscriber needs everything they missed.',
		['chat-catch-up-ordered', 'chat-reconnect', 'late-audit'], true),

 chapter('Staff','agent-platform',platformTitle,platformBrief,platformActs.map(a=>a[0])),
 ...stories.map(([id,title,brief]) => chapter('Staff',id,title,brief,[id+'-launch',id+'-incident'])),
 chapter('Staff','returns-desk',returnsTitle,returnsBrief,returnsActs.map(a=>a.id)),
 senior('video-site', 'Make a video site',
		'Copper Pot Cooking School wants its recipe videos open to everyone. Design the site from a blank floor, then keep it standing as creators upload, a video goes viral, view counts pile up and a zone goes dark.',
		['video-first-design', 'video-uploads', 'video-viral', 'video-views', 'video-zone-failure', 'video-debrief']),
	// Folded into capstones as acts; kept for their content until those acts replace them.
	senior('availability', 'Stay online',
		'Riders check a transit status page all day. Keep it up and current when the network entrance, the main database, or the link between database copies fails.',
		['transit-alerts', 'ingress-failover', 'replica-routing', 'reader-failover', 'remote-commit'], true),
];

// Calendar scenarios take a policy instead of a wired Installation.
const catalog: readonly CatalogScenario[] = [...chapters, ...clusterChapters, ...seasons];
const chapterById = new Map(catalog.map((c) => [c.id, c]));
const chapterByWorkload = new Map(catalog.flatMap((c) => c.workloads.map((w) => [w, c] as const)));

export function currentGoal(id: string) {
	if(Object.hasOwn(legacyPlatform,id))return legacyPlatform[id];
 return id === 'worker-ack' ? 'idempotent-writes' : id === 'auction-night-check' ? 'auction-night-queue' : id;
}

export const findChapter = (id: string) => chapterById.get(id);
export const chaptersFor = (tier: Tier) => chapters.filter((c) => c.tier === tier);
export const menuChapters = (tier: Tier) => catalog.filter(c => c.tier === tier).filter((c) => !c.hidden);

export function chapterLocation(workload: string) {
	const chapter = chapterByWorkload.get(workload);
	return chapter && { chapter, workload, href: chapterHref(chapter, workload) };
}
export function chapterHref(chapter: Chapter, workload = chapter.workloads[0]) {
	return (
		'/workshops/' +
		tierSlug(chapter.tier) +
		'/' +
		chapter.id +
		(workload === chapter.workloads[0] ? '' : '?workload=' + workload)
	);
}

export function lessonHref(href: string) {
	return href + (href.includes('?') ? '&' : '?') + 'lesson=1';
}
