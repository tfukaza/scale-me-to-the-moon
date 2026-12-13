import { stackNames } from '../technologies';
import { transferRecipes } from './depth-transfer-catalog';
import { compile, type Experiment } from './experiment';
import { models } from './models';
import { cacheStaleLimit } from './cache-walkthrough';
import type { Dial, ScheduledAction, Settings, Target, Tier } from './runtime';
import { cases } from '../factory/cases/catalog';
import { accessScenarios, accessRuleLabels } from '../factory/access-scenarios';
import { databaseScenarios } from '../factory/field-db/scenarios';
import { cohortKeys, cohortNames } from '../factory/app-growth';
import { contracts } from '../factory/scaling';
import { offers } from '../factory/topology';
import { storageFamilyLabels } from '../factory/link-index';
import { blogCopyOptions, blogDuration, blogIndexOptions, blogInterval, blogLayouts, blogProfiles } from './blog-schema';

const dial = (key: string, label: string, choices: string[], help: string): Dial => ({ key, label, choices, help });
const goal = (metric: string, threshold: number, maximum = false): Target => ({ metric, threshold, maximum });
const event = (second: number, action: string) => ({ at: second * 1000, action });
function exercise(tier: Tier, model: Experiment['model'], stack: string[], duration: number) {
	return (id: string, title: string, objective: string, dials: Dial[], targets: Target[], configuration?: Settings,
		events?: ScheduledAction<string>[]): Experiment => ({ tier, model, stack, duration, id, title, objective, dials, targets, configuration, events });
}
const web = exercise('New Grad', 'publishing', ['Node.js','PostgreSQL','Redis'], 36);
const render = exercise('New Grad', 'render', ['FFmpeg','Worker pool','Video processing'], 40);
const ordered = exercise('New Grad', 'queue', ['RabbitMQ','Message queue','Dispatch'], 22);
const log = exercise('Senior', 'activity', ['Apache Kafka','Event streaming'], 42);
const history = exercise('Senior', 'activity', ['Apache Cassandra','Replication'], 42);
const kube = exercise('Staff', 'cluster', ['Kubernetes','Cluster scheduling'], 60);
const scale = exercise('New Grad', 'scale', ['Application server','Replica pool'], 60);
const workers = dial('workers','Workers',['1','2','4'],'Worker count controls how much work can finish at once.');
const read = dial('read','Read consistency',['ONE','QUORUM'],'A quorum read consults two of the three replicas.');
const lease = dial('host','Cluster capacity',['One node','Lease cloud node'],'Each node supplies CPU and memory for additional Pods.');
const pause = [event(0,'pause'), event(12,'resume')];
const catalogBudget = offers.find(offer => offer.id === 'catalog')!.budget;
const publishingOutcomes = ['On-time public reads', 'Public reads offered', 'Fresh author rereads',
	'Stale public replies', 'Cache misses during peak', 'Peak lease ($/hr)'];
