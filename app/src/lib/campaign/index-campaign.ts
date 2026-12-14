import { campaign } from './campaign-brief';

export const indexCampaigns = {
	'location-index': campaign({
		title: 'A ride from the station',
		scene: 'You run search at Mooncab, a ride booking app. A rider looking for a car at the station sees a driver who has already left. The driver’s phone sent the new position. Why is the map behind?',
		path: 'Node.js appends each position to a history of updates, a [[log]] kept by Apache Kafka. A reader copies positions into Elasticsearch, a searchable [[index]] that lets riders find nearby cars quickly.',
		dataExample: {
			title: 'The reader loses its connection',
			paragraphs: ['The reader disconnects from Kafka at 1 s and reconnects at 8 s. Drivers keep sending updates. An [[offset]] is a position in the log. A version counts changes to one driver.'],
			tables: {
				items: [
					{ caption: 'Example log · one driver', headers: ['Offset', 'Time', 'Driver', 'Version'], rows: [['0', '0 s', 'A', '1'], ['1', '4 s', 'A', '2']] },
				],
				takeaway: 'The reader saw the first position before the outage. Where should it resume to catch the move?',
			},
			action: 'Next',
		},
		promise: 'By [[12 s]], the index must show version 2 for driver A. Check [[Latest indexed version]] and look for the missing update in Consumer deliveries.',
		compare: [
			'On this board, [[Latest offset]] starts at the end on every reconnect. It skips old traffic, which suits a live display if another position will arrive soon. Here the driver stops sending updates.',
			'[[Committed offset]] resumes at the saved next position. Reading missed updates costs work and depends on Kafka still keeping them. These are the app’s restart policies.',
		],
		trial: {
			tool: 'index', field: 'resume', value: 'Committed offset',
			instruction: 'On Elasticsearch, change [[Subscription start]] to [[Committed offset]]. Check which version arrives when the reader reconnects.',
		},
		question: 'A saved position lets the reader catch up. What happens if two updates describe the same change?',
		finding: ({ metrics }) => metrics['Latest indexed version'] === 1
			? 'The index still shows the station. Driver A moved at 4 s, while the reader was offline. Did it revisit that part of the log?'
			: 'No position reached the index. Trace the path from Node.js through Kafka to Elasticsearch.',
		success: 'The reader resumed after the first position and picked up the move at 8 s. Driver A’s index entry now reflects version 2.',
	}),
	'search-index': campaign({
		title: 'Two visits to one page',
		scene: 'Mooncab is adding a search box to its travel guide. Riders want to find the Moon Street pickup point. A [[crawler]] follows links and sends each page it finds to the indexing team.',
		path: 'Two links lead to the same guide page. Both visits reach Kafka while the Elasticsearch reader is offline from 1 s to 13 s. Kafka keeps records for a limited time, called [[retention]]. Keeping more history uses more disk. Even a saved offset cannot recover an expired record.',
		dataExample: {
			title: 'What changed between visits?',
			paragraphs: ['The publisher assigns a new version when the text changes. The crawler includes that number with each page address.'],
			tables: {
				items: [
					{ caption: 'Incoming updates · travel guide', headers: ['Time', 'Path', 'Version'], rows: [['2 s', '/moon', '1'], ['4 s', '/moon', '1']] },
				],
				takeaway: 'The log contains two events. How many different page versions did the crawler find?',
			},
			action: 'Next',
		},
		promise: 'By [[15 s]], make /moon searchable with one distinct page indexed and at most one index write.',
		compare: [
			'Rewriting the same page can leave the right final text but still use two writes. Checking the stored version costs a comparison and can spare that work. This is [[deduplication]].',
			'Compare [[Consumer deliveries]] with [[Index writes]]. Which should count visits, and which should count changes?',
		],
		question: 'How should the reader resume, and what should it do with the second copy of version 1?',
		finding: ({ metrics }) => metrics['Distinct pages indexed'] === 0
			? 'Neither visit made it into search. Where did the reader start when it came back at 13 s? Compare each record’s age with Kafka’s retention window.'
			: 'Both visits wrote the same page. What does the second delivery tell you that the first one didn’t?',
		success: 'The reader caught both visits and wrote /moon once. Kafka retained the records long enough for the saved offset to recover missed work. Comparing versions avoided repeating it.',
	}),
};
