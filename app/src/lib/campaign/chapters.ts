// The curriculum: every chapter, grouped by rank in play order. Workloads in one chapter share the installation.
// See docs/game/curriculum.md for the rank guideline and the quality bar each level should meet.
import { tierSlug } from './availability';
import type { Tier } from './runtime';

export interface Chapter {
	readonly tier: Tier;
	readonly id: string;
	readonly title: string;
	readonly brief: string;
	readonly workloads: readonly string[];
	/** Kept in the curriculum but not listed in Scenarios until it meets the quality bar. */
	readonly hidden?: boolean;
	/** Each goal keeps its own board instead of carrying the last goal's design forward. */
	readonly separateBoards?: boolean;
}

const chapter = (tier: Tier, id: string, title: string, brief: string, workloads: readonly string[], hidden = false): Chapter =>
	hidden ? { tier, id, title, brief, workloads, hidden } : { tier, id, title, brief, workloads };

// New Grad: fundamentals. A regular database first, then alternatives, edges, queues and access.
const newGrad = (id: string, title: string, brief: string, workloads: readonly string[], hidden = false) =>
	chapter('New Grad', id, title, brief, workloads, hidden);
// Junior: design concepts that matter at scale, rather than specific stacks.
const junior = (id: string, title: string, brief: string, workloads: readonly string[], hidden = false) =>
	chapter('Junior', id, title, brief, workloads, hidden);
// Senior: capstones, each one full system design interview on one board (docs/game/senior-capstones.md).
const senior = (id: string, title: string, brief: string, workloads: readonly string[], hidden = false) =>
	chapter('Senior', id, title, brief, workloads, hidden);

