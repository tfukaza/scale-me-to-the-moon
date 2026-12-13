export interface LessonPath {
	label: string;
	steps: readonly string[];
}

export interface WorkshopLesson {
	title: string;
	paragraphs: readonly string[];
	next: string;
	details?: readonly string[];
	points?: readonly string[];
	paths?: readonly LessonPath[];
	image?: { src: string; alt: string; caption: string };
}

function lesson(title: string, first: string, second: string, next: string, paths?: readonly LessonPath[]): WorkshopLesson {
	return { title, paragraphs: [first, second], next, paths };
}

const path = (label: string, ...steps: string[]): LessonPath => ({ label, steps });

export const workshopLessons: Readonly<Partial<Record<string, readonly WorkshopLesson[]>>> = {
	'primary-capacity': [
		lesson('Get Orbit Supply ready for launch',
			'You’re getting Orbit Supply’s online shop ready for a storewide launch. As shoppers browse, each product page asks the web app for product details. The app looks them up in PostgreSQL, the shop’s main database, also called the primary.',
			'During the launch, requests for many different products arrive faster than the smallest database can answer. The extra lookups wait in a queue. A shopper can miss the 200 ms deadline even if their page eventually loads.',
			'Select Measure to test size 1. In Result, compare Peak primary queue with the share of shoppers who got a reply on time.',
			[path('Product lookup', 'Shopper', 'Web app', 'PostgreSQL primary')]),
		{
			...lesson('What the larger lease buys',
				'Size 1 left shoppers waiting. Try scaling up the primary by giving the same PostgreSQL database a bigger machine. It can finish more lookups in the same time, which helps when the database is where requests are backing up.',
				'Replaying the same traffic isolates the effect of machine size. Once a size meets the shopper deadline, a more expensive machine may leave extra room for a future surge. Check what it earns you on this launch before paying for it.',
				'Inspect PostgreSQL. Measure size 2 and either size 3 or size 4. Compare the deadline and lease in Run history, then measure with the cheapest qualifying size selected.'),
			details: ['A queue can also form at the network adapter if replies are produced faster than the link can send them. Use the point where work waits to decide which capacity to increase.'],
		},
	],
	'redis-hot-key': [
		lesson('Your featured post goes viral',
			'You run a publishing site, and its featured post is suddenly drawing a crowd. An editor is about to publish a correction. Visitors need the page quickly, and the editor needs to see the correction after saving.',
			'In the starting setup, the web app reads the post directly from PostgreSQL on every request. That keeps it reading the stored edition. During the surge, repeated lookups compete for the same database capacity, and readers can miss the 200 ms deadline.',
			'Select Measure to replay the surge with direct reads. In Result, look for requests waiting at the primary.',
			[path('Direct read', 'Visitor', 'Web app', 'PostgreSQL')]),
		lesson('When Redis can take work off the primary',
			'Many readers are asking for the same post. Redis can keep a temporary copy in memory. When the copy is present, the app serves it without querying PostgreSQL. That’s a cache hit. A cache miss still reads PostgreSQL and can save a copy for the next reader.',
			'A shared cache helps when visitors repeatedly ask for the same content. When they ask for many different pages, there are fewer chances to reuse a copy. Here the editor still saves to PostgreSQL and rereads directly from it to see the confirmed correction.',
			'Install and connect Redis at the default 8 seconds. Replay the surge and compare the app queue with the database queue.',
			[path('Cache hit', 'App', 'Redis copy', 'Reply'), path('Cache miss', 'App', 'Redis lookup', 'PostgreSQL', 'Store a copy'), path('Editor save and reread', 'App', 'PostgreSQL')]),
		{
			...lesson('A fast reply can be out of date',
				'The cached post let visitors skip the database, but some saw the old edition after the correction. Time to live (TTL) sets how long Redis can reuse a copy. When it expires, the next request fetches from PostgreSQL.',
				'A shorter TTL helps readers see changes sooner and sends more lookups back to the database. A longer TTL fits popular content that changes rarely or can tolerate a delay. Compare both speed and freshness when choosing one.',
				'Measure two neighboring lifetimes and pick the longest one that meets the three workshop goals.',
				[path('An edit during the TTL', 'Old edition cached', 'Editor publishes', 'Public readers can see old copy', 'Copy expires', 'Next miss fetches current edition')]),
			details: ['Warming puts a popular post in the cache before the crowd arrives. If many requests miss at once, request coalescing lets one database fetch serve several waiting requests.',
				'Redis’s On edit setting picks what an edit does to the cached copy. Leave copy (write-around) waits for expiry. Delete copy (invalidate) removes it after the commit, so the next read fetches the correction. Update copy (write-through) replaces it before the editor gets a reply. Redis first (write-behind) acknowledges from Redis and writes PostgreSQL later, so a reread from PostgreSQL can miss the edit, and Redis going down loses it.'],
		},
	],
	'cache-eviction': [
		lesson('Your page cache has two slots',
			'Your publishing site keeps two pages in a small cache. When a reader asks for a third page, the cache has to fetch it from the original source, called the origin, and make room for it. If the next reader wants the page you removed, that’s another origin fetch.',
			'Removing a saved page to make room is called eviction. First in, first out (FIFO) removes the page that entered the cache earliest. Least recently used (LRU) removes the page that went longest without being read. LRU helps when recently read pages tend to be requested again soon.',
			'Select Measure with First in, first out. Both request sequences run together. In Result, check which page was evicted when New arrived.'),
		lesson('Follow the reads in order',
			'In the FIFO replay, reading Featured again left it first in line for eviction. With LRU, that read makes Featured recent, so Archive is removed when New arrives.',
			'If the next reader asks for Featured, keeping Featured saves a fetch. If that reader asks for Archive, keeping Archive saves it instead. Choose an eviction policy by replaying the reading patterns your site actually sees.',
			'Inspect the cache and choose Least recently used. Select Measure, then compare origin fetches for both request sequences in Result.'),
	],
	'worker-capacity': [
		{
			...lesson('Get eight films ready for opening',
				'You’re preparing eight films for a festival. Each needs a short preview ready at the six-second opening and a full HD copy to follow. The starting system gives every job to one worker in arrival order. While it renders a long HD copy, previews can wait past the opening.',
				'A background queue is a waiting list for jobs that can finish after the app accepts an upload. Workers use FFmpeg to turn each video into a preview or an HD copy. This works when users can submit a slow job now and collect it later.',
				'Select Measure with one worker. In Result, check how many previews and HD copies were ready at opening.',
				[path('Render path', 'Upload intake', 'Job queue', 'FFmpeg worker', 'Preview or HD copy')]),
			details: ['An upload receipt confirms acceptance. Production queues can retry jobs after a worker failure, use job IDs to avoid duplicate output, and quarantine jobs that repeatedly fail. The festival replay focuses on capacity and scheduling.'],
			image: { src: '/machines/stack/ffmpeg.png', alt: 'Pixel-art FFmpeg worker on a factory tile', caption: 'Look for this worker on the render floor.' },
		},
		lesson('When to add a worker',
			'You’ve seen what one worker can finish by opening. A second connected worker can start a waiting job while the first is busy. More jobs can finish in the same time, though each video still takes the same time to encode.',
			'Add workers when independent jobs are waiting and the improvement is worth the extra lease. Both workers still take the oldest waiting job, so an HD copy can still get a slot ahead of a preview.',
			'Build a second FFmpeg worker and connect it to the upload intake. Keep Arrival order and select Measure again.',
			[path('One worker', 'Queue', 'One job runs'), path('Two workers', 'Same queue', 'Two jobs can run together')]),
		lesson('When a deadline changes job order',
			'The two workers can handle more jobs. The festival still has a reason to prefer previews at opening, because a preview that finishes afterward missed its moment.',
			'Previews first gives a free worker a waiting preview ahead of a waiting HD job. Work already in progress keeps running. Use priority when one kind of work has a tighter deadline and the other can wait. Check both opening counts and batch finish to see the trade-off.',
			'Choose a scheduling policy in the intake inspector and choose how many workers to lease. Measure against the preview deadline and lease limit.',
			[path('Arrival order', 'Worker becomes free', 'Oldest waiting job'), path('Previews first', 'Worker becomes free', 'Waiting preview if available', 'Otherwise take an HD job')]),
	],
	'embedded-store': [
		lesson('Build a guestbook for one server',
			'You’re putting a small guestbook on one server. A visitor should be able to sign it, see a confirmation, and come back to read the same signature.',
			'The starting setup can do that, but the web app sends each write and read over the network to a separate database server. That design gives several app servers one place to share data. For this single-server guestbook, it means running an extra service.',
			'Inspect the visitor and choose Sign guestbook. After the confirmation, choose Read back signature in the same inspector.',
			[path('Write and confirmation', 'Visitor signs', 'Web app', 'Separate database saves', 'Web app confirms to visitor')]),
		lesson('What a readback proves',
			'The visitor got a confirmation. Now check what a later visitor would actually see. A readback asks the app for the stored signature so you can compare it with the one you sent.',
			'Use the two replies together when the result matters. The confirmation reports that the write succeeded, and the matching readback checks that the saved value is available. Both requests still go through the separate database.',
			'Open the visitor inspector and choose Read back signature. Close the inspector and select Measure. Check the delivered replies and the number of separate database servers in Result.'),
		{
			...lesson('When to use an embedded database',
				'The separate database saved and returned the right signature. To run the guestbook on one server, try SQLite. It’s a SQL database library the app loads to read and write a local file.',
				'SQLite fits a single-host app with modest write concurrency. Only one writer at a time can write to the file. Several app servers that need to share data or handle many simultaneous writes may be better served by a database server.',
				'Inspect the web app and choose Switch to SQLite. Try signing with the file closed. After seeing the failure, choose Open SQLite file, then sign, read back, and measure.',
				[path('Separate server', 'Visitor', 'Web app', 'Database over network'), path('Embedded database', 'Visitor', 'Web app with SQLite', 'Local database file')]),
			details: ['If the app cannot open the file, it must report the failed request. A database with asynchronous replicas has a different failure mode. A replica can briefly return an older record even after the primary confirms a write. This workshop uses one authoritative store at a time.'],
			image: { src: '/machines/stack/sqlite.png', alt: 'Pixel-art SQLite tile', caption: 'The small SQLite tile mounts on the web app and uses its local database file.' },
		},
	],
};