const databaseGuide = { href: '/guide/sql-vs-nosql', label: 'Database design guide' };
const redisHotKey = { href: '/scenarios/redis-hot-key', label: 'Cache a popular post with Redis' };
const blogSchemaChapter = { href: '/scenarios/blog-schema-design', label: 'Design the blog schema' };
const blogRenameChapter = { href: '/scenarios/blog-author-rename', label: 'Rename a prolific author' };
const lostReceipt = { href: '/scenarios/idempotent-writes', label: 'Practice acknowledgement recovery in Lost receipt' };
const settledJobs = goal('Valid jobs committed and acknowledged by 12 s', 6);
const workerOutcomes = ['Distinct valid writes committed', 'Valid jobs acknowledged by workers', 'Valid jobs quarantined'];
const renderOutcomes = ['HD copies ready at 6 s', 'HD copies still due at 6 s', 'Batch finish (s)', 'Worker lease ($/hr)'];
export const recipes: Experiment[] = [
	{...web('redis-hot-key','Cache a popular post with Redis','A featured post goes viral just as an editor needs to publish a correction. Compare direct reads with Redis. Serve 95% within 200 ms, deliver both fresh author rereads, and return at most 200 stale copies.',
		[dial('cache','Read path',['Direct reads','Cache popular posts'],'Redis serves cached public posts. The primary handles cache misses and author rereads.'),
			{ ...dial('ttl','Cache lifetime (seconds)',['8','4','2'],'Shorter lifetimes refresh posts sooner and send more reads to the primary.'), when: { key: 'cache', value: 'Cache popular posts' } }],
		[goal('On-time reads (%)',95),goal('Fresh author rereads',2),goal('Stale public replies',cacheStaleLimit,true)]),
		gradingVersion: 2, observations: publishingOutcomes, resources: [{ href: '/scenarios/cache-eviction', label: 'Practice cache eviction' }, databaseGuide]},
	{...web('primary-capacity','Size a PostgreSQL primary','Orbit Supply is launching its catalog, and shoppers are waiting for product pages. Find the smallest database size that serves 95% within 200 ms and stays within $' + catalogBudget + '/hr.',
		[dial('primary','Primary size',['1','2','3','4'],'A larger primary can drain the queue faster and increases the lease.')],
		[goal('On-time reads (%)',95),goal('Peak lease ($/hr)',catalogBudget,true)],{workload:'catalog',cache:'Direct reads'}),
		stack:['Node.js','PostgreSQL'], gradingVersion: 3,
		observations:['Peak primary queue', 'On-time public reads', 'Public reads offered']},
	{...render('worker-capacity','Run and schedule a render queue','A film festival needs eight previews by its six-second opening, with HD copies to follow. Compare worker count and job order within a $24/hr lease.',
		[workers, dial('order','Scheduling',['Arrival order','Previews first'],'A busy worker finishes its current job before taking another.')],
		[goal('Previews ready at 6 s',8),goal('Worker lease ($/hr)',24,true)]), gradingVersion: 2, observations:renderOutcomes},
	...transferRecipes,
	{...exercise('Junior','queue',['RabbitMQ','Work queue','Background workers'],13)('worker-ack','Worker acknowledgements',
		'Commit and acknowledge all six valid jobs by 12 s after worker failures on either side of commit. Keep duplicate writes at zero.',
		[dial('ack','Acknowledge job',['On handoff','After commit'],'An unacknowledged job can be delivered again after the worker disappears.'),
			dial('dedup','On duplicate receipt',['Repeat write','Reuse receipt'],'A receipt key identifies a write already committed.')],
		[settledJobs,goal('Duplicate writes',0,true)],{stage:'receipt'}),
		observations:[...workerOutcomes,'Valid jobs lost after handoff','Redeliveries','Repeats suppressed by idempotency'],
		resources: [lostReceipt], measurementVersion: 3},
	{...exercise('Junior','queue',['RabbitMQ','Dead-letter queue'],13)('dead-letters','Dead-letter queue',
		'Commit and acknowledge all six valid jobs and quarantine the malformed job by 12 s. Choose how many deliveries the broker allows.',
		[dial('deliveries','Maximum deliveries',['1','3','6'],'A low limit can quarantine recoverable work. A high limit lets malformed jobs occupy workers longer.')],
		[settledJobs,goal('Malformed job quarantined',1),goal('Valid jobs quarantined',0,true)],{stage:'receipt'}),
		observations:[...workerOutcomes,'Malformed job deliveries','Malformed job quarantine (s)','Redeliveries','Peak oldest waiting age'],
		resources: [lostReceipt], measurementVersion: 3},
	ordered('keyed-order','Ship in order','Ship three orders by eight seconds, each after its own reservation.',
		[dial('order','Dispatch',['Parallel','Global FIFO','FIFO per order'],'An ordering key defines which jobs must wait for each other.')],
		[goal('Correct shipments by 8 s',3),goal('Shipments attempted before reservation',0,true)],{stage:'order'}),
	ordered('priority-fairness','Urgent dispatch','Two workers share 10 urgent scans and 8 routine scans. Meet both deadlines.',
		[dial('priority','Scheduling',['Arrival order','Urgent first','Weighted'],'A weighted scheduler gives both classes a share of the workers.')],
		[goal('Urgent scans within 2 s',7),goal('Routine scans within 6 s',5)],{stage:'priority'}),
	{...ordered('idempotent-writes','Idempotent writes','A committed job loses its acknowledgement. Commit and acknowledge all six jobs with zero duplicate effects.',
		[dial('dedup','On duplicate receipt',['Repeat write','Reuse receipt'],'A receipt lets the destination recognize work already committed.')],
		[settledJobs,goal('Duplicate writes',0,true)],{stage:'receipt'}), tier: 'Junior', measurementVersion: 2},
	{...scale('warm-capacity','Warm capacity','The blog expects traffic surges at 12 and 42 seconds. Serve at least 95% of requests within 200 ms and stay within the lease budget.',
		[dial('minimum','Minimum instances',['1','2','3'],'Warm instances can serve immediately. New instances take five seconds to start.'),
		 dial('provision','Provisioning',['React to traffic','Prewarm before each surge'],'Prewarming starts an extra instance five seconds before each expected surge.')],
		[goal('On time (%)',95),goal('Lease credits',contracts.feature.budget,true)],{contract:'feature'},[event(7,'prewarm'),event(37,'prewarm')]), tier: 'Junior'},
	{...scale('replica-routing','Read-after-write routing','Serve the reading crowd and let each editor see their latest change.',
		[dial('route','Replica traffic',['All reads','Public reads','Primary only'],'Replication is asynchronous. An author can read again before a replica receives the edit.')],
		[goal('On time (%)',95),goal('Fresh author rereads',1)],{contract:'readers'}), tier: 'Senior'},
	log('kafka-lag','Kafka consumer lag','History processing pauses for 12 seconds. Catch up by the end of the burst.',[workers],[goal('History lag',0,true)],{},pause),
	log('kafka-retention','Kafka retention','Keep every event available through a 12-second consumer pause.',
		[dial('retention','Retention (seconds)',['4','20'],'Retention determines how long events can be read after publication.')],[goal('Expired offsets',0,true)],{workers:'4'},pause),
	log('kafka-offsets','Independent consumer offsets','Keep analytics current while the history writer is unavailable for the entire run.',
		[dial('path','Write path',['Direct write','Kafka event log'],'Independent groups advance their own offsets in the topic.')],[goal('Analytics events',280)],{},[event(0,'isolate'),event(10,'isolate'),event(20,'isolate'),event(30,'isolate'),event(40,'isolate')]),
	log('kafka-replay','Replay a Kafka topic','Start with an empty history projection at second 12. Rebuild at least 16 retained rows.',
		[dial('replay','Consumer restart',['Committed offset','Earliest retained offset'],'Resetting the history offset lets its consumer revisit retained events.')],[goal('Retained rows rebuilt',16),goal('Expired offsets',0,true)],{workers:'4'},[event(12,'replay')]),
	history('cassandra-quorum','Cassandra read quorum','Pair QUORUM writes with a read policy that sees the newest history on every probe.',
		[read],[goal('Stale reads',0,true)],{write:'QUORUM'}),
	history('cassandra-availability','Cassandra write availability','Two replicas become isolated. Accept all writes directly during the interruption.',
		[dial('write','Write consistency',['QUORUM','ONE'],'Write consistency determines how many online replicas must acknowledge a write.')],[goal('Accepted events',280)],{path:'Direct write'},[event(8,'isolate')]),
	{...log('recent-activity','Recent activity','Keep every event accepted through a storage outage and rebuild all user histories by close.',
		[dial('path','Write path',['Direct write','Kafka event log'],'A retained log allows acceptance and visibility in user history to happen at different times.'),workers],
		[goal('Accepted events',280),goal('History entries',280)],{},[event(8,'isolate')]),stack:['Apache Kafka','Apache Cassandra','Activity feed']},
	kube('kubernetes-capacity','Kubernetes resource requests','Finish all 54 render jobs while serving web traffic.',[lease],[goal('Render jobs finished',54)]),
	kube('kubernetes-labels','Kubernetes node selectors','Place both render Pods on eligible hosts.',
		[dial('pool','Cloud node label',['General','Render'],'The render deployment selects nodes labeled for its pool.')],[goal('Ready render Pods',2)]),
	kube('kubernetes-taints','Kubernetes taints and tolerations','Schedule both render Pods with the second node dedicated to rendering.',
		[dial('tolerate','Pod tolerations',['None','Allow dedicated render pool'],'A NoSchedule taint limits the Pods eligible for the node.')],[goal('Ready render Pods',2)]),
	kube('kubernetes-cloud','Kubernetes node autoscaling','Bring all three web Pods online as the original node fills.',
		[dial('cloud','Node provisioning',['Fixed capacity','Lease on demand'],'The node autoscaler provisions hosts for unscheduled Pods.')],[goal('Ready web Pods',3)],{host:'One node'}),
	kube('kubernetes-recovery','Kubernetes node recovery','Restore all three web Pods after the cloud node fails.',
		[dial('recover','After node failure',['Leave offline','Recover node'],'Recovery makes the node available for placement after boot.')],[goal('Ready web Pods',3),goal('Web requests served',6200)],{},[event(15,'failure'),event(19,'recover')]),
	kube('kubernetes-rollout','Kubernetes rolling update','Bring the new web revision into service without routing to an unready Pod.',
		[dial('revision','Rollout candidate',['Failing revision','Healthy revision'],'The service routes requests to Pods after readiness succeeds.')],[goal('Serving updated Pods',3),goal('Web requests served',6800)],{web:'3',render:'1'},[event(10,'deploy')]),
];
for (const brief of cases) {
	const stack = brief.id === 'objects' ? ['Object storage','Amazon S3','Upload staging'] :
		brief.id === 'shards' ? ['Kinesis','Shard map','Producer log'] : ['DNS','Backbone','Disaster recovery'];
	recipes.push(exercise('Staff',brief,stack,brief.recipe.forecast?.duration ?? 60)(brief.id, brief.name, brief.brief,
		brief.dials.map(d => {
			const choices = [String(d.initial)];
			for (let n = d.min ?? 0; n <= d.max; n += d.step) if (n !== d.initial) choices.push(String(n));
			return dial(d.key,d.label,choices,d.detail);
		}),[...brief.recipe.promises.map(p => goal(p.label + ' (%)',p.goal)),
			...brief.recipe.promises.flatMap(p => p.maxBlackoutSeconds === undefined ? [] :
				[goal(p.label + ' blackout (s)',p.maxBlackoutSeconds,true)]),goal('Hourly cost',brief.budget,true)]));
}
for (const scenario of accessScenarios) {
	const tier = scenario.cached ? 'Senior' : 'New Grad';
	const controls: Dial[] = [];
	for (const key of ['read','write'] as const) {
		const options = scenario[key === 'read' ? 'readOptions' : 'writeOptions'];
		if (options.length) controls.push(dial(key,key === 'read' ? 'Read permission' : 'Write permission',
			[scenario.defaults[key], ...options.filter(rule => rule !== scenario.defaults[key])].map(rule => accessRuleLabels[rule]),scenario.promise));
	}
	if (scenario.cached) controls.push(dial('cacheOrder','Authorize',['On cache miss','Before cache lookup'],'A cache hit can contain a protected response.'));
	const market = scenario.id === 'market-day';
	const title = scenario.cached ? 'Authorization on cache hits' : market ? 'Resource ownership' : 'Least privilege';
	recipes.push({...exercise(tier,'access',['Access control'],20)(scenario.id+'-policy',title,scenario.description,controls,
		[goal('Correct requests',scenario.requests.length)],{scenario:scenario.id}),
		observations: market ? ['Guest reads correct','Owner edits correct','Wrong-listing edits blocked','Unauthorized writes'] : undefined});
}
const fixedRules: Record<string,Settings> = {
	'auction-night':{check:'commit',queue:'perKey',closing:'on'}, 'last-seat':{check:'commit',owner:'holdId',expiry:'on'},
	'checkout-retries':{identity:'purchaseId',match:'amount'}, 'chat-catch-up':{cursor:'2',group:'channel',ordered:'on'},
};
const fieldTopics: Record<string,string> = { check:'Atomic conditional writes', queue:'Per-auction serialization', closing:'Closing-time checks',
	owner:'Reservation identity',expiry:'Hold expiration',identity:'Payment idempotency keys',match:'Conflicting payment retries',
	cursor:'Composite pagination cursors',group:'Channel partition keys',ordered:'Ordered history index' };
