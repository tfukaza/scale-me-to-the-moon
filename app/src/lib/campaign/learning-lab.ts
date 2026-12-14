import { aiGoals, reference } from './ai-design';
import { dataLessons, dataHandoffs } from './data-lessons';
import { chapterLocation } from './chapters';
import { isLabWorkload } from './lab-profiles';
import { attach, install, installSqlite, type Installation } from './equipment';
import { installedMission } from './workshop-run';
import { starterInstallation } from './workshop-design';
import { capacityField, recipeControl } from './inspector-profiles';
import { measure } from './runtime';

import { videoReferences } from './video-designs';
import { lendToFinals, lendToPreviews, previewNode, quickLane } from './render-designs';
import { lab, node, policy, wire, type Lesson, type LessonHandoff } from './lesson-design';
import { labLessons, labHandoffs } from './lab-lessons';

function cache(b: Installation, ttl: number) {
	wire(b, 'app', 'cache', 'db');
	node(b, 'cache').settings.ttl = String(ttl);
}
const appsOf = (b: Installation) => b.nodes.filter(machine => machine.tool === 'app');
/** Sends every app's queries through one PgBouncer instead of each app's own connections. */
function poolApps(b: Installation, connections: string) {
	const db = node(b, 'db'), pool = node(b, 'pool');
	pool.settings.connections = connections;
	for (const app of appsOf(b)) {
		b.links = b.links.filter(([from, to]) => !(from === app.id && to === db.id));
		attach(b, app, pool);
	}
	if (!b.links.some(([from, to]) => from === pool.id && to === db.id)) attach(b, pool, db);
}
function subscriber(b: Installation, tool: 'index' | 'worker', resume: boolean) {
	node(b, tool).settings.resume = resume ? 'Committed offset' : 'Latest offset';
}
export const lessons: Readonly<Record<string, Lesson>> = {
	...Object.fromEntries(aiGoals.map(g => {
		const metric = {
			search: g.stress ? 'Private passages' : 'Latency p95 (ms)',
			platform: ({'platform-teams':'Tokens','platform-status':'POST max (ms)','platform-surge':'Support max (ms)','platform-recovery':'Lost runs'} as Record<string,string>)[g.id],
			inference: 'First token p95 (ms)',

		}[g.design.kind];
		return [g.id, lab(g.title, g.story, g.design.assumptions, 'Design', ['Starter', 'Reference'],
			metric, g.summary, g.reference, (board, i) => { if (i) reference(board, g); })];
	})),
	...labLessons, ...dataLessons,
	'embedded-store': {
		...lab('SQLite or a database service?',
			'SQLite runs in the application process and uses a local file. It removes the database network hop and fits a single host with modest write contention. SQLite permits one writer at a time per database. PostgreSQL serves independent application hosts and can run concurrent writes, subject to transaction conflicts.',
			'A visitor signs the same guestbook once and reads the signature back with each design.',
			'Storage layout',
			['Separate PostgreSQL', 'Embedded SQLite'],
			'Separate database servers',
			'Both layouts store and return the signature. SQLite meets the single-host requirement without running a database service. Adding app hosts would change the decision because each local file would have its own data.',
			'Use Build to install a SQLite file on Node.js and choose Embedded SQLite under Storage binding. Remove the separate PostgreSQL server to meet the single-host goal.',
			(b, i) => {
				if (!i) return;
				const app = node(b, 'app');
				const database = node(b, 'db');
				b.nodes = b.nodes.filter(other => other !== database);
				b.links = b.links.filter(([from, to]) => from !== database.id && to !== database.id);
				app.settings.destination = 'Embedded SQLite';
				installSqlite(app);
			},
		),
		comparison: [
			{ metric: 'Matching records read back', label: 'Verified signatures' },
			{ metric: 'Separate database servers', label: 'Database servers' },
		],
	},
	'primary-capacity': lab(
		'Find the busy server',
		'At launch, catalog lookups hit many different product keys. Diagnose the queue at PostgreSQL before increasing app capacity. The bottleneck is where extra service capacity can change the deadline result.',
		'The same catalog shoppers visit a two-slot application. Only the database size changes.',
		'Database capacity',
		['1×', '2×', '3×'],
		'Timely reads (%)',
		'Compare the change in timely reads against the extra lease. Once another tier limits throughput, scaling PostgreSQL further gives diminishing returns.',
		'Inspect PostgreSQL to change Capacity. Use Measure to compare timely replies and the hourly lease.',
		(b, i) => {
			node(b, 'db').level = i + 1;
		},
	),
	'connection-pool': lab(
		'Fewer connections, faster database',
		'Each PostgreSQL connection is a whole process. A few busy ones run at full speed; past roughly two per CPU core they compete for CPU and every query slows. PgBouncer caps how many reach PostgreSQL and makes the rest wait a moment in line.',
		'The noon rush arrives at PgBouncer wired between Node.js and PostgreSQL at 2×.',
		'Server connections',
		['20', '10'],
		'Timely reads (%)',
		'With 20 server connections the rush keeps them all busy, PostgreSQL slows, and the line never clears. With 10, PostgreSQL stays at full speed and the short line drains within a second.',
		'Size a pool to what the database runs well, not to the number of callers.',
		(b, i) => {
			poolApps(b, ['20', '10'][i]);
		},
	),
	'redis-hot-key': lab(
		'How long does a correction take?',
		'With cache-aside Redis, updating PostgreSQL leaves the cached version in place until expiry or invalidation. Here public reads use Redis and editor rereads go straight to the primary.',
		'Readers keep reopening a popular post while an author corrects it.',
		'Cache lifetime',
		['8 s', '4 s', '1 s'],
		'Stale public replies',
		'With expiry alone, the stale window depends on the remaining TTL when the edit lands. Shorter TTLs refresh more often and can send more lookups to PostgreSQL during a surge. Deleting or updating the copy on edit closes the window without shortening the TTL.',
		'Measure public freshness and the author’s own reread separately.',
		(b, i) => cache(b, [8, 4, 1][i]),
	),
	'cache-eviction': lab(
		'Which page stays in memory?',
		'Eviction makes room when a cache is full. Arrival order remembers when each page entered. Least recently used also remembers which page a reader last touched.',
		'Two pages fit. Readers open featured, archive, featured, new, then archive again.',
		'Eviction',
		['Arrival order', 'Least recently used'],
		'Cache hits with archive last',
		'Touching featured changes which page is oldest by recent use. The last archive request reveals which page survived. A different final request can reverse the result.',
		'Look at both access sequences in the measured eviction trace.',
		(b, i) => {
			cache(b, 8);
			node(b, 'cache').settings.eviction = i ? 'Least recently used' : 'First in, first out';
		},
	),
	'watch-party': lab(
		'A crowd asking the same question',
		'This workload repeatedly requests one fixture key. That locality makes cache-aside Redis effective once the key is warm. A catalog browsing workload over many keys may need more database capacity instead.',
		'A crowd opens the same live fixture. Both runs use the same app and database capacity.',
		'Read path',
		['Direct to database', 'Add a shared cache'],
		'Timely reads (%)',
		'The first reader fills the cache. Later readers can avoid waiting behind the crowd at the origin until the copy expires.',
		'Check whether repeated reads or distinct items dominate this scenario’s traffic.',
		(b, i) => {
			node(b, 'app').level = 2;
			if (i) cache(b, 4);
		},
	),
	'wide-surge': lab(
		'Many products, few repeat reads', 'A cache saves little work on a broad catalog.',
		'Both apps share Redis and PgBouncer.', 'PostgreSQL capacity', ['1×','2×'], 'Timely reads (%)',
		'The database answers more misses with extra capacity.', 'Compare app headroom with database demand.',
		(b,i) => { for(const app of appsOf(b)) app.level=1; node(b,'db').level=i+1; }),
	'oncall-alert': lab(
		'Where is the delay?', 'A slow app can leave database cores idle.',
		'The same booking rush reaches one app.', 'Node.js capacity', ['1×','2×'], 'Timely reads (%)',
		'More app capacity lets queries reach storage sooner.', 'Check which stage has spare capacity.',
		(b,i) => { node(b,'app').level=i+1; }),
	'oncall-sale': lab(
		'Saturday demand', 'Three apps now send enough work to saturate storage.',
		'The Saturday sale uses the same connection pool.', 'PostgreSQL capacity', ['2×','3×'], 'Timely reads (%)',
		'At 2× the database runs at full speed and still falls behind.', 'Compare queries asked and answered.',
		(b,i) => { node(b,'db').level=i+2; }),
	doorbusters: lab(
		'What happens to a cached price?', 'Edits can leave copies out of date.',
		'The same twelve deals are popular in both runs.', 'On edit', ['Leave copy','Delete copy'], 'Stale public replies',
		'Deleting a copy makes the next reader fetch the new price.', 'Compare stale prices with the merchant’s own reread.',
		(b,i) => { for(const app of appsOf(b)) app.level=2; node(b,'cache').settings.writes=i?'Delete copy (invalidate)':'Leave copy (write-around)'; }),
	'service-growth': lab(
		'Launches change the workload',
		'Launching every product at once overlaps several traffic mixes on the same installed capacity. Staging changes the timing of demand and which cohorts share the bottleneck.',
		'The same installed service opens its feed, shop, links and video products. Change when those customers arrive.',
		'Launch schedule',
		['All products together', 'Feed before other products'],
		'Web replies served',
		'The launch schedule changes offered traffic as well as timing. Compare satisfaction by cohort, since a higher reply count can also come from more demand.',
		'Check which customer group struggles before changing capacity.',
		(b, i) => {
			node(b, 'app').level = 3;
			policy(b, 'service-growth', 'app', 'launch', i ? 'Feed first' : 'Launch together');
		},
	),
	'fleet-planning': lab(
		'Ready capacity has a price',
		'A warm instance is already running when traffic arrives. A reserved instance is a billing commitment. Raising the warm minimum affects readiness even when the reservation stays fixed.',
		'Three installed slots face a traffic surge. The reservation stays the same in both runs.',
		'Minimum warm instances',
		['1', '2', '3'],
		'Opening rush · Lease credits',
		'Keeping more instances warm consumes more lease credits during quiet periods. It also changes how many customers must wait for another instance to start.',
		'Use the opening rush and steady traffic results to judge the same fleet.',
		(b, i) => {
			node(b, 'app').level = 3;
			policy(b, 'warm-capacity', 'app', 'minimum', String(i + 1));
		},
	),
	'graceful-drain': lab(
		'Retire a busy instance',
		'Stop routing new requests to the retiring instance, then let its in-flight work finish before shutdown. The application’s drain window and the process termination deadline have to agree.',
		'One of three instances retires while customers are waiting for replies.',
		'Retirement',
		['Terminate immediately', 'Drain accepted requests'],
		'In-flight replies lost',
		'The difference comes from replies owned by the retiring instance. Both runs still remove capacity from the fleet.',
		'Check both the lost replies and the number of ready instances after retirement.',
		(b, i) => {
			node(b, 'app').level = 3;
			policy(b, 'graceful-drain', 'app', 'remove', i ? 'Drain outstanding work' : 'Terminate immediately');
		},
	),
	'worker-capacity': lab(
		'Who gets the next worker?',
		'The FFmpeg scheduler is non-preemptive. Priority affects the next dispatch. A preview with an earlier deadline still has to wait if every worker is encoding HD.',
		'Two FFmpeg slots share short previews and long HD jobs. Hold capacity fixed and change the order in which waiting jobs start.',
		'Dispatch',
		['Arrival order', 'HD priority', 'Weighted HD preference'],
		'Previews by 6 s',
		'Giving long jobs more turns can delay short jobs even when both workers stay busy. A busy worker and a preview delivered before opening measure different things.',
		'Try your own scheduling and capacity choices, then check both film deadlines.',
		(b, i) => {
			node(b, 'encode').level = 2;
			Object.assign(node(b, 'queue').settings, {
				discipline: ['Arrival order', 'Strict priority', 'Weighted 2:1'][i],
				preferred: 'HD',
			});
		},
	),
	'private-render': lab(
		'Follow an accepted upload',
		'An upload acknowledgement moves responsibility for the job to the service. A public ingress failure can block new submissions while the broker, FFmpeg and object store still have work to finish internally.',
		'One film reaches the queue before the public line closes. Another arrives after the cut.',
		'Worker output',
		['No storage cable', 'Private storage connected'],
		'Published renditions',
		'The second upload never enters the queue. The first can finish encoding in either design, but only a write to object storage completes the original delivery promise.',
		'Use the delivery trace to distinguish a refused upload from a missing rendition.',
		(b, i) => {
			if (i) wire(b, 'encode', 'object');
		},
	),
	'priority-fairness': lab(
		'What happens to routine parcels?',
		'Strict priority always serves the preferred class when both are waiting. Weighted scheduling gives the other class a turn as well.',
		'Two workers share routine parcels and an arriving urgent stream. Both policies prefer urgent parcels.',
		'Dispatch',
		['Strict priority', 'Weighted 2:1', 'Arrival order'],
		'Routine scans within 6 s',
		'The urgent stream can occupy both workers while routine work ages. Sharing contested turns changes which parcels finish before their own deadlines.',
		'Compare both classes. Counting all completed scans can hide an entire class missing its deadline.',
		(b, i) =>
			Object.assign(node(b, 'queue').settings, {
				preferred: 'urgent',
				discipline: ['Strict priority', 'Weighted 2:1', 'Arrival order'][i],
			}),
	),
	'task-chain': lab(
		'When can shipping begin?', 'A shipment needs a successful reservation.',
		'Four orders arrive and one item is unavailable.', 'Workflow',
		['Parallel','One at a time','Celery chain'], 'Orders shipped by 8 s',
		'A chain stops when the reservation fails. Independent orders still run together.',
		'Compare the shipping times and the sold-out order.',
		(b,i) => { node(b,'app').settings.workflow = ['Parallel','One at a time','Celery chain'][i]; },
	),
	'keyed-order': lab(
		'Which jobs belong together?', 'A broker can deliver one job at a time per message group.',
		'Three customers change addresses before printing.', 'Message group',
		['Job ID','One group','Order ID'], 'Correct labels by 8 s',
		'One group delays other customers. Unique job IDs let printing overtake an update.',
		'Choose a group on Node.js and compare correct labels by pickup.',
		(b,i) => { node(b,'app').settings.groupBy = ['Job ID','One group','Order ID'][i]; },
	),
	'order-recovery': lab(
		'Which orders survive?', 'Memory disappears when the dispatcher restarts.',
		'Two customers have just one confirmation at 5 seconds.', 'Order progress',
		['Memory','PostgreSQL'], 'Orders shipped by 11 s',
		'Storing each confirmation outside the process lets the dispatcher recover it.',
		'Compare orders 2 and 3 across the restart.',
		(b,i) => { if (i) { wire(b,'app','db'); node(b,'app').settings.tracking = 'PostgreSQL'; } },
	),
	'idempotent-writes': lab(
		'One order, two deliveries',
		'Maya earns 10 loyalty points on order 2. A Celery worker saves them in PostgreSQL, then crashes before it can tell the RabbitMQ queue.',
		'“On handoff” clears the job as soon as a worker takes it. Maya keeps her points here, but a crash just before the write would cost her all 10. “After commit” waits for confirmation of the write, so RabbitMQ can retry in either case.',
		'Repeated write',
		['Apply again', 'Reuse receipt'],
		'Duplicate writes',
		'The database can store a receipt alongside the points. It takes extra space, but the order ID lets the database recognize a retry and return the receipt without adding points again. Repeating a job with the same effect as doing it once is called idempotency.',
		'Choose Worker acknowledgement and Maximum attempts in RabbitMQ. A retry can recover a failed write. A malformed job fails every time, so the queue quarantines it after the last attempt. Then set Repeated write in the database and select Measure.',
		(b, i) => {
			node(b, 'queue').settings.ack = 'After commit';
			node(b, 'db').settings.dedup = i ? 'Reuse receipt' : 'Apply again';
		},
	),
	'api-gateway': lab(
		'Send a request to its owner',
		'The gateway can route by the HTTP request path once it can inspect the request. Picking an upstream by connection order ignores which service owns each route.',
		'One application serves feed requests and another serves search. Eight visitors alternate between them.',
		'Forwarding policy',
		['First connected service', 'Match the requested endpoint'],
		'Requests routed to their service',
		'Both policies reach a healthy upstream. Path matching sends feed and search to their owners, so a successful connection alone cannot diagnose this routing error.',
		'Inspect the connected applications as well as the gateway’s forwarding rule.',
		(b, i) => {
			const search = install(b, 'app', 400, 390);
			search.settings.endpoint = '/api/search';
			attach(b, node(b, 'gateway'), search);
			policy(b, 'api-gateway', 'gateway', 'route', i ? 'Match endpoint' : 'All traffic to blog');
		},
	),
	'the-night-shift-policy': lab(
		'Who may change a listing?',
		'Authorization checks who made a request, which resource they named and what operation they want. Signing in establishes identity. It does not grant ownership of every listing.',
		'The same guests, listing owners and reporting worker use an app with a connected store. Only the write permission changes.',
		'Write permission',
		['Any signed-in visitor', 'Listing owner'],
		'Unauthorized writes',
		'A signed-in customer can still name someone else’s listing. Checking the owner against the requested resource changes which writes get through.',
		'Test the allowed reads and the denied writes before accepting a policy.',
		(b, i) => {
			node(b, 'app').settings.write = i ? 'Listing owner' : 'Signed-in users';
		},
	),
	'ingress-rate-limit': lab(
		'What does an admission limit protect?',
		'A gateway can cap admissions for one endpoint. Requests refused there leave capacity available for other work, while fewer customers on the limited endpoint receive a reply.',
		'Redirect traffic arrives in bursts while article readers use the same servers.',
		'Redirect admissions',
		['Unlimited', '6 per second', '2 per second'],
		'Refusals at ingress',
		'The gateway can refuse work before it occupies the app and database. Each refusal has a customer cost even when article latency improves.',
		'Read the redirect and article deadlines together.',
		(b, i) => policy(b, 'ingress-rate-limit', 'gateway', 'limit', ['Unlimited', '6', '2'][i]),
	),
	'last-seat-expiry': lab(
		'Is the hold still valid at checkout?',
		'A reservation names a particular hold and has an expiry time. The database clock at the moment of checkout determines whether that hold can still be redeemed.',
		'Two buyers compete for seats. An additional checkout reaches storage at its expiry boundary.',
		'Expiry check',
		['No deadline', 'Check the storage clock'],
		'Wrong replies',
		'A matching hold ID proves which reservation the buyer presents. The deadline determines whether that reservation can still authorize a purchase.',
		'Compare the promise to the buyer with the final owner stored for the seat.',
		(b, i) =>
			Object.assign(node(b, 'mysql').settings, {
				check: 'Database commit',
				owner: 'Seat + hold ID',
				expiry: i ? 'clock < expiresAt' : 'None',
			}),
	),
	'chat-catch-up-ordered': lab(
		'Two messages have the same timestamp',
		'A pagination cursor marks where the last page ended. When messages share a timestamp, a second field can distinguish the exact message at the boundary.',
		'A reader pages through a channel with tied timestamps. The channel partition and index order stay fixed.',
		'Page cursor',
		['Sent time', 'Sent time and message ID'],
		'Wrong replies',
		'A time-only cursor cannot distinguish two messages posted at that instant. A stable tie-breaker lets the following page resume at a precise record.',
		'Inspect the boundary between pages as well as the time needed to fetch them.',
		(b, i) =>
			Object.assign(node(b, 'db').settings, {
				group: 'Channel',
				ordered: 'Sent time + message ID',
				cursor: i ? 'Sent time + message ID' : 'Sent time',
			}),
	),
	'chat-reconnect': lab(
		'Where does a reader resume?',
		'Start a reconnect from the last processed offset to catch up after an interruption. Starting at the tail gives live updates but skips the gap. Replaying from a checkpoint can redeliver any events processed after that checkpoint.',
		'A chat reader disconnects before a message arrives and reconnects a few seconds later.',
		'Subscription start',
		['Newest event', 'Saved offset'],
		'Live records delivered',
		'The saved offset lets the reader request the gap. Recovering a gap also depends on the log still retaining those records.',
		'Follow the reader across disconnection and check which messages actually arrived.',
		(b, i) => subscriber(b, 'worker', !!i),
	),
	'late-audit': lab(
		'Can a late reader recover the beginning?',
		'Independent consumer groups keep their own positions in a log. Retention sets how long a record stays available, even if an earlier group has read it.',
		'A live reader keeps up. A separate auditor begins at 12 seconds and asks for earlier records.',
		'Log retention',
		['8 seconds', '20 seconds'],
		'Audit records delivered',
		'The auditor’s bookmark describes what it wants to read. It cannot recover records already expired from the log.',
		'Compare the live reader’s count with the auditor’s after the same incoming stream.',
		(b, i) => {
			const a = install(b, 'worker', 340, 440);
			Object.assign(a.settings, { group: 'Audit', resume: 'Committed offset' });
			attach(b, node(b, 'log'), a);
			node(b, 'log').settings.storage = i ? '20 seconds' : '8 seconds';
		},
	),
	'location-index': lab(
		'How recent is the location index?',
		'The location index is a materialized view of the event log. It can answer lookups while the indexer is behind. Track the version or consumer position to tell whether a successful response is current.',
		'A driver moves while the location index is offline. The log still has the update when the index reconnects.',
		'Indexer restart',
		['Newest event', 'Saved offset'],
		'Latest indexed version',
		'A successful lookup can still return an old position. Replaying missed updates brings the indexed version closer to the version the driver published.',
		'Check the version returned after the outage.',
		(b, i) => subscriber(b, 'index', !!i),
	),
	'search-index': lab(
		'One page, two crawl events',
		'A page version identifies particular content. Repeated delivery of the same page and version need not cause another index write.',
		'The recovering indexer replays two crawl events for the same URL and version.',
		'Repeated version',
		['Index each delivery', 'Ignore indexed version'],
		'Index writes',
		'Both events reach the indexer. Remembering the stored version changes the number of writes without removing a distinct page.',
		'Compare distinct pages with total index writes after replay.',
		(b, i) => {
			subscriber(b, 'index', true);
			node(b, 'log').settings.storage = '20 seconds';
			node(b, 'index').settings.duplicate = i ? 'Ignore indexed version' : 'Index again';
		},
	),
	'transit-alerts': lab(
		'When fast replies carry yesterday’s alert',
		'A cached alert can arrive on time with an obsolete version. Readers care about the version as well as delivery time when dispatch changes an alert.',
		'A dispatcher posts updates while commuters repeatedly read the current alert.',
		'Cache lifetime',
		['8 seconds', '2 seconds', '1 second'],
		'Stale public replies',
		'An unexpired copy can outlive a dispatch update. Fetching more often improves freshness but makes more work for the origin. Invalidating or writing through on each update keeps the long TTL and still serves the new alert.',
		'Inspect the stale replies alongside the dispatcher’s own rereads.',
		(b, i) => {
			node(b, 'app').level = 2;
			cache(b, [8, 2, 1][i]);
		},
	),
	'ingress-failover': lab(
		'Two cables can share one failure',
		'A redundant path must survive the same fault that removes the first path. Two fibers can still depend on a single gateway.',
		'The original fiber and gateway are already wired. A second fiber uses the same gateway or reaches the app independently.',
		'Second fiber',
		['Through the same gateway', 'Direct to the application'],
		'Qualified fault cases (%)',
		'A shared gateway can disconnect both fibers when it fails. Following each path to the app reveals which equipment both paths depend on.',
		'Replay the fault that removes a shared component.',
		(b, i) => attach(b, install(b, 'fiber', 110, 390), node(b, i ? 'app' : 'gateway')),
	),
	'replica-routing': lab(
		'Can the author read their own edit?',
		'Asynchronous replicas can serve reads before replaying the writer’s last commit. Sending every read to replicas reduces primary load, but can violate read-your-writes.',
		'The writer supplies a replica, and both have a read path from the application. Compare which readers use the replica.',
		'Readers sent to replicas',
		['Everyone', 'Public readers only'],
		'Fresh author rereads',
		'Routing changes where the reread is answered. Sending a just-published author back to the writer avoids waiting for the replica to catch up.',
		'Check freshness for authors and response times for the public reading crowd.',
		(b, i) => {
			node(b, 'app').level = 3;
			node(b, 'replica').level = 4;
			wire(b, 'db', 'replica');
			wire(b, 'app', 'replica');
			policy(b, 'replica-routing', 'app', 'route', i ? 'Public reads' : 'All reads');
		},
	),
	'reader-failover': lab(
		'A copy still needs a read path',
		'Replication and read routing have separate failure modes. A replica can be caught up before an outage and still be ineligible for application traffic.',
		'A replica receives the current publication before the writer loses power.',
		'App-to-replica path',
		['Disconnected', 'Connected'],
		'Qualified fault cases (%)',
		'Receiving a copy and serving it are different operations. During writer loss, the reader needs a reachable server that already holds the version.',
		'Trace both the copy’s journey and the reader’s request.',
		(b, i) => {
			wire(b, 'db', 'replica');
			if (i) wire(b, 'app', 'replica');
		},
	),
	'remote-commit': lab(
		'What did the acknowledgement promise?',
		'A local acknowledgement confirms a write on the writer. A replicated acknowledgement waits for a second copy. A cable cut changes what the system can confirm.',
		'An edit arrives with a healthy replica. A second edit arrives during a cable cut, then the writer fails.',
		'Acknowledgement',
		['Local commit', 'Wait for replica'],
		'Edits acknowledged during the cut',
		'Waiting for a replica trades write availability during the cut for a stronger promise about recovery. Inspect which acknowledged versions survive the writer.',
		'Compare acknowledgements during the cut with recovered edits after the failure.',
		(b, i) => {
			wire(b, 'db', 'replica');
			node(b, 'db').settings.commit = i ? 'Wait for replica' : 'Acknowledge locally';
		},
	),
	'render-lane': lab(
		'Share every node, or keep a quick lane?',
		'A render node cannot stop a final halfway. When every node takes every job, the finals queued first take all of them, and a preview waits until one finishes. A quick lane is a node that takes only previews, so one is always free for them.',
		'Four finals queue at the start and artists preview one shot a second. Only how the three nodes split the work changes.',
		'Render lanes',
		['One shared queue', 'Quick lane'],
		'Previews within 1.5 s (%)',
		'Shared, all three nodes start finals at once and previews wait up to six seconds. With a quick lane, previews always find their node free, and the two final nodes still finish well before the dailies.',
		'Add a second RabbitMQ, set it to take preview renders and the first to take final renders, connect Node.js to both, and cable the third render node to the preview queue only.',
		(b, i) => { if (i) quickLane(b); },
	),
	'render-lending': lab(
		'Which way may a node lend?',
		'A free node can take work from another lane, but it is not free again until that job ends. A final keeps a node for six seconds; a preview, half a second. Lend a node only to work that is short compared with how soon you need the node back.',
		'The team reviews at once after the finals are done. Keep the quick lane and change only which way the nodes lend.',
		'Lending',
		['Quick node lends to finals', 'Final nodes lend to previews'],
		'Previews within 1.5 s (%)',
		'When the quick node lends to finals, a final holds it just as previews arrive. When the final nodes lend to previews, they finish their finals first, then help with the rush and are back within half a second.',
		'Cable the preview queue to both final nodes and keep their Checks first on Final queue. Leave the quick node on the preview queue only.',
		(b, i) => { if (i) lendToPreviews(b); else lendToFinals(b); },
	),
	'render-review': lab(
		'Lend, or reserve more?',
		'Lending helps only when the lender is idle. If the rush comes while every final node is mid-render, nobody can lend. Then previews need more capacity of their own: another node, or a bigger one.',
		'The review moves to 6 s, while every final is still rendering. Keep the lanes and lending, and change only the preview capacity.',
		'Preview capacity',
		['One quick node', 'A second quick node'],
		'Previews within 1.5 s (%)',
		'With one quick node, the rush queues behind it and the final nodes cannot help until their finals end. A second node on the preview queue takes half the rush.',
		'Build a fourth render node and cable the preview queue to it and it to S3, or raise the quick node to 2×.',
		(b, i) => { if (i) previewNode(b); },
	),
	'video-first-design': lab(
		'Where does the watch page wait?',
		'A video site serves three kinds of request at once. Watch pages read a row from PostgreSQL, segments stream megabytes from S3, and uploads are transcoded on the app before they are stored. They all pass through Node.js, so the busiest machine sets everyone’s reply time.',
		'The cooking school’s viewers and creators visit a site with PostgreSQL and S3 wired. Only the size of Node.js changes.',
		'Node.js capacity',
		['1×', '2×'],
		'Watch page p95 (ms)',
		'At 1× Node.js spends most of each second transcoding and streaming, and watch pages queue behind that work. At 2× the same work takes half the time, and watch pages come back well within 200 ms.',
		'Open Node.js and set Capacity to 2×, or put a load balancer in front of two Node.js servers. Check the hourly cost: storage egress is billed on top of the machines.',
		(b, i) => {
			wire(b, 'app', 'db');
			wire(b, 'app', 'object');
			node(b, 'app').level = i + 1;
		},
	),
	'video-uploads': lab(
		'Transcode now or later?',
		'Transcoding a video is slow, heavy work, and the teacher does not need to wait for it. A job queue such as RabbitMQ takes the upload, replies with a receipt at once, and holds the job until a worker such as FFmpeg is free. The web server goes back to serving pages.',
		'Teachers upload three 4K clips a second to the first design. Only where the transcoding runs changes.',
		'Transcoding',
		['On Node.js', 'Queued for FFmpeg'],
		'Watch page p95 (ms)',
		'On Node.js each 120 MB clip takes as long as sixty watch pages, so pages wait behind it and many are turned away. Queued, Node.js only receives the file, and FFmpeg works through the jobs on its own slots.',
		'Build RabbitMQ and FFmpeg. Connect Node.js to RabbitMQ, RabbitMQ to FFmpeg and FFmpeg to S3, then size FFmpeg so the queue does not grow.',
		(b, i) => { if (i) videoReferences[1](b); },
	),
	'video-viral': lab(
		'Copy the hot video',
		'When most viewers want the same video, keep copies of it close to them. Cloudflare keeps segments in cities near the viewers; Redis keeps the watch page in memory in front of PostgreSQL.',
		'Five times the viewers, four in five on one video, against the upload design with Node.js at 2×. Only the copies change.',
		'Copies',
		['None', 'Cloudflare and Redis'],
		'Watch page p95 (ms)',
		'Without copies every request reaches Node.js, PostgreSQL and S3, and the queues overflow. With them most segments end at Cloudflare and most pages at Redis.',
		'Build Cloudflare between Public fiber and Node.js, and Redis between Node.js and PostgreSQL.',
		(b, i) => { if (i) videoReferences[2](b); else node(b, 'app').level = 2; },
	),
	'video-views': lab(
		'Write every view, or batch them?',
		'Every view adds one to its video’s counter. Written straight to PostgreSQL, each increment locks the video’s row until it commits, so a popular video’s views line up one by one. Kafka takes the views at once and ClickHouse adds them up in batches.',
		'120 views a second, four in five for the bread video, on the viral design. Only where views are counted changes.',
		'View counter',
		['PostgreSQL row', 'Kafka and ClickHouse'],
		'Failed requests (%)',
		'On the row, about half the requests time out waiting for its lock. Batched, one write a second counts them all.',
		'Build Kafka and ClickHouse. Connect Node.js to Kafka and Kafka to ClickHouse.',
		(b, i) => { if (i) videoReferences[3](b); },
	),
	'video-zone-failure': lab(
		'One site or two?',
		'A cloud zone can lose power. Machines that sit in one site go dark with it; a copy in a second site that can carry the load alone keeps the service up. Cloudflare checks its origins and sends viewers to whichever one still answers.',
		'Site A, then Site B, loses power during the run. Only whether Node.js and PostgreSQL have a copy in Site B changes.',
		'Site B',
		['Nothing', 'Node.js, a replica and Redis'],
		'Failed requests (%)',
		'With one site, every request during its outage fails. With two, only the requests in flight at the moment the power goes are lost.',
		'Add a Node.js, a PostgreSQL replica and a Redis, set them to Site B, and cable them like the originals.',
		(b, i) => { if (i) videoReferences[4](b); },
	),
	'video-debrief': lab(
		'What does the insurance cost?',
		'Every copy in Site B is insurance: it costs money every hour and pays out only when a zone fails. A design review asks you to price it, so the business can decide.',
		'Everything at once, with the zone drill. Only whether the Site B copies are installed changes.',
		'Site B copies',
		['Installed', 'Removed'],
		'Monthly cost ($)',
		'With them the site rides out both outages; without them it costs less each month and fails every request while Site A is dark.',
		'Keep or remove the Site B machines, then compare the monthly cost with the failed requests.',
		(b, i) => {
			if (!i) return;
			const gone = new Set(b.nodes.filter(n => n.settings.site === 'Site B').map(n => n.id));
			b.nodes = b.nodes.filter(n => !gone.has(n.id));
			b.links = b.links.filter(([from, to]) => !gone.has(from) && !gone.has(to));
		},
	),
};

