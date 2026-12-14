import { attach } from '../equipment';
import { lab, node, policy, type Lesson } from '../lesson-design';

export const transactionLessons: Readonly<Record<string, Lesson>> = {
	'firewall-rules': {
		...lab('A route filter controls one entrance',
			'NGINX receives an HTTP request and checks its path before forwarding it. GET /catalog belongs on the public listener. The staff payout handler also exists on Node.js for the internal staff service.',
			'A guest sends both requests down every live public entrance. First filter the gateway. Then add a direct entrance to Node.js. Node.js can also bind only the catalog and listing handlers on its public listener.',
			'Ingress design', ['Gateway only, one entrance', 'Gateway + open direct route', 'Public app listener on both'], 'Staff requests leaked',
			'A rule at the gateway applies only to requests that actually cross it. A successful catalog response alone says nothing about staff access.',
			'Inspect the per-route responses. Each public path has to satisfy both promises.',
			(board, i) => {
				const fiber = node(board, 'fiber'), app = node(board, 'app');
				policy(board, 'firewall-rules', 'gateway', 'filter', 'Public routes only');
				if (!i) board.links = board.links.filter(([from, to]) => from !== fiber.id || to !== app.id);
				else attach(board, fiber, app);
				if (i === 2) app.settings.marketRoutes = 'Catalog and listings';
			}),
		comparison: [{ metric: 'Public paths tested', label: 'Paths exercised' }, { metric: 'Public paths returning the catalog (%)', label: 'Catalog OK', unit: '%' }, { metric: 'Staff requests leaked', label: 'Leaked payouts' }],
	},
	'market-day-policy': {
		...lab('Who owns the listing when the edit lands?',
			'Authentication identifies a merchant. Authorization compares that merchant with the owner of this listing. A successful ownership check at admission can become stale before the write.',
			'Ada submits PATCH while she owns the mug. The ownership transfer commits first. Bo then edits the same listing. Guests read it between the edits and afterward.',
			'Ownership predicate', ['At admission', 'At commit'], 'Former owner edits saved',
			'An admission check can reject traffic early. A conditional UPDATE that includes the owner in its predicate also makes authorization and mutation one storage decision. The caller needs a forbidden response if the predicate no longer matches.',
			'Read the former owner’s receipt beside the listing version the next guest actually saw.',
			(board, i) => {
				policy(board, 'firewall-rules', 'gateway', 'filter', 'Public routes only');
				node(board, 'app').settings.write = 'Listing owner'; node(board, 'db').settings.ownershipCheck = i ? 'At commit' : 'At admission';
			}),
		comparison: [{ metric: 'Former owner edits saved', label: 'Obsolete edits' }, { metric: 'Correct listing reads (%)', label: 'Current reads', unit: '%' }],
	},
	'worker-ack': {
		...lab('The database and the broker keep different receipts',
			'RabbitMQ may redeliver work when a Celery consumer exits before acknowledging a delivery. A lost broker acknowledgement can follow a successful database commit. The next consumer needs the original operation key and a durable receipt written atomically with the change.',
			'Six changes run through the same two consumer slots. One process exits just before commit and another just afterward.',
			'Acknowledgement and write policy', ['Ack on handoff', 'Ack after commit', 'After commit + reuse receipt'], 'Settled valid changes',
			'Early acknowledgement can lose a change. Late acknowledgement recovers the change but can apply it twice. A receipt scoped to one worker disappears exactly when another worker needs to recognize the operation.',
			'Inspect both the number of settled changes and repeat effects. The trace identifies the worker and destination for each attempt.',
			(board, i) => {
				node(board, 'queue').settings.ack = i ? 'After commit' : 'On handoff';
				node(board, 'db').settings.dedup = i === 2 ? 'Reuse receipt' : 'Apply again';
			}),
		comparison: [{ metric: 'Settled valid changes', label: 'Settled / 6' }, { metric: 'Duplicate writes', label: 'Extra writes' }],
	},
	'dead-letters': {
		...lab('A retry needs time for the dependency to recover',
			'The retry limit bounds how many deliveries a bad payload consumes. The interval between attempts determines whether any of those attempts can reach a recovering dependency. Quarantine preserves a message for inspection.',
			'One shard returns at 6 s. One malformed change can never succeed. The same 12-second recovery window applies to every design.',
			'Delivery policy', ['3 attempts, immediate', '3 attempts, 2 s apart', '6 attempts, 4 s apart'], 'Malformed job quarantined',
			'Immediate retries can exhaust a valid job before its shard recovers. Long delays and a high cap can leave a malformed job active at the deadline.',
			'Open the attempts for the quarantined or unfinished job. Compare delivery time with the dependency’s recovery.',
			(board, i) => {
				Object.assign(node(board, 'queue').settings, { ack: 'After commit', deliveries: i === 2 ? '6' : '3', retrySpacing: ['0', '2', '4'][i] });
				node(board, 'db').settings.dedup = 'Reuse receipt';
			}),
		comparison: [{ metric: 'Settled valid changes', label: 'Settled / 6' }, { metric: 'Malformed job quarantined', label: 'Bad job isolated' }, { metric: 'Delivery attempts', label: 'Attempts' }],
	},
	'auction-night-check': {
		...lab('The price can change after a handler reads it',
			'A bidder reads Luna at 60 and proposes 70. Another bid commits 80 before the first handler writes. An UPDATE with a price predicate checks the row at the storage decision and can decline the 70 bid.',
			'Ada and Bo use independent application handlers. A later bid by Cy can restore the correct final row despite an earlier wrong receipt.',
			'Check at', ['Server read', 'Database commit'], 'Wrong bidder receipts',
			'A final row shows who won. The receipt shows whether an earlier customer was mistakenly told their bid won.',
			'Follow the first competing bid from read to write, and compare the receipt with the price already recorded.',
			(board, i) => { node(board, 'db').settings.check = i ? 'Database commit' : 'Server read'; }),
	},
	'auction-night-queue': {
		...lab('What should wait behind a bid on Luna?',
			'Recall the address labels in Order fulfillment. Here a global queue puts an unrelated lot behind Luna. Ordering by auction ID lets independent lots progress while consecutive bids on the same lot see a newer price. Independent handlers can also stay correct with an atomic database predicate, at the cost of extra storage checks.',
			'Eighteen additional lots draw bids alongside a hot lot. Storage allows 23 bid checks. Bidders have a 200 ms reply deadline.',
			'Service queue', ['One queue', 'Per auction', 'Independent servers'], 'Late replies',
			'Some lower bids can be declined from the latest observed price. A fast response that still spends a storage check counts against this rush’s capacity.',
			'Compare the reply delay with the number of storage decisions before choosing how to handle the rush.',
			(board, i) => {
				node(board, 'db').settings.check = 'Database commit';
				node(board, 'app').settings.queue = ['One queue', 'Per auction', 'Independent servers'][i];
			}),
		comparison: [{ metric: 'Late replies', label: 'Late replies' }, { metric: 'Bid checks at storage', label: 'Storage checks' }, { metric: 'Wrong bidder receipts', label: 'Wrong receipts' }],
	},
	'auction-night-closing': {
		...lab('One bid, three timestamps',
			'This auction defines its cutoff at the storage decision. Arrival, reading the winning price, and applying the write can happen on opposite sides of the bell. A bidder also needs to distinguish a closed auction from a competing higher offer.',
			'Bo bids at 4,980 ms for a lot that closes at 5,000 ms. A second attempt reaches the app after the bell.',
			'Closing rule and check point', ['Any time', 'Read before close', 'Commit before close'], 'Wrong bidder receipts',
			'The authoritative clock and the price predicate both belong to the decision that records the winner. Checking the clock sooner leaves a gap before storage commits.',
			'Read the arrival, read, and commit timestamps beside the actual and expected bidder receipts.',
			(board, i) => {
				node(board, 'app').settings.queue = 'Per auction';
				Object.assign(node(board, 'db').settings, { check: i === 1 ? 'Server read' : 'Database commit', closing: i ? 'clock < closesAt' : 'Any time' });
			}),
		comparison: [{ metric: 'Wrong bidder receipts', label: 'Wrong receipts' }, { metric: 'Record errors', label: 'Wrong winners' }],
	},
};
