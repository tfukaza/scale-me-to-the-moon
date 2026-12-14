import type { GuidedScript, StoryPage } from './guided-scripts';
import { campaign } from './campaign-brief';
const p = (title: string, ...paragraphs: string[]): StoryPage => ({ title, paragraphs, action: 'Next' });
function target(text: string, rows: string[][], decision: string): StoryPage {
	return {
		...p('What must work?', text),
		example: { headers: ['Check', 'Target'], rows, decision },
		action: 'Start goal',
	};
}
function experiment(opening: StoryPage[], key: string, choice: string, why: string, lesson: string): GuidedScript {
	return {
		opening,
		lesson: opening,
		guideInspector: true,
		explainSuccess: true,
		complete: lesson,
		objectives: [
			{
				id: 'baseline',
				title: 'Try the current design',
				detail: 'Select [[Measure]]. ' + why,
				cue: { kind: 'measure' },
				done: (c) => !!c.measured || c.passed,
			},
			{
				id: key,
				title: 'Compare the alternatives',
				detail: 'On Node.js try [[' + choice + ']]. ' + why,
				cue: { kind: 'inspect', station: (b) => b.nodes.find((n) => n.tool === 'app'), point: 'policy:' + key, choice },
				done: (c) => c.passed || c.board.nodes.some((n) => n.tool === 'app' && n.settings[key] === choice),
			},
			{
				id: 'measure',
				title: 'Test the change',
				detail: 'Select [[Measure]] to compare the results.',
				cue: { kind: 'measure' },
				done: (c) => c.passed,
			},
		],
		debrief: () => lesson,
		finding: () => why,
	};
}
export const guided: Record<string, GuidedScript> = {
	'new-filter': experiment(
		[
			p(
				'A last-minute festival request',
				'You run the trailer catalog at Tiny Orbit, a service that makes short URLs for film studios. Jo is putting together a festival program. She needs every Japanese-language comedy in the catalog.',
				'Until today, editors searched by language or by genre. We loaded PostgreSQL and DynamoDB with the same 1,000 trailers and a separate index for each field so you can compare them. Jo wants to use both at once.',
			),
			{
				...p(
					'Which trailers qualify?',
					'Each index points to trailer IDs. Follow the numbers that appear in both lists.',
				),
				tables: {
					items: [
						{
							caption: 'A small example',
							headers: ['Index', 'Trailer IDs'],
							rows: [
								['Japanese', '1, 3, 5, 7'],
								['Comedy', '2, 3, 7, 8'],
							],
							highlightRows: [0, 1],
						},
					],
					takeaway: 'Only 3 and 7 appear twice. Finding the shared IDs is called an intersection.',
				},
			},
			{
				...p(
					'Who chooses how to search?',
					'In PostgreSQL you describe the result. Its [[query planner]] estimates the cost of different ways to get it.',
				),
				code: {
					caption: 'Jo’s shortlist',
					text: "SELECT * FROM trailers\nWHERE language = 'Japanese'\n  AND genre = 'Comedy'",
					takeaway:
						'Here the planner combines two indexes before fetching full records. With different data it might use one index or scan the table. SQL lets you ask either way.',
				},
			},
			p(
				'What does DynamoDB read?',
				'DynamoDB is a managed database organized around keys. For a Query, the app chooses one table or index and supplies its [[partition key]], the value that identifies a group. Here it asks the language index for Japanese trailers, then filters by genre.',
				'That lookup is direct when you want every Japanese trailer. For Jo’s narrower request the filter drops other genres only after reading them. Adding a field is easy. Finding it efficiently still takes a suitable lookup.',
			),
			target(
				'Jo needs a one-off report. No new indexes are budgeted. In this exercise an index entry costs 0.25 ms to examine and a trailer costs 2 ms to fetch.',
				[
					['Complete within 200 ms', '95%'],
					['Indexes', 'At most 2'],
				],
				'Compare full records fetched for the same ten matches.',
			),
		],
		'lookup',
		'PostgreSQL',
		'Check how many trailers the search fetches before filtering.',
		'Reading two lists of IDs let the planner fetch only ten trailers. The language lookup fetched 100 before discarding 90.',
	),
	'daily-filter': experiment(
		[
			p(
				'Jo’s picks go public',
				'Tiny Orbit puts Jo’s festival shortlist on its home page. Thousands of visitors now ask for the same combination of language and genre. The two-index search saved work, but it repeats the intersection on every visit.',
			),
			{
				...p(
					'Prepare for a predictable question',
					'A [[composite index]] keeps fields together. PostgreSQL can index both columns. DynamoDB can group by language and use genre as a [[sort key]], which orders items inside each group.',
				),
				code: {
					caption: 'Inside the Japanese group',
					text: 'Comedy  →  3, 7\nDrama   →  1, 5',
					takeaway:
						'Jump to Comedy within Japanese. Both prepared layouts visit only the matching entries. Each new trailer now updates a third index and that index needs space.',
				},
			},
			target(
				'Search plan on Node.js selects a prepared copy. Building an index on a real catalog takes time. Here both composite plans have the same costs.',
				[
					['Complete within 200 ms', '95%'],
					['Indexes', 'At most 3'],
				],
				'Can a third index spare enough work during the rush?',
			),
		],
		'lookup',
		'DynamoDB · Composite',
		'Compare the entries examined per search.',
		'The combined lookup saves repeated intersection work. A recurring query can justify the extra storage and updates.',
	),
	'move-keys': experiment(
		[
			p(
				'A fifth server',
				'Tiny Orbit shortens movie trailer URLs. Four PostgreSQL servers hold 800 links. A fifth server joins tomorrow. Jo’s printed ticket must keep working after the change.',
			),
			{
				...p(
					'Where did the link go?',
					'Node.js currently divides the hash by the server count and uses the remainder. Change that count and even old links can point somewhere else.',
				),
				code: {
					caption: 'Same hash, new address',
					text: '105 % 4 = 1\n105 % 5 = 0',
					takeaway:
						'The record is still on the old server. Redirecting requests alone would leave Jo looking at an empty slot.',
				},
			},
			{
				...p(
					'Keep the old boundaries',
					'With [[consistent hashing]], each server marks a position called a token on a circle. Start at the key and walk clockwise to the first token. Wrap around if necessary.',
					'Follow Jo’s code, jo, from the gold mark to A. Add E between two positions. Only keys in the interval E takes over have to move. The ring mixes the hash bits to distribute nearby codes.',
				),
				ring: true,
			},
			target(
				'Compare prepared four-to-five server expansions. Each strategy starts with its own four-server map. Switching strategies on a running system would itself require moving data.',
				[
					['Existing links', '800'],
					['Move at most', '240'],
				],
				'Which rule preserves most existing owners?',
			),
		],
		'routing',
		'Hash ring',
		'Compare how many links change owners.',
		'The fifth server inherited a neighboring range. Most links kept their original owner. How even are the new shares?',
	),
	'balance-ring': experiment(
		[
			p(
				'One busy neighbor',
				'Tiny Orbit’s fifth server took part of one neighbor’s range. Two servers now hold much less than the others. The next ticket rush will spread across all 800 links.',
			),
			{
				...p(
					'Several places on the same ring',
					'Give server E a small range beside each original server. Each extra token is a [[virtual node]]. All four positions share one physical disk and one queue.',
					'More boundaries take more routing metadata. They can even out record counts, but a single viral code still has one owner.',
				),
				ring: true,
			},
			target(
				'Compare the largest and smallest server counts after the move.',
				[
					['Difference', 'At most 80 links'],
					['Move at most', '240'],
				],
				'Can you divide the work more evenly without replacing the whole map?',
			),
		],
		'routing',
		'Virtual nodes',
		'Check the difference between the largest and smallest shares.',
		'Taking smaller ranges from several neighbors spread the records more evenly. Those ranges still need to be copied safely.',
	),
	'live-move': {
		opening: [],
		lesson: [],
		objectives: [],
		complete: 'Select Ready.',
		explainSuccess: true,
		debrief: () =>
			'Jo’s ticket survived the move. Copying preserved existing destinations, and replaying changes preserved edits made while the copy was running.',
	},
};
const livePages = [
	p(
		'Keep the ticket gates open',
		'You run Tiny Orbit’s URL shortener. Four servers still hold the original links. This time you will install a fifth while fans scan tickets and editors correct destinations. The virtual-node map is prepared.',
	),
	p(
		'A live rehearsal',
		'Ready starts a 30-second run. The game pauses for new instructions. You can also pause to build, cable and issue commands. Resume to let the work finish. A failed attempt restores your starting board.',
	),
	target(
		'Use five servers for at most $68/hr. Move at most 240 records and keep the spread within 80. Verify and switch before the rush at 22 s.',
		[
			['Within 200 ms', '95%'],
			['Lost or wrong', '0'],
		],
		'Select Ready to start the migration.',
	),
];
guided['live-move'].opening = guided['live-move'].lesson = livePages;
export const campaigns = {
	'live-growth': campaign({
		title: 'A televised premiere',
		scene:
			'You operate Tiny Orbit’s short links. Once you select Ready, a national broadcaster will show your trailers in 18 simulated seconds. Three servers are already busy and producers are still correcting links.',
		path: 'Expand to four servers while keeping every printed URL working. Choose a routing plan on Node.js before Ready. During the 30-second run, pause whenever you need to build, connect or plan. Abandon or fail and the starting board returns. Each plan rehearses a cluster already using that rule.',
		promise:
			'Verify and switch before 18 s. Keep 95% within 200 ms, lose no edits and serve no wrong destinations. Move at most 240 links, keep the spread within 80 and spend at most $56/hr.',
		compare: [
			'The run lasts 30 seconds. Pause to plan. Copying faster competes with visitors. A map with few moves can still leave one server overloaded.',
		],
		trial: {
			tool: 'app',
			field: 'routing',
			value: 'Hash ring',
			instruction: 'Preview a single-token ring on Node.js.',
		},
		question: 'Which design moves few enough links without overloading one server?',
		success:
			'The incoming server took a balanced share while the original machines served readers. The final checks protected links edited during the copy.',
		finding: () => 'Check the migration report.',
	}),
};
export const summaries = {
	'unexpected-query': [
		'PostgreSQL can combine existing indexes for an unexpected question. DynamoDB works well when the app already knows the key it will request. Both benefit from a composite index when the same question keeps coming back.',
	],
	'hash-ring': [
		'Modulo routing is simple, but changing the divisor moved most links. Stable tokens limited movement. Several tokens shared the load. Copying records and catching up on edits made the new map safe to use.',
	],
	'growing-pains': [
		'Preparing capacity and transferring ownership are separate steps. A fast copy can starve visitors. A premature switch can lose edits. Verify the data and leave time to handle the rush.',
	],
};

export const liveHelp: Record<string, string> = {
	'Add PostgreSQL': 'Fans are still using the old map. Open Build and place an empty PostgreSQL server.',
	'Connect PostgreSQL': 'Drag a cable from Node.js to the new server. Connecting it leaves the old map in charge.',
	'Ready to copy':
		'A snapshot captures links as they are now. Fast copy competes with ticket scans for database time. Steady copying leaves room for readers.',
	Copying:
		'The clock must run to copy the snapshot. Switching now would send visitors to records that may not exist yet.',
	'Catch up writes':
		'Editors changed destinations during the copy. Catch up writes to replay those edits and keep forwarding new ones. Keep the clock running to drain pending work.',
	'Verify records': 'Check every destination against the latest edit before trusting the new map.',
	Verified: 'Every new owner has the latest version. Switch traffic to put the new server to work before the rush.',
	'Serving new map':
		'Let traffic run through the rush. The report checks both speed and whether fans reached the right destination.',
};
