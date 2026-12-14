import type { CampaignScript } from './campaign-scripts';
import { campaign } from './campaign-brief';
import { capacityField, recipeControl } from './workshop-design';

export const gradCampaigns: Record<string, CampaignScript> = {
	'blog-author-rename': campaign({
		title: 'Ada checks her old stories',
		scene: 'You run the website for Moonrise News. Ada is sending her portfolio to a journalism award committee. Her byline reads “Ada” on every story. She wants every article to show “Ada Moon” before she sends the links.',
		path: 'Rae, the editor, publishes one last story for Ada and opens it to check. That makes 73 articles. The archive import left the author index off. The newsletter rush is over, so just 64 readers are browsing when Rae corrects Ada’s profile.',
		dataExample: {
			title: 'What does “Saved” mean?',
			paragraphs: ['During the rush, Node.js saved a lookup by reading a copy of Ada’s name inside each PostgreSQL row. What happens if Rae opens an old article while those copies are still changing?'],
			code: { caption: 'While the update is in progress', text: 'authors[1].name = "Ada Moon"\nposts[72].author_name = "Ada"',
				takeaway: 'A reader who sees the old name after confirmation gets a [[stale read]].' },
			action: 'Next',
		},
		promise: 'Confirm within [[200 ms]]. Every article opened after confirmation must show the new name. Keep at least 95% of each page type correct within 200 ms and verify the new article.',
		compare: ['Background updates let Rae keep working right away. Waiting for all 73 copies protects readers, but can the last update finish in 200 ms?'],
		trial: { tool: 'db', field: recipeControl('blog-schema-design', 'index'), value: 'Index newest posts by author',
			available: board => board.nodes.some(n => n.tool === 'db' && n.settings[recipeControl('blog-schema-design', 'layout')] === 'Copy author name'),
                instruction: 'Try [[Index newest posts by author]] on PostgreSQL. Compare records examined with the number of stale pages. Which problem remains?' },
		question: 'How many records should one correction change? Reconsider how PostgreSQL stores the author. Check the cost to readers too.',
		success: 'Rae changed one profile. Every story now looks up the current name. The quieter traffic leaves enough time for that extra read.',
		finding: c => c.metrics['Author pages records examined per reply'] > 10 ? 'Author pages are scanning the archive. Those reads share a queue with Rae’s edit.' : c.metrics['Stale post pages'] > 0 ? 'The site confirmed the edit while articles still carried the old name.'
			: c.metrics['Rename acknowledgement (ms)'] > 200 ? 'Rae waited for the copies. Compare the number of writes with the number of edits she made.'
			: 'Check how many stories the active store examines for each author page.',
	}),
	'redis-hot-key': campaign({
		title: 'The wrong platform',
		scene:
			'You run the website for Moonrise News, a local paper. Its editor, Rae, posted directions to tonight’s eclipse viewing party. Thousands of readers are opening the same article just as Rae learns the train will leave from a different platform.',
		path: 'Rae’s correction is waiting in PostgreSQL behind thousands of identical lookups. Could Node.js reuse one answer for several readers?',
		context: { title: 'A copy beside the app', paragraphs: [
			'Even with an index, ten thousand readers can send ten thousand requests to PostgreSQL. Rae edits the original there. [[Redis]] lets Node.js keep a copy in memory so most readers can skip that queue.',
			'If the copy is missing, Node.js reads PostgreSQL and fills Redis. That’s [[cache-aside]]. If every reader asked for a different story, the app would often pay for both lookups. Here thousands want the same one.',
		] },
		dataExample: {
			title: 'What would Redis remember?',
			paragraphs: [
				'Suppose Rae’s guide is article 42. Node.js can use its article number to build a [[key]], the name it looks up in Redis. The [[value]] is a copy of the article.',
			],
			code: {
				caption: 'Example cache entry · shortened',
				text: 'key   = "article:42"\nvalue = "Meet at platform 3"',
				takeaway: 'Rae corrects the platform to 5 in PostgreSQL. Readers still ask for [[article:42]]. What will they see if the old copy is still there?',
			},
			action: 'Next',
		},
		promise:
			'Serve 95% of reads within 200 ms for $36/hr or less. Rae must see both edits as soon as she saves them. At most 200 public replies may show old information.',
		compare: [
			'A larger database speeds every lookup but adds $12/hr. Redis costs $5/hr and saves work only when readers ask for the same page.',
			'A short [[time to live]] (TTL) limits how long a copy lasts but sends readers back to the database more often. Under [[On edit]], the app can leave the copy until it expires, delete it so the next reader fetches a fresh one, or update it as part of the edit.',
		],
		question:
			'How will you take repeat reads off the database while keeping the correction visible? Check both the public and editor results.',
		trial: {
			tool: 'db',
			field: capacityField,
			value: '2',
			instruction: 'Try PostgreSQL [[Capacity]] at [[2×]]. Can the newsroom afford the faster server?',
		},
		finding: (c) =>
			c.metrics['Installed lease ($/hr)'] > 36
				? 'The lease exceeds $36/hr. Which requests could share work instead?'
				: c.metrics['Stale public replies'] > 200
					? 'Too many readers saw the old platform. How long can a copy survive an edit?'
					: 'Trace the app’s paths for a repeat read and an editor’s reread.',
		success:
			'Readers can open the guide on time. Rae sees both corrections and the public audience stays within the agreed stale reply limit.',
	}),
	'cache-eviction': campaign({
		title: 'Two spaces on the shelf',
		scene: 'Rae has corrected the directions. Readers at Moonrise News are switching between her featured guide and an older story about the last eclipse. Now a photographer posts a new photo album. Can the small cache keep up with all three pages?',
		path: 'Redis is connected and holds two pages. All copies stay fresh in this test. Removing a copy to make room for another is called [[eviction]].',
		dataExample: {
			title: 'Who comes back?',
			paragraphs: ['Both replays start empty and ask for one page per second. Look at what happens when the album arrives fourth.'],
			example: {
				headers: ['Read', 'Featured last', 'Archive last'],
				rows: [['1', 'featured', 'featured'], ['2', 'archive', 'archive'], ['3', 'featured', 'featured'], ['4', 'new', 'new'], ['5', 'featured', 'archive']],
				decision: 'Only the final reader changes. Which copy would you want to keep for each replay?',
			},
			action: 'Next',
		},
		promise: 'Get at least two [[cache hits]] when the featured page comes last. Spend at most $10/hr on Redis. Compare the archive-last reading too.',
		compare: [
			'[[First in, first out]] (FIFO) removes the page stored earliest. [[Least recently used]] (LRU) removes the page nobody has read for the longest time. These are simplified policies for this replay.',
			'You can also buy more room under [[Cache entries]]. Compare the lease with the cost of sending a reader back to the database.',
		],
		question: 'Compare the two hit counts. Will you change what gets evicted or pay for more room?',
		finding: () =>
			'The two reading patterns end on different pages. Which one is missing when the featured reader returns?',
		success: 'The featured reader finds a copy in memory. A different last request can change which policy wins.',
	}),
	'api-gateway': campaign({
		title: 'Midnight at North Pier',
		scene:
			'You’re on the website team at North Pier Daily, a local paper. Jo reads the headlines on her way to the dock. Tonight she tries the new search box to check a ferry cancellation and gets the headlines again.',
		path: 'Jo’s browser asks for headlines at /api/feed and sends her search to /api/search. Each address is an [[endpoint]]. Both reach NGINX.',
		context: { title: 'Why did Jo get headlines?', paragraphs: [
			'NGINX is the site’s [[API gateway]]. It reads the address and decides which app will answer. Each Node.js app’s [[HTTP endpoint]] setting tells you which address it handles.',
			'The paper launched with one app for headlines. NGINX still sends every request there, including Jo’s search.',
		] },
		promise: 'Deliver all eight requests to their intended service. Follow both /api/feed and /api/search.',
		compare: [
			'[[First connected service]] ignores the address. [[Match endpoint]] looks for an app serving that exact path. What happens if none is connected?',
		],
		trial: {
			tool: 'gateway',
			field: recipeControl('api-gateway', 'route'),
			value: 'Match endpoint',
			instruction: 'Try [[Match endpoint]] in NGINX. Can routing alone make search available?',
		},
		question:
			'What service is missing behind the gateway? Keep the existing feed available while you bring search online.',
		finding: () =>
			'Check the endpoints of the apps directly connected to NGINX. Can each path reach a different service?',
		success: 'Jo can now search for her ferry and still open the feed.',
	}),
	'the-night-shift-policy': campaign({
		title: 'The overnight report',
		scene:
			'With search back online, North Pier Daily’s night team turns to ticket sales. The paper sells film passes, and a program called the report worker reads the sales total each night. In a test it also tried to set the price of a pass to $1.',
		path: 'The gateway sent the request to the right sales app. But should a program that totals sales be allowed to set prices? The app can check both the account and the record it wants to use. Giving each account just enough access to do its job is called [[least privilege]].',
		promise:
			'Get all 11 permission decisions right. Only the assigned worker may read the sales total. Only the listing owner may edit the price.',
		dataExample: {
			title: 'Who is assigned to what?',
			paragraphs: ['The night team runs two programs, report-job and other-job. Both have the same role.'],
			code: {
				caption: 'Example records in the sales app',
				text: 'total = 1540\nreport_reader = report-job\n\nprice = 16\nowner = pricing',
				takeaway: 'The app knows the account behind each request. Should report-job and other-job get the same answer when they ask for the total?',
			},
			action: 'Next',
		},
		compare: [
			'A role check admits every report worker. A resource check also verifies the assigned shop. Denying every write prevents mistakes but blocks legitimate edits too.',
		],
		question:
			'Compare expected and actual decisions for the report worker and a merchant. Which permissions need different rules?',
		finding: (c) =>
			c.metrics['Unauthorized writes']
				? 'Someone can still change a listing they do not own. Inspect the write decisions.'
				: 'Look for the first mismatched actor and resource in Permission decisions.',
		success: 'The report can read its own totals without gaining authority to change prices.',
	}),
	'ingress-rate-limit': campaign({
		title: 'The morning newsletter',
		scene:
			'As the overnight report finishes, North Pier Daily emails a short link to the ferry update Jo was searching for. Jo’s browser follows the [[redirect]] to the full article address.',
		path: 'In ten seconds, 410 redirect requests compete with 20 article reads on the same app. Jo might get the right address immediately, then wait behind hundreds of redirects for the article itself.',
		context: { title: 'Who gets through the door?', paragraphs: [
			'NGINX can cap how many redirects it admits per second. That’s [[rate limiting]]. A request over the limit is turned away before it can occupy the app.',
		] },
		promise: 'Within 200 ms each, serve at least 30 redirects and 18 article reads across ten seconds. The team separately rechecks all eight feed and search routes and all eleven report permissions on this same board.',
		compare: [
			'Unlimited admission favors redirects. A tight limit protects articles but strands newsletter readers. Compare both counts for each limit.',
		],
		question: 'How many redirects can you admit each second while leaving room for articles?',
		finding: (c) =>
			c.metrics['Requests routed to their service'] < 8 ? 'Replay failed for feed or search. Can the gateway still reach both endpoints?'
			: c.metrics['Correct requests'] < 11 ? 'The report permission checks changed. Inspect the app connected to the sales records.'
			: c.metrics['Article reads within 200 ms'] < 18
				? 'Article requests spend too long behind redirects.'
				: 'Articles are protected. Are enough newsletter readers getting through?',
		success: 'Newsletter readers can follow links and open articles before the deadline.',
	}),
	'worker-capacity': campaign({
		title: 'Six seconds to curtain',
		scene:
			'You run the video service at Tidepool Film Festival. Visitors choose a screening by watching previews in the lobby. Eight directors have just submitted their films, and the doors are about to open.',
		path: 'The lobby needs short previews now. The screening rooms need high-definition (HD) copies later. Each version is a [[rendition]]. RabbitMQ holds a job for each one until a worker is free.',
		dataExample: {
			title: 'One encoder at work',
			paragraphs: ['A worker runs [[FFmpeg]] to convert video into a playable file. This is called [[encoding]]. Each worker [[slot]] handles one job at a time. Here are the first three of 16 jobs in arrival order.'],
			example: {
				headers: ['Time', 'Job'],
				rows: [['0–1 s', 'Film 1 preview'], ['1–5 s', 'Film 1 HD'], ['5–6 s', 'Film 2 preview']],
				decision: 'How many previews can this slot finish before the doors open?',
			},
			action: 'Next',
		},
		promise: 'Have all eight previews ready when the doors open at 6 s. Finish all eight HD copies by 40 s. Spend at most $24/hr.',
		compare: [
			'More slots cost $8/hr each and run jobs in parallel. Giving previews priority changes which job starts next for free, but makes HD wait.',
		],
		trial: {
			tool: 'encode',
			field: capacityField,
			value: '2',
			instruction: 'Try FFmpeg [[Capacity]] at [[2×]]. See how many slots are still occupied by HD at opening.',
		},
		question: 'Which mix of slots and scheduling gets previews out first while still completing HD?',
		finding: (c) =>
			c.metrics['Installed lease ($/hr)'] > 24
				? 'The festival cannot afford this many encoders.'
				: 'Compare the preview count at opening with the HD copies completed later. Which jobs occupied the first slots?',
		success: 'All eight directors have a playable preview at opening and a finished HD copy afterward.',
	}),
	'private-render': campaign({
		title: 'The uplink goes dark',
		scene:
			'The lobby is open at Tidepool Film Festival. Three directors send late films for the evening screenings. You keep your encoding setup. Each HD copy occupies a slot for four seconds. Making an HD copy is only half the job. How will the projectionist get it?',
		path: 'Two films arrive together at 0 s. At 2 s the public connection fails until 10 s. The third director tries to upload at 3 s. The festival’s internal network keeps running throughout.',
		context: { title: 'Where should the finished film live?', paragraphs: [
			'A file on the encoder’s disk is easy for that machine to open. The projectionist needs a copy the screening rooms can fetch even when the encoder is busy or offline.',
			'The festival uses [[Amazon S3]] for shared files. Here the festival can reach S3 over a private connection.',
		] },
		dataExample: {
			title: 'Where will the projectionist look?',
			paragraphs: ['In [[object storage]], a container called a [[bucket]] holds files. Each file has a unique name within that bucket, its [[key]]. The projectionist uses that key to fetch the film.'],
			code: {
				caption: 'Example HD rendition',
				text: 'key: films/1/hd.mp4\nvalue: encoded video bytes',
				takeaway: 'A database table could help staff search by director or title. Here they already know the key and need the video itself. Will the first film reach the bucket when encoding finishes at 4 s?',
			},
			action: 'Next',
		},
		promise: 'Publish both accepted HD films to private storage by 6 s for at most $24/hr. Use [[Delivery trace]] to tell a failed upload from an accepted job with nowhere to send its output.',
		compare: [
			'Extra workers help a backlog. A private output path lets a finished file reach storage while public ingress is down. Neither can recover an upload that never arrived.',
		],
		question: 'Where should FFmpeg deliver the finished film so publication can continue without the public link?',
		finding: ({ metrics }) => metrics['Installed lease ($/hr)'] > 24 ? 'Look for idle slots and leased equipment outside the delivery path.' : metrics['Published renditions'] === 1 ? 'One film arrived. Was the other waiting for a slot, or did its encoder lack a route to storage?' : 'Follow the accepted jobs to their last hop. Did they have somewhere to publish?',
		success: 'Both accepted films reached storage in parallel. The director whose upload missed the entrance still needs to retry.',
	}),
	'last-seat-expiry': campaign({
		title: 'The last seat in the front row',
		scene:
			'You run online booking for Orbit Hall. A fan picks a seat, then enters payment details. The box office sets the seat aside for a short time. This temporary reservation is a [[hold]].',
		path: 'Ada and Bo tap A1 within 10 ms of each other. The booking app checks a row in MySQL, the hall’s database. Both requests could see “available” before either saves a hold. This timing problem is a [[race condition]].',
		context: { title: 'Ada closes the payment page', paragraphs: [
			'Ada gets there first but leaves without paying. Her hold expires and Bo tries again. Now a delayed payment request from Ada’s old checkout could arrive while Bo is paying.',
			'The seat number tells the app which chair someone wants. How can it tell which visit to checkout a payment belongs to?',
		] },
		dataExample: {
			title: 'Same seat, different checkout',
			paragraphs: ['Each reservation gets a unique [[hold ID]] and an expiry time. Bo’s new hold is H3. Ada’s old one was H1.'],
			code: {
				caption: 'Expected A1 row after reassignment · times in ms',
				text: 'seatId: A1\nholdId: H3\ncustomer: Bo\nexpiresAt: 4500\nsold: false',
				takeaway: 'The replay tests mismatched checkouts too. What if a request names Bo but carries Ada’s old hold H1? What if it carries H3 but names Ada?',
			},
			action: 'Next',
		},
		promise:
			'Answer all eight requests on time. Sell A1 only to Bo on his new hold. In a separate test, Cy’s payment for B7 reaches storage exactly at expiry. The box office considers that too late, so B7 must stay unsold.',
		compare: [
			'[[Server read]] lets the app decide early, but both shoppers can see A1 free. At [[Database commit]], MySQL checks availability and saves the hold in one step. That’s an [[atomic conditional write]]. A competing request may have to wait.',
			'Compare the first two replies. Even if only Ada wins that race, which later checkouts still go through?',
		],
		trial: {
			tool: 'mysql',
			field: 'check',
			value: 'Database commit',
			instruction: 'Set MySQL [[Check at]] to [[Database commit]]. Replay the race and look for other wrong replies.',
		},
		question:
			'Which fields must still match when MySQL saves the payment? Which clock decides whether the hold has expired?',
		finding: (c) =>
			'There are ' +
			(c.metrics['Wrong replies'] ?? 0) +
			' wrong replies. Inspect the race, reassignment and exact expiry time separately.',
		success: 'Bo bought A1 with H3. Checking the buyer and the hold kept stale or mismatched requests from claiming it. Cy reached storage exactly at expiry, so B7 stayed unsold.',
	}),
	'dead-letters': campaign({
		title: 'One account is out of reach',
		scene:
			'In Orbit Supply’s next test, the database [[shard]] holding one customer’s balance goes offline until 6 s. Meanwhile a malformed job keeps failing. How can the workers tell when to give up?',
		path: 'The two workers now share a host. One still stops before saving and the other just after. The team has already set up acknowledgements after commit and receipts to prevent duplicate credits.',
		dataExample: {
			title: 'When can a retry start?',
			paragraphs: ['On RabbitMQ, [[Maximum attempts]] includes the first try. [[Retry delay (s)]] is time spent waiting after a failed attempt before the job can return to a worker.'],
			code: {
				caption: 'Example with a 4 s delay',
				text: 'failure at 1 s\nretry eligible at 1 + 4 = 5 s',
				takeaway: 'If the workers are busy, the retry may start later. In the attempt history for [[change-3]], compare when each write finishes with the shard’s return at 6 s.',
			},
			action: 'Next',
		},
		promise: 'Settle six valid changes once each by 12 s. Quarantine only the malformed job.',
		compare: [
			'Immediate retries can exhaust the delivery limit before recovery. Longer spacing saves attempts but can delay quarantine past the deadline.',
		],
		question: 'Use the attempt history to predict which jobs will reach their final try before the shard returns.',
		finding: (c) =>
			c.metrics['Duplicate writes']
				? 'A retry credited the same order twice. Check how PostgreSQL handles an existing receipt.'
				: c.metrics['Valid jobs quarantined']
					? 'A valid order ran out of attempts. Did it get a chance to finish after recovery?'
					: 'Check the last retry time and whether the damaged job reached quarantine.',
		success: 'All six customers received their points once. Only the damaged job was set aside.',
	}),
};