function lessonMetrics(id: string, choice: number) {
	const lesson = lessons[id],
		location = chapterLocation(id);
	if (!lesson || !location || !Number.isInteger(choice) || choice < 0 || choice >= lesson.options.length)
		throw new Error('Unknown lesson experiment');
	const board = starterInstallation(location.chapter, id);
	lesson.configure(board, choice);
	return measure(installedMission(id, board, lesson.variant), {}, isLabWorkload(id) ? 7143 : 1927).metrics;
}
export function observe(id: string, choice: number) {
	const value = lessonMetrics(id, choice)[lessons[id].metric];
	if (!Number.isFinite(value)) throw new Error('Missing lesson observation for ' + id);
	return Math.round(value * 100) / 100;
}
export function lessonComparison(id: string) {
	const lesson = lessons[id];
	const columns = lesson.comparison ?? [{ metric: lesson.metric, label: lesson.metric }];
	return {
		columns,
		rows: lesson.options.map((option, i) => {
			const metrics = lessonMetrics(id, i);
			return { option, values: columns.map(({ metric, unit }) => {
				const value = metrics[metric];
				return Number.isFinite(value) ? String(Math.round(value * 100) / 100) + (unit ?? '') : '—';
			}) };
		}),
	};
}

export const lessonHandoffs: Readonly<Record<string, LessonHandoff>> = {
	...Object.fromEntries(aiGoals.map(g=>[g.id,{tool:g.design.trial[0],field:g.design.trial[1]}])),
 ...labHandoffs, ...dataHandoffs,
	'embedded-store': { tool: 'app', field: 'destination' },
	'primary-capacity': { tool: 'db', field: capacityField },
	'connection-pool': { tool: 'pool', field: 'connections' },
	'redis-hot-key': { tool: 'cache', field: 'ttl' },
	'cache-eviction': { tool: 'cache', field: 'eviction' },
	'watch-party': { tool: 'app' },
	'wide-surge': { tool: 'db', field: '$level' },
	doorbusters: { tool: 'cache', field: 'writes' },
	'oncall-alert': { tool: 'app', field: '$level' },
	'oncall-sale': { tool: 'db', field: '$level' },
	'service-growth': { tool: 'app', field: recipeControl('service-growth', 'launch') },
	'fleet-planning': { tool: 'app', field: recipeControl('warm-capacity', 'minimum') },
	'graceful-drain': { tool: 'app', field: recipeControl('graceful-drain', 'remove') },
	'worker-capacity': { tool: 'queue', field: 'discipline' },
	'private-render': { tool: 'encode' },
	'priority-fairness': { tool: 'queue', field: 'discipline' },
	'task-chain': { tool: 'app', field: 'workflow' },
	'keyed-order': { tool: 'app', field: 'groupBy' },
	'order-recovery': { tool: 'app', field: 'tracking' },
	'idempotent-writes': { tool: 'queue', field: 'ack' },
	'api-gateway': { tool: 'gateway', field: recipeControl('api-gateway', 'route') },
	'the-night-shift-policy': { tool: 'app', field: 'write' },
	'ingress-rate-limit': { tool: 'gateway', field: recipeControl('ingress-rate-limit', 'limit') },
	'last-seat-expiry': { tool: 'mysql', field: 'expiry' },
	'chat-catch-up-ordered': { tool: 'db', field: 'cursor' },
	'chat-reconnect': { tool: 'worker', field: 'resume' },
	'late-audit': { tool: 'log', field: 'storage' },
	'location-index': { tool: 'index', field: 'resume' },
	'search-index': { tool: 'index', field: 'duplicate' },
	'transit-alerts': { tool: 'cache', field: 'ttl' },
	'ingress-failover': { tool: 'fiber' },
	'replica-routing': { tool: 'app', field: recipeControl('replica-routing', 'route') },
	'reader-failover': { tool: 'replica' },
	'remote-commit': { tool: 'db', field: 'commit' },
	'render-lane': { tool: 'queue', field: 'lane' },
	'render-lending': { tool: 'render', field: 'first' },
	'render-review': { tool: 'render', field: capacityField },
	'video-first-design': { tool: 'app', field: capacityField },
	'video-uploads': { tool: 'queue' },
	'video-viral': { tool: 'cdn' },
	'video-views': { tool: 'log' },
	'video-zone-failure': { tool: 'replica' },
	'video-debrief': { tool: 'app' },
};