export const chapters: readonly Chapter[] = [
	newGrad('catalog', 'Catalog launch',
		'Orbit Supply puts 1,600 products on sale tomorrow. Keep product pages fast for the launch crowd, then survive a flash sale where every shopper taps at once.',
		['primary-capacity', 'connection-pool']),
	newGrad('guestbook', 'Guestbook',
		'Your personal site’s guestbook runs on two servers when one would do. Simplify it without losing a single signature.',
		['embedded-store']),
	newGrad('edge-cdn', 'Festival poster',
		'Tidepool Festival’s fans open its poster from all over the world. Get it to them fast, then make sure a last-minute correction reaches every fan.',
		['edge-ticket', 'edge-cdn']),
	newGrad('dispatch', 'Dispatch desk',
		'Comet Parcel scans urgent and routine parcels into one queue for two workers. Keep both delivery promises, then make sure web shop orders never ship before their stock is reserved.',
		['priority-fairness', 'keyed-order']),
	newGrad('public-market', 'Public market',
		'Copernicus Market opens to the public tomorrow. Keep its staff pages away from curious guests, then make sure only a listing’s current owner can edit it, even mid-sale.',
		['firewall-rules', 'market-day-policy']),
	newGrad('blog', 'The viral blog',
		'A blog post goes viral just as the editor needs to publish a correction. Keep up with the readers without serving the old version, then choose what stays in a small cache.',
		['redis-hot-key', 'cache-eviction'], true),
	newGrad('night', 'The night shift',
		'One front door serves several teams overnight. Send each request to the right service, let the sales report read totals without touching prices, and ride out a flood of redirects.',
		['api-gateway', 'the-night-shift-policy', 'ingress-rate-limit'], true),
	newGrad('premiere', 'Premiere Night',
		'A film festival opens in six seconds and needs eight playable previews, with HD copies to follow. Later the public network goes down mid-publish.',
		['worker-capacity', 'private-render'], true),
	newGrad('seats', 'Last seat',
		'Two customers race for the last seat at a show, and one is holding a reservation that has already expired. Only the current, valid hold should get the seat.',
		['last-seat-expiry'], true),

	junior('app-outages', 'App outages',
		'Nova Box Office runs its seat map on one Node.js app, and tonight it goes offline for maintenance. Keep the map up through any app outage, then again when ticket sales open and four times as many fans arrive.',
		['lose-an-app', 'survivor-capacity']),
	junior('request-path', 'Size the request path',
		'Kestrel Peak Observatory sends its exposures down a fiber uplink to a Node.js calibration service, and tonight half of them are missing or late. Find where they wait or get dropped, fix each stage, then do it again when the cameras fire all at once and the budget shrinks.',
		['network-bandwidth', 'server-queue', 'packet-budget']),
	junior('render-farm', 'Shared render farm',
		'Paper Kite Studio’s artists share one render farm. Long final renders must be ready for the dailies, while artists sit waiting on quick previews. Decide which nodes take which jobs, and which way a free node may lend a hand.',
		['render-lane', 'render-lending', 'render-review']),
	junior('upload-intake', 'Upload intake',
		'Artists upload images and videos to a festival, and their editor immediately asks whether processing has started. Answer quickly, even when uploads overlap or a connection drops halfway.',
		['buffer-admission', 'async-receipt']),
	junior('worker-recovery', 'Worker recovery',
		'Background workers save customer changes from a queue, and one crashes mid-job. Finish every valid job exactly once, and deal with one job that will never succeed.',
		['worker-ack', 'dead-letters']),
	junior('receipts', 'Lost receipt',
		'A worker saves a change, then crashes before telling the queue it finished. The queue sends the job again. Make sure the change still happens only once.',
		['idempotent-writes']),
	junior('indexes', 'Index updates',
		'A ride app shows nearby drivers, and a search engine indexes web pages. Each relies on an update feed that drops out. Keep results fresh when it comes back, without doing work twice.',
		['location-index', 'search-index']),
	junior('auction-night', 'Auction Night',
		'Bidders pile in as an online auction nears its closing bell. The winning bid must be right, replies must stay fast, and a bid that arrives a moment too late must lose.',
		['auction-night-check', 'auction-night-queue', 'auction-night-closing']),
	junior('midnight-drop', 'Midnight Drop',
		'An outdoor store opens its yearly sale at midnight. First shoppers browse thousands of products at once, then everyone piles onto twelve doorbuster deals.',
		['wide-surge', 'doorbusters']),
	{
		...junior('on-call', 'On call',
			'You are on call at Pulse Fitness when the class schedule slows down at 7 a.m. Find out whether PostgreSQL has too many connections or too little capacity before you fix it, then do it again on a busier Saturday.',
			['oncall-alert', 'oncall-sale']),
		separateBoards: true,
	},
	junior('launch', 'Launch day',
		'A sports site goes live at kickoff and fans keep arriving. Grow with the crowd, plan the servers you lease, and take one out of service without dropping anyone.',
		['watch-party', 'service-growth', 'fleet-planning', 'graceful-drain'], true),
	junior('chat', 'Chat catch-up',
		'A busy chat channel keeps moving while people scroll back through history. A reader’s connection drops and returns, and a late subscriber needs everything they missed.',
		['chat-catch-up-ordered', 'chat-reconnect', 'late-audit'], true),

	senior('video-site', 'Make a video site',
		'Copper Pot Cooking School wants its recipe videos open to everyone. Design the site from a blank floor, then keep it standing as creators upload, a video goes viral, view counts pile up and a zone goes dark.',
		['video-first-design', 'video-uploads', 'video-viral', 'video-views', 'video-zone-failure', 'video-debrief']),
	// Folded into capstones as acts; kept for their content until those acts replace them.
	senior('blog-data', 'Blog data',
		'A small publication imports its archive, then a newsletter sends a rush of readers to one author’s posts. Later the author asks to fix their name on every post.',
		['three-tier-blog', 'blog-schema-design', 'blog-author-rename'], true),
	senior('availability', 'Stay online',
		'Riders check a transit status page all day. Keep it up and current when the network entrance, the main database, or the link between database copies fails.',
		['transit-alerts', 'ingress-failover', 'replica-routing', 'reader-failover', 'remote-commit'], true),
];

const chapterById = new Map(chapters.map((c) => [c.id, c]));
const chapterByWorkload = new Map(chapters.flatMap((c) => c.workloads.map((w) => [w, c] as const)));

export const findChapter = (id: string) => chapterById.get(id);
export const chaptersFor = (tier: Tier) => chapters.filter((c) => c.tier === tier);
export const menuChapters = (tier: Tier) => chaptersFor(tier).filter((c) => !c.hidden);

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