for (const definition of databaseScenarios) {
	for (const slot of definition.slots) {
		if (definition.id === 'last-seat' && slot.id === 'check') continue;
		const config: Settings = {...fixedRules[definition.id],scenario:definition.id,wave:String(slot.unlock ?? 0)};
		const tier = definition.id === 'auction-night' || definition.id === 'chat-catch-up' ? 'Junior' : definition.id === 'checkout-retries' ? 'Senior' : 'New Grad';
		for (const later of definition.slots) {
			if ((later.unlock ?? 0) > Number(config.wave)) config[later.id] = later.options[0][0];
		}
		const label = fieldTopics[slot.id];
		const controls = [dial(slot.id,slot.label,slot.options.map(option => option[1]),definition.promise)];
		const auction = definition.id === 'auction-night';
		if (auction && slot.id === 'queue') controls.push(dial('check','Check at',['Server read','Database commit'],
			'A queue gives the service a newer view of one lot. The database can still check the rule atomically when it writes.'));
		if (auction && slot.id === 'closing') controls.push(dial('check','Check the deadline at',['Server read','Database commit'],
			'A bid can pass the read check and reach storage after closing.'));
		recipes.push({...exercise(tier,'field',[definition.storeName, stackNames[definition.engine ?? 'postgresql']],15)(definition.id+'-'+slot.id,label,
			auction && slot.id === 'closing' ? 'This auction uses the time storage makes its decision. Decline the bid that enters before the bell and reaches storage after it.' : definition.waves[slot.unlock ?? 0].objective,
			controls,[goal('Customer promises met',1)],config),
			interval: auction ? 50 : undefined,
			observations: auction ? ['Wrong replies','Late replies','Record errors','Bid checks at storage','Bid reply p95 (ms)'] : undefined});
	}
}
const facility = (tier: Tier, model: Experiment['model'], stack: string[], duration: number, id: string, title: string, objective: string,
	control: Dial, target: Target, events?: ScheduledAction<string>[], configuration?: Settings) =>
	recipes.push(exercise(tier,model,stack,duration)(id,title,objective,[control],[target],configuration,events));
