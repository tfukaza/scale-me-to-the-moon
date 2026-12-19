import { returnsActs } from './returns-acts';
import { aiGoals } from './ai-design';
import { clusterRecaps } from './infrastructure';
import { summaries as storageScripts } from './storage-scripts';
import { summaries as replicasScripts } from './replicas-scripts';
import { summaries as growthScripts } from './growth-scripts';
import { summaries as linksScripts } from './links-scripts';
import { summaries as feedsScripts } from './feeds-scripts';
export interface RecapPage {
	readonly subtitle: string;
	readonly paragraphs: readonly string[];
}

// Scenario-wide lessons stay true even when the player solves goals out of order
// or finds a different passing design. Measured details belong to the goal debrief.
export const recaps: Readonly<Record<string, readonly string[]>> = {
	'returns-desk': returnsActs.map(a => a.summary),
	...Object.fromEntries(aiGoals.map(g=>[g.chapter,[g.summary,g.question]])),
 ...clusterRecaps, ...replicasScripts, ...linksScripts, ...growthScripts, ...feedsScripts, ...storageScripts,
	'first-server': [
		'When someone opens the eclipse story, the [[app server]] looks up the story by its number in the database and sends the page back.',
		'Readers tested [[latency]], the wait for a reply. Rae tested [[read-your-writes]] by saving a correction and checking it appeared when she reopened the story.',
	],
	catalog: [
		'At launch, the database received work faster than it could finish it. More capacity cost the shop money each hour but helped it clear that queue.',
		'During the flash sale, letting every lookup run at once made them compete for processing time. A smaller [[connection pool]] made some shoppers wait briefly so more pages could finish on time. Set it too low and the database sits idle.',
	],
	'blog-data': [
		'Removing the author [[index]] made Rae’s writes faster but made readers wait longer for a list of stories. During the newsletter rush, one extra index update saved many repeated scans.',
		'For one article, a SQL [[join]] matched the post to Ada’s row in one request. Her name lived in one place, so one edit could fix every byline.',
		'[[Denormalization]] copied Ada’s name into a PostgreSQL column. Reading the name in each post cut that to one. Now imagine Rae has to correct every copy.',
	],
	byline: [
		'Should a byline show a writer’s current name or the name printed on publication day? That choice changes what the database should remember.',
		'A [[reference]] lets old stories follow future corrections. An embedded name can preserve a historical byline. Keeping 73 copies current would turn one profile correction into 74 writes.',
	],
	guestbook: [
		'An [[SQLite]] file belongs to its host. Imagine the inn adds a second app server with its own file. A note saved on one could be missing when the next visit goes to the other.',
		'Where would both servers look for the same guestbook? That need for shared access can justify a separate database even before the site gets busy.',
	],
	'edge-cdn': [
		'A nearby copy saves a round trip. When the stage changes, the printed ticket still points to the same address. A [[purge]] clears the old copy so the next visit can fetch the correction.',
		'The gallery needs both editions. Publishing each under a [[versioned URL]] lets the app share the latest link while old bookmarks still work.',
	],
	dispatch: ['Lina’s passport waited behind eight earlier scans under [[FIFO]]. Giving urgent parcels priority got them moving sooner, but each turn they took was a turn the routine truck lost.',
		'If urgent parcels kept coming, routine jobs could wait indefinitely. That’s [[starvation]]. Giving routine parcels a regular turn protected both trucks without hiring another worker.'],
	fulfillment: [
		'[[Chain]] the steps when you know what comes next. A failed reservation stops its shipment.',
		'[[Group by order]] when requests arrive separately. A label waits for its own address change while other orders keep moving.',
		'[[Save progress]] when two confirmations can arrive in either order. PostgreSQL kept the first one through the restart, so the second could release the shipment.',
	],
	'public-market': ['A gateway can block the payouts page only on connections it handles. Every public route must keep seller earnings private.', 'Ada and Bo both signed in. Checking ownership when the database saved each edit let Bo rename the mug and kept Ada’s delayed request from changing his listing.'],
	blog: ['Sharing one copy of the guide spared PostgreSQL repeated lookups. A longer lifetime also gave old directions more time to circulate unless the app refreshed or removed the copy on edit.',
		'With room for two pages, [[eviction]] decides who waits next. Keeping the recently read guide helps a returning guide reader. An archive reader might have preferred the opposite choice.'],
	night: ['Routing Jo’s search required both an address match and an app that handled it. Reaching the right app still left the app responsible for checking who could read sales or edit prices.',
		'Limiting redirects left room for articles. Too strict a limit would keep readers from getting an address in the first place. Check both steps of Jo’s visit.'],
	premiere: ['Extra encoding slots cost money. Giving previews an earlier turn let visitors choose films sooner while the longer HD jobs waited.',
		'Finishing a film and delivering it are separate steps. A private route to [[Amazon S3]] let both HD copies reach the screening room’s library. The third upload never reached the queue, so its director still needs to retry.'],
	seats: [
		'A seat number identifies the seat. A hold ID identifies one opportunity to buy it. Even the same customer might reserve the same seat twice.',
		'Check the hold, buyer and expiry in the same [[atomic]] operation that records the purchase. Otherwise a valid hold could change between the check and the sale.',
	],
	'app-outages': ['The same backup that covered maintenance could fall behind during ticket sales. To plan for a failure, subtract the largest app’s capacity before comparing what’s left with peak demand.', 'Spare capacity costs money even when it sits idle. What would an hour of missed ticket sales cost the box office?'],
	'request-path': ['A faster link moves images sooner. A buffer gives a burst somewhere to wait. Worker threads process the images that arrive. Follow an image from end to end to see which stage needs help.'],
	'render-farm': ['Reserving workers protects previews from long renders. Lending idle capacity can cut waiting, but a worker already busy rendering may be unavailable when the next preview arrives.'],
	'upload-intake': ['Accepting a video and finishing it are separate promises. A shared job record lets an artist check progress after the upload ends. Frequent polling spends capacity that other artists need to submit work.'],
	receipts: ['A crash after saving points can cause the queue to deliver the same order again. An [[idempotent]] update leaves the balance unchanged on retry.', 'Retry temporary failures. Set malformed jobs aside so they stop competing with valid orders.'],
	indexes: ['A saved position tells the indexer where to resume. It only helps if the log still holds the missed updates. A repeated update must also be safe to apply. Check both how far the index trails the feed and what readers see after recovery.'],
	'auction-night': ['Bids for one lot compete for the same winning price. Other lots can proceed independently. Check the deadline at the decision point because a bid can wait in line past closing.'],
	'midnight-drop': ['Thousands of different product pages give a cache few chances to reuse a copy. Twelve popular deals change the economics. Compare database work during each rush and check what a shopper sees after a price edit.'],
	'on-call': ['A slow page tells you where customers feel the delay. Compare the queue at the app with work at the database during the same burst. Adding workers upstream can send even more work to a busy database.'],
	'video-site': ['Uploading a recipe, preparing a playable copy and serving viewers put pressure on different parts of the site. Trace each path separately.', 'A popular video makes copies valuable, but recording views still creates writes. Losing a zone tests whether the surviving paths have enough capacity for both.'],
	'room-to-grow': ['A ready machine still needs time to start the app. Work backward from ticket sales and allow time for both the node and its Pods to start.'],
	'second-rush': ['Releasing idle hosts saves money during the lull. Keeping some ready buys time when the second lunch rush arrives before replacements can start.'],
	'buy-or-rent': ['Rentals can start before purchased hardware arrives. A longer job spreads the purchase price over more busy days. A rental commitment lowers the rate but charges for quiet hours too. Include the cost of renting while hardware is on its way.'],
	'hosting-bill': ['Idle machines keep costing money after a batch finishes. A commitment pays off on demand that recurs every hour. Unused coverage expires, so buying enough for payday can leave you paying for idle capacity all month.'],
	'live-sports': ['Starting hosts early covers kickoff. Overtime tests the other end of the schedule. Releasing capacity too soon leaves fans stranded before the final whistle.'],
	'render-platform': ['Large machines pack more work onto one host. Check the capacity lost when one fails and the cost of rented machines while replacements are in transit.'],
	'capacity-plan': ['A low average bill can hide a shortage in the fastest growth forecast. Check the worst service result alongside the average cost before committing to a fleet.'],
	'cloud-migration': ['Moving customers in waves changes how much capacity you need in each place. Include private link charges, idle hardware and commitments that outlast the move.'],
};