recipes.push({...exercise('New Grad','eviction',['Cache','LRU','FIFO'],5)('cache-eviction','Choose a cache eviction policy',
	'Your publishing site has room for two cached pages. Replay two reading patterns and choose which eviction policy sends fewer requests back to the original source.',
	[dial('eviction','Evict by',['First in, first out','Least recently used'],'Reads refresh the recency of an entry under LRU.')],
	[]), gradingVersion: 2, observations:['Cache hits', 'Cache hits with archive last']});
facility('New Grad','pool',['SQL','Connection pool'],1,'connection-pool','Connection pool exhaustion','Admit 16 simultaneous queries before their 150 ms wait limit.',
	dial('connections','Connections',['2','4','8'],'Each admitted query occupies a connection for 100 ms.'),goal('Queries admitted',16));
facility('Staff','network',['DNS','Public fiber'],7,'resolver-ttl','DNS resolver lifetime','An ingress line fails after one second. Deliver at least 295 replies to the 360 readers.',
	dial('ttl','DNS lifetime (s)',['8','4','2'],'Resolvers retain a previously leased address until expiry.'),goal('Successful connections',295),[event(1,'cut')]);
facility('Staff','network',['DNS','Public fiber'],1,'weighted-dns','Weighted DNS','Assign at least half of the first 60 connections to the second IP.',
	dial('weight','Second IP weight',['0','1','3'],'A new lookup selects an address in proportion to its weight.'),goal('Connections assigned to second IP',30));
facility('Junior','city',['Chat','Durable fan-out'],15,'chat-reconnect','Chat catch-up after reconnection','Deliver at least one message missed during a public link interruption.',
	dial('chat','Client recovery',['Wait for traffic','Resubscribe'],'Subscriptions track the last delivery the client saw.'),goal('Recovered chat messages',1),
	[event(0,'subscribe'),event(8,'cut'),event(9,'reconnect'),event(9,'message'),event(13,'resume-chat')]);
facility('Junior','city',['Geospatial search','Location index'],12,'location-index','Nearby-driver index','Publish new positions after the index link drops. Expose an updated position by close.',
	dial('index','Index feed',['Leave offline','Reconnect index'],'The location index consumes position updates independently of the writer.'),goal('Indexed location version',2),
	[event(0,'lose-index'),event(4,'location'),event(6,'restore-index')]);
facility('Junior','city',['Search','Crawl deduplication'],8,'search-index','Search index ingestion','Two crawl requests arrive for the same URL. Index that URL while the update link recovers.',
	dial('index','Crawl feed',['Leave offline','Reconnect index'],'Crawled URLs reach the index through the event log.'),goal('Distinct URLs indexed',1),
	[event(0,'lose-index'),event(2,'crawl'),event(2,'crawl'),event(4,'restore-index')]);
facility('Staff','city',['Backup vault','Recovery'],6,'restore-backup','Restore a backup','Recover an accidentally deleted headline from a saved snapshot.',
	dial('backup','Recovery action',['Keep current data','Restore snapshot'],'The vault holds a copy from before the deletion.'),goal('Headline restored',1),[event(4,'delete'),event(5,'restore')]);
facility('Staff','city',['Replica promotion','Failover'],8,'writer-failover','Writer failover','Restore write service after losing the primary.',
	dial('writer','Failover action',['Wait for primary','Promote replica'],'Promotion assigns the writer role to a surviving replica and fences the old writer.'),goal('Available promoted writer',1),[event(4,'fail-writer'),event(5,'promote'),event(6,'verify-write')]);
facility('Staff','links',['Key-value store','Secondary index'],18,'secondary-index','Secondary lookup','Serve at least 95% of creator pages within the deadline while short-code redirects continue.',
	dial('lookup','Lookup',['Primary only','Creator index'],'The secondary lookup groups links by creator.'),goal('On-time creator pages (%)',95));
facility('Staff','links',['Indexed SQL','Partitioning'],18,'hot-partition','Hot partition','One creator floods the service. Serve 95% of their page requests within the deadline.',
	dial('buckets','Creator buckets',['1','4'],'Bucketing spreads a single creator’s work across multiple partitions.'),goal('On-time creator pages (%)',95),[],{wave:'2',family:'Indexed SQL'});
const gatewayLesson = exercise('New Grad','edgeRouting',['NGINX','Node.js','API gateway','Microservices'],8);
recipes.push(
	{...exercise('New Grad','guestbook',['SQLite','Embedded database'],60)('embedded-store','Store a guestbook with SQLite',
		'Your guestbook saves signatures on a separate database server. Move storage into the web app and verify that a visitor can still sign and read back the same signature.',
		[{ ...dial('destination','Storage location',['Remote database','Local loopback'],'The remote database needs a second server. SQLite opens a database file inside the web app.'),
			choiceLabels: { 'Local loopback': 'Local SQLite file' } }],
		[goal('Write acknowledgements delivered',1),goal('Matching records read back',1),goal('Separate database servers',0,true)]), gradingVersion: 2},
	gatewayLesson('api-gateway','Route requests by endpoint','Route all eight feed and search requests to the service that owns the endpoint.',
		[dial('route','Gateway policy',['All traffic to blog','Match endpoint'],'A gateway matches the request path before selecting a service.')],[goal('Requests routed to their service',8)]),
	{...exercise('New Grad','httpIngress',['NGINX','HTTP gateway','Ingress'],18)('firewall-rules','Allow public routes at the HTTP gateway',
		'Deliver all four public search and feed replies. Keep both staff-only requests outside the public HTTP gateway.',
		[dial('filter','Inbound policy',['Forward everything','Public routes only'],'The gateway can allow GET on selected HTTP paths. Market Day checks which listing a caller may edit after a request reaches the service.')],
		[goal('Public replies delivered',4),goal('Staff requests crossed boundary',0,true)]),
		observations:['Requests rejected at gateway'], resources: [{ href: '/access/market-day', label: 'Practice listing authorization in Market Day' }], measurementVersion: 3},
	{...scale('reserved-capacity','Reserved capacity','Serve the traffic within the lease contract by choosing how many instances to reserve.',
		[dial('reserved','Reserved instances',['0','1','2','3'],'A reservation charges for the full term and reduces the price of occupied slots.')],
		[goal('On time (%)',95),goal('Lease credits',contracts.lease.budget,true)],{contract:'lease'}), tier: 'Junior'},
	exercise('Staff','cluster',['Kubernetes','Horizontal Pod autoscaler'],31)('pod-autoscaling','Horizontal Pod autoscaling','Increase the number of ready web Pods to four during the peak.',
		[dial('auto','Pod replicas',['Fixed','Autoscale'],'The horizontal autoscaler changes the desired replica count as load changes.')],
		[goal('Ready web Pods',4)],{web:'1',render:'1'}),
	exercise('Staff','reporting',['ClickHouse','Reporting store','Mirrored writes'],60)('reporting-mirror','Mirrored reporting store',
		'Keep at least 99% of clicks counted by close through a primary reporting outage.',
		[dial('store','Reporting destination',['Primary only','Mirrored store'],'A connected mirror can accept counts while the primary is unavailable.')],[goal('Clicks counted by close (%)',99)]),
	exercise('Staff','reporting',['Clickstream','Write buffering'],60)('click-buffer','Buffer click receipts',
		'Redirect 99% of link visitors within 200 ms during a reporting outage.',
		[dial('mode','Settlement',['Inline','Buffered'],'Buffering separates the visitor’s redirect from the reporting write.')],[goal('Timely redirects (%)',99)]),
);

const focusedIncidents: Record<string, { promise: number; threshold: number; configuration?: Settings }> = {
	sites:{promise:1,threshold:95,configuration:{authority:'1'}}, authority:{promise:0,threshold:99},
	crew:{promise:1,threshold:90}, cache:{promise:0,threshold:95}, spool:{promise:1,threshold:99},
	replica:{promise:0,threshold:99}, uploadsFirst:{promise:1,threshold:99,configuration:{replica:'8'}},
	cells:{promise:1,threshold:99}, threads:{promise:0,threshold:99}, log:{promise:0,threshold:99},
};
for (const brief of cases.filter(c => c.id !== 'photo-wire')) {
	const combined = recipes.find(m => m.id === brief.id)!;
	for (const control of combined.dials) {
		const focus = focusedIncidents[control.key];
		if (!focus) continue;
		const metric = brief.recipe.promises[focus.promise].label;
		const target = goal(metric + ' (%)',focus.threshold);
		recipes.push(exercise('Staff',brief, [...combined.stack,control.label],combined.duration)(
			brief.id + '-' + control.key, control.label, brief.workload + ' Reach ' + focus.threshold + '% for ' + metric.toLowerCase() + '.',
			[control],[target],focus.configuration));
	}
}
const sharedComputeGoals = ['shared-workers-opening', 'shared-workers'].map(id => {
	const opening = id === 'shared-workers-opening';
	const premise = opening
		? 'The cinema publishes four previews before ticket sales open. At 2 s its 75 ticket buyers join ten advance readers. Get all previews ready, serve at least 95% of readers within 300 ms on both days, and spend at most three worker credits.'
		: 'A partner starts ticket sales 400 ms early. The same 75 buyers arrive while previews are still rendering. Keep the opening and reader promises on both days with up to four worker credits.';
	return {...exercise('Junior','sharedCompute',['Node.js','FFmpeg','Resource allocation'],5)(id, opening ? 'Schedule work before opening' : 'Move the ticket rush earlier', premise,
		[dial('slots','Slots reserved for rendering',['0','1','2','3'],'Each preview occupies one worker for a second.'),
			dial('allocation','Idle render slots',['Fixed reservation','Lend idle slots'],'Lent slots can serve web requests once the render backlog clears.'),
			dial('pool','Total workers',['3','4'],'The fourth worker costs one more lease credit and is available to web traffic.')],
		[goal('Regular previews by 2 s',2),goal('Premiere previews by 2 s',4),
			goal('Regular timely web replies (%)',95),goal('Premiere timely web replies (%)',95),goal('Worker lease (credits)',opening ? 3 : 4,true)], { rush: opening ? 'At opening' : 'Overlaps rendering' }), interval:100,
		observations:['Premiere late or unfinished web requests','Premiere web requests offered','Premiere web rush starts (s)','Regular web requests offered','Regular web replies delivered','Regular late or unfinished web requests',
			'Premiere web replies delivered'], measurementVersion: 5};
});
recipes.push(
	exercise('Senior','loadBalancer',['NGINX','Load balancer','Health checks','Redundancy'],36)('load-balancer-health','Load balancer health checks',
		'An application server loses power during the surge. Meet the public read deadline in all thirty demand seconds.',
		[dial('checks','Backend selection',['Route to both servers','Probe each server'],'The balancer probes backends to remove a failed server from rotation.')],[goal('Seconds meeting the deadline',30)]),
	...sharedComputeGoals,
	{...exercise('Senior','replication',['Synchronous replication','Asynchronous replication'],7)('remote-commit','Remote commit acknowledgement',
		'An editor publishes before and during a replica link cut. Then the writer fails. Recover the healthy edit and preserve every edit you acknowledged.',
		[dial('commit','Commit acknowledgement',['Acknowledge locally','Wait for replica'],'Local acknowledgements can continue during the cut. Remote acknowledgements require a working replica path.')],
		[goal('Healthy edit recovered',1),goal('Acknowledged edits lost',0,true)],{},
		[event(1,'publish-healthy'),event(4,'cut-replica'),event(5,'publish-isolated'),event(6,'recover-publication')]),
		observations:['Edits acknowledged during the cut'], gradingVersion:2},
	exercise('Staff','replication',['Hash sharding','URL shortener'],2)('sharded-redirect','Shard a short-link service',
		'Create a short link and resolve it after the original writer goes offline.',
		[dial('shards','Writer partitions',['1','2'],'A link is stored on the writer selected by its key.')],[goal('Stored short links',1),goal('Successful probe',1)],{},[event(0,'shorten'),event(1,'fail-writer'),event(1,'redirect')]),
	exercise('New Grad','privateRender',['Private network','Amazon S3','FFmpeg'],14)('private-render','Private render pipeline',
		'Public ingress is down. Finish an accepted video and publish its full rendition.',
		[dial('output','Worker output path',['Leave offline','Reconnect storage'],'Private work can finish only if the worker can place its output in storage.')],[goal('Published full renditions',1)],{},
		[event(1,'cut-public'),event(3,'lose-output'),event(9,'restore-output')]),
	exercise('Staff','links',['DynamoDB','Key-value store','Primary key'],18)('direct-key-lookup','Key-value short-code lookup',
		'Resolve a short link by consulting only one partition.',[dial('group','Primary key',['Creator','Short code'],'Grouping by the supplied key directs a redirect to one partition.')],
		[goal('Partitions read per redirect',1,true),goal('On-time redirects (%)',95)],{lookup:'Primary only'}),
	{...exercise('Staff','links',['Key-value store','PostgreSQL','Secondary index consistency'],18)('index-consistency','Transactional secondary index',
		'Keep creator pages current and resolve a new short code immediately after its publish is acknowledged.',
		[{ ...dial('family','Index maintenance',['Key-value','Indexed SQL'],'Choose whether the app updates the lookup after acknowledging the publish, or acknowledges once both indexes are current.'),
			choiceLabels: { 'Key-value': 'App-maintained asynchronous lookup', 'Indexed SQL': 'Transactional index · PostgreSQL example' } }],
		[goal('On-time creator pages (%)',95),goal('On-time redirects (%)',95),goal('Immediate redirects correct',1)],{wave:'2',group:'Creator',buckets:'4',probe:'index-gap'}),
		resources: [{ href: '/link-exchange', label: 'Try other layouts in The Link Exchange' }, databaseGuide]},
);
const packetBurst = exercise('Junior','burst',['Network adapter','Packet queue'],10);
const bandwidth = dial('bandwidth','Uplink speed (MB/s)',['32','64','128'],'How many megabytes per second leave the send buffer. One 8 MB exposure takes 8 ÷ speed seconds to send.');
const buffer = dial('buffer','Send buffer (slots)',['4','8','16'],'Exposures wait here for the link, one per slot, including the one being sent. A new arrival is dropped when every slot is full.');
const depth = dial('depth','Queue slots',['4','8','16'],'The most exposures Node.js holds at once, waiting or running. Past that it refuses new ones.');
const threads = dial('threads','Worker threads',['2','8','16'],'Each thread calibrates one exposure at a time, for one second. The rest wait their turn in the queue slots.');
const packetOutcomes = ['Packets transmitted','Rejected at adapter','Rejected at server','Finished after deadline',
	'Peak adapter backlog','Peak server backlog','Last completion (s)','Deadline headroom (ms)'];
function packetLesson(recipe: Experiment): Experiment {
	return { ...recipe, interval:50, observations: recipe.id === 'packet-budget'
		? ['Last completion (s)', 'Deadline headroom (ms)', ...packetOutcomes.filter(key => key !== 'Last completion (s)' && key !== 'Deadline headroom (ms)')] : packetOutcomes };
}
recipes.push(
	packetLesson(packetBurst('network-bandwidth','Clear night','Kestrel Peak’s cameras send four 8 MB exposures every 250 ms. Calibrate all sixteen within 2 s. Sending each one and one CPU-second of calibration both count against the deadline.',
		[bandwidth,threads],[goal('Requests completed',16)], {arrivals:'Paced', buffer:'4', depth:'16'})),
	packetLesson(packetBurst('send-buffer','Network send buffer','Admit all sixteen arrivals. Measure a sharp burst, then replay the same volume paced in four groups.',
		[buffer,dial('arrivals','Arrival pattern',['Sharp burst','Paced'],'Paced clients send four packets every 250 ms.')],[goal('Packets admitted',16)])),
	packetLesson(packetBurst('server-queue','Firmware update','New camera firmware sends all sixteen exposures at once. Calibrate every one within the same 2 s.',
		[bandwidth,buffer,depth,threads],[goal('Requests completed',16)], {arrivals:'Sharp burst'})),
	packetLesson(packetBurst('cpu-contention','CPU contention','Finish sixteen one-second requests by the two-second deadline.',
		[threads],[goal('Requests completed',16)])),
	packetLesson(packetBurst('packet-budget','Budget cut',
		'The operator can wait 3 s for the burst, but the lease drops to 17 credits. Calibrate all sixteen exposures. Each 32 MB/s of uplink speed, four send buffer slots, four queue slots or two worker threads costs one credit.',
		[bandwidth,buffer,depth,threads,dial('arrivals','Arrival pattern',['Paced','Sharp burst'],'Paced cameras send four exposures every 250 ms. A sharp burst sends all sixteen together.')],
		[goal('Requests completed',16),goal('Lease credits',17,true)],{deadline:'3000',creditLimit:'17'})),
	{...exercise('New Grad','gateway',['API gateway','Load shedding'],10)('ingress-rate-limit','Gateway rate limiting',
		'During a 10-second surge, 410 redirects compete with 20 article reads for capacity. Protect the readers while keeping at least 30 redirects within 200 ms.',
		[dial('limit','Redirects admitted per second',['Unlimited','2','4','6'],'The gateway refuses redirects above the limit. Other endpoints can still reach the app.')],
		[goal('Redirects within 200 ms',30),goal('Article reads within 200 ms',18)],{},[event(0,'surge')]),
		observations:['Redirects delivered','Refusals at ingress','Other request failures'], gradingVersion:2},
	exercise('Senior','gateway',['Social feed','Fan-out on write'],8)('feed-fanout','Feed fan-out',
		'Deliver a post to at least twelve followers through the chat consumer.',
		[dial('feed','Feed preparation',['Assemble on read','Fan out on write'],'Write-time fan-out queues a delivery for each follower.')],
		[goal('Follower deliveries',12)],{},[event(1,'publish-message')]),
	exercise('Staff','telemetry',['OpenTelemetry','Collector','Apache Kafka'],8)('health-telemetry','Restore telemetry',
		'Recover the path to the health log. Deliver four reports in the eight-second observation window.',
		[dial('path','Health report path',['Leave offline','Reconnect collector path'],'A report must reach the event log over a working path.')],
		[goal('Health reports received',4)],{},[event(0,'cut'),event(4,'repair')]),
	{...ordered('late-audit','Late-joining audit reader','An audit reader joins at second twelve. Give both the reporting reader and auditor the complete 32-event history.',
		[dial('storage','Broker storage',['Shared queue','8 seconds','20 seconds'],'A queue distributes work, while a retained log lets a new reader start from an earlier offset.')],
		[goal('Customer promises met',1)],{stage:'audit'}), tier: 'Junior'},
);
const partitions = exercise('Senior','partitioning',['Apache Kafka','Partition keys'],16);
recipes.push(
	partitions('kafka-partition-key','Kafka partition keys','Distribute sixteen events across two partitions. Each must hold at least eight events.',
		[dial('partition','Producer key',['Constant','By user'],'Events with the same key append to the same Kafka partition.')],[goal('Smallest partition (events)',8)]),
	{...partitions('cassandra-partition-key','Cassandra partition keys','Read each user’s newest activity after all sixteen writes using the user ID.',
		[dial('row','History partition key',['Event ID','User ID'],'A history query reads the partition identified by its user ID.')],[goal('Latest entries found by user',16)]),stack:['Apache Cassandra','Wide-column storage']},
);
const schemaLayout = dial('layout', 'Schema layout', [...blogLayouts],
	'Choose how Publishing finds the author name that Profiles owns. Compare layouts with the same traffic.');
const schemaIndex = dial('index', 'Author’s newest posts', [...blogIndexOptions],
	'An index on author and publication order limits the rows examined. A publish also has to update that index.');
const schemaObservations = ['Post pages offered', 'Post pages records examined per reply', 'Post pages late', 'Post pages missing',
	'Author pages offered', 'Author pages records examined per reply', 'Author pages late', 'Author pages missing', 'Index writes on publish'];
const schemaGoals = [goal('Post pages correct and on time (%)',95),goal('Author pages correct and on time (%)',95),
	goal('Published posts verified',1)];
const schemaLesson = exercise('Senior','blogSchema',['PostgreSQL','MongoDB','Schema design'],blogDuration);
recipes.push(
	{...schemaLesson('three-tier-blog','Import the editorial archive',
		'An editor is importing 34 posts into a small publication while readers browse. The editor checks one published post and expects at least 95% of publish acknowledgements and each group’s reads within 200 ms. Decide whether maintaining the author feed index during the import is worth its write cost.',
		[{...schemaIndex, choices: [...schemaIndex.choices].reverse()}], [...schemaGoals, goal('Publishes within 200 ms (%)',95)], {profile:'Small blog import'}),
		interval:blogInterval, observations:['Slowest completed publish (ms)','Index writes on publish','Author pages records examined per reply',...schemaObservations.filter(key => key !== 'Index writes on publish' && key !== 'Author pages records examined per reply')], resources:[databaseGuide]},
	{...schemaLesson('blog-schema-design','Publish the featured author',
		'The archive has grown to 120 posts. A newsletter sends 180 readers to post pages and author feeds in less than a second. Choose where the app reads the author name and how it finds the five newest posts. Verify the new post and finish 95% of each group’s reads and publishes within 200 ms.',
		[schemaLayout, schemaIndex, dial('profile','Workload',[...blogProfiles],
			'Browse an established blog, stress it with a read surge, or import 34 posts into a small blog.')],
		[...schemaGoals, goal('Publishes within 200 ms (%)',95)], { profile: 'Read surge' }),
		interval: blogInterval, observations: ['Post pages records examined per reply','Author pages records examined per reply','Slowest completed publish (ms)',...schemaObservations.filter(key => !key.includes('records examined'))],
		resources: [blogRenameChapter, databaseGuide], measurementVersion: 2},
	{...schemaLesson('blog-author-rename',blogRenameChapter.label,
		'With the newsletter rush over, Ada asks the editor to correct the byline on every post. Confirm the rename within 200 ms. Readers arriving after confirmation must see the new name, including on Ada’s older posts. Keep at least 95% of both post and author pages correct and on time.',
		[schemaLayout, schemaIndex, { ...dial('copies','When to acknowledge the rename',[...blogCopyOptions],
			'Profiles can acknowledge after writing the name, or wait until Publishing updates every post that copies it.'),
			when: { key: 'layout', value: blogLayouts[2] } }],
		[...schemaGoals, goal('Renames acknowledged within 200 ms',1),goal('Stale post pages',0,true)],{stage:'rename'}),
		interval: blogInterval, observations: ['Rename acknowledgement (ms)', 'Writes per rename', ...schemaObservations],
		resources: [blogSchemaChapter, redisHotKey, databaseGuide]},

	{...exercise('Junior','growth',['Product launch','Audience growth','Customer satisfaction'],180)('service-growth','Grow a live service',
		'Connect the public fiber and grow the audience beyond 250 users by the third wave. Compare a simultaneous launch with a wave of feed traffic first.',
		[dial('ingress','Public access',['Private installation','Connect public fiber'],'Readers need a complete round trip.'),
			dial('launch','Launch timing',['Launch together','Feed first'],'Staging the release changes when creators, shoppers, and advertisers begin using the service.')],
		[goal('Active users',251)],{},[event(60,'staged-launch')]),
		observations: cohortKeys.map(key => cohortNames[key] + ' satisfaction (%)'), gradingVersion: 2},
	{...exercise('Junior','drain',['Graceful shutdown','Scale-in'],31)('graceful-drain','Drain a serving instance',
		'Retire one of three instances during traffic. Keep two instances ready and deliver every reply already in flight.',
		[dial('remove','Scale-in action',['Terminate immediately','Drain outstanding work'],'Draining lets accepted requests finish before an instance is removed.')],
		[goal('In-flight replies lost',0,true),goal('Ready instances',2),goal('Instances remaining',2,true)],{},
		[event(7,'add'),event(7,'add'),event(30,'remove')]), observations:['Lease credits']},
);
const regraded = new Set([
	'the-night-shift-policy', 'checkout-retries-identity', 'checkout-retries-match', 'last-seat-owner',
	'last-seat-expiry', 'chat-catch-up-cursor', 'chat-catch-up-group', 'chat-catch-up-ordered',
	'network-bandwidth', 'server-queue', 'cpu-contention', 'resolver-ttl', 'writer-failover',
	'kafka-replay', 'cassandra-quorum', 'index-consistency', 'kubernetes-recovery', 'kubernetes-rollout',
	'load-balancer-health', 'shared-workers', 'buffer-admission', 'async-receipt', 'worker-ack', 'dead-letters',
	'edge-cdn', 'firewall-rules', 'send-buffer', 'three-tier-blog', 'auction-night-check', 'auction-night-queue', 'auction-night-closing',
	'redis-hot-key', 'primary-capacity', 'embedded-store',
]);
const regradedAgain = new Set(['network-bandwidth','server-queue','cpu-contention','shared-workers']);
// The packet, serving-path and remote-commit lessons now measure delivery on installed links.
const changedDelivery = new Set(['api-gateway', 'backbone', 'photo-wire', 'remote-commit']);
// The request path now runs each exposure on one worker thread in arrival order instead of sharing threads.
const fifoThreads = new Set(['network-bandwidth', 'send-buffer', 'server-queue', 'cpu-contention', 'packet-budget']);
const nativeServiceModels = new Set(['guestbook','databaseStack','edgeRouting','httpIngress','burst']);
export const missions = recipes.map(recipe => {
	const previous = (recipe.gradingVersion ?? 1) + (regradedAgain.has(recipe.id) ? 2 : Number(regraded.has(recipe.id)));
	const current = previous + Number(changedDelivery.has(recipe.id)) + Number(fifoThreads.has(recipe.id));
	if (typeof recipe.model === 'string' && nativeServiceModels.has(recipe.model))
		return compile({ ...recipe, gradingVersion: current + 1,
			measurementVersion: (recipe.measurementVersion ?? previous) + Number(changedDelivery.has(recipe.id)) + 1 }, models);
	if (changedDelivery.has(recipe.id))
		return compile({ ...recipe, gradingVersion: current, measurementVersion: (recipe.measurementVersion ?? previous) + 1 }, models);
	return compile(regraded.has(recipe.id) ? { ...recipe, gradingVersion: previous } : recipe, models);
});
export const missionById = new Map(missions.map(m => [m.id,m]));
export const newGradWorkshops = ['primary-capacity', 'redis-hot-key', 'cache-eviction', 'worker-capacity', 'embedded-store'].map(id => missionById.get(id)!);
