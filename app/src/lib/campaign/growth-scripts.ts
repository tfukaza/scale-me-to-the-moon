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
function experiment(opening: StoryPage[], key: string, choice: string | readonly string[], why: string, lesson: string): GuidedScript {
	const choices = typeof choice === 'string' ? [choice] : choice;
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
				detail: 'On Node.js try [[' + choices.join(']] or [[') + ']]. ' + why,
				cue: { kind: 'inspect', station: (b) => b.nodes.find((n) => n.tool === 'app'), point: 'policy:' + key, choice: choices.length === 1 ? choices[0] : undefined },
				done: (c) => c.passed || c.board.nodes.some((n) => n.tool === 'app' && choices.includes(n.settings[key])),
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
				'The festival needs a shortlist',
				'Jo usually finds a trailer by scanning its ticket or opening Studio 29’s list of short links. Now the festival wants her to pick Japanese-language comedies from every studio. She has no codes to look up.',
				'Tiny Orbit keeps a separate catalog of trailers behind those links. Each entry has a trailer ID, a language and a genre. Can Jo get her shortlist before the program goes to print?',
			),
			p(
				'Two good lists, one new question',
				'Editors already browse by language or genre. Each has its own [[index]], a list of matching trailer IDs. How much work will it take to use both conditions together?',
				'For this test PostgreSQL and DynamoDB each have the same 1,000 catalog entries and the same two indexes. We can switch the catalog search on Node.js without changing the ticket service.',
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
				'Which list should the app open?',
				'For a DynamoDB [[Query]], the app picks one table or index and supplies a [[partition key]]. Think of that key as the label on a group of entries. Here the app opens the language index at “Japanese”.',
				'That’s a good fit for the original language page. For Jo’s shortlist, the app adds a genre filter. DynamoDB reads the group first, then discards the dramas. A filter can shrink the reply without reducing the work.',
			),
			target(
				'The festival needs this report today. There’s no time to build another index. On this board reading an index entry costs 0.25 ms and reading a trailer record costs 2 ms.',
				[['Complete within 200 ms', '95%'], ['Indexes', 'At most 2']],
				'Measure DynamoDB. In Work per search, compare records fetched with matching trailers.',
			),
		],
		'lookup',
		'PostgreSQL',
		'Compare the number of records fetched for the same ten matches.',
		'PostgreSQL examined 200 small index entries and fetched ten trailer records. The DynamoDB language query read 100 records to return the same ten. Here the extra index work saved 90 expensive reads.',
	),
	'daily-filter': experiment(
		[
			p(
				'Jo’s picks go public',
				'The festival loved Jo’s list. Now its home page shows Japanese-language comedies to every visitor. A search that was quick enough for one editor has a queue of readers waiting behind it.',
				'Each visit repeats the work of finding IDs in both lists. The team can afford one more index. Could it do some of that work when a trailer arrives instead?',
			),
			{
				...p('File each trailer under both fields',
					'A [[composite index]] organizes entries by several fields together. PostgreSQL can keep one ordered list by language, then genre. In DynamoDB, language can label a group and genre can be its [[sort key]], which orders entries within that group.'),
				tables: {
					items: [{ caption: 'A few entries in the new index', headers: ['Language', 'Genre', 'IDs'],
						rows: [['Japanese', 'Comedy', '3, 7'], ['Japanese', 'Drama', '1, 5']] }],
					takeaway: 'Both designs can go straight to Japanese comedies. The app now supplies genre as part of the DynamoDB key condition, so the database can skip the dramas.',
				},
			},
			p('Is a tie useful?',
				'Yes. We know exactly what the home page asks for. Both Composite options can answer it with the same work in this experiment. Each new trailer also takes space and an update in the third index.',
				'Imagine Jo asks for Japanese trailers by release year tomorrow. The new index still groups them by genre. Which part of her new request would need extra work?'),
			target(
				'Use Search plan on Node.js to test a prepared catalog. In production, building a new index takes time and storage.',
				[['Complete within 200 ms', '95%'], ['Indexes', 'At most 3']],
				'Measure the separate indexes under the rush. Then try either Composite plan.',
			),
		],
		'lookup',
		['DynamoDB · Composite', 'PostgreSQL · Composite'],
		'Compare index entries read and index writes per new trailer.',
		'The combined lookup visited ten entries instead of intersecting two lists of 100. Each new trailer now updates three indexes instead of two.',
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
const daily = guided['daily-filter'];
daily.debrief = c => {
	const plan = c.board.nodes.find(n => n.tool === 'app')?.settings.lookup;
	return plan + ' read ' + c.metrics['Index entries read'] + ' index entries per search. The separate lists required 200. That saved enough work to keep up with the crowd. Each new trailer now updates three indexes instead of two.';
};
daily.takeaways = [
	{ subtitle: 'Where does the data live?', paragraphs: [
		'Picture one festival kiosk with an offline copy of the program. Like the inn’s Guestbook, it can use [[SQLite]]. The app reads a local file, can run SQL and can build the same two-column index. There’s no database server to run.',
		'Now give dozens of editors a shared catalog. SQLite lets one writer at a time change a database file. A [[PostgreSQL]] server can coordinate concurrent edits and join trailers to studio records when the team asks new questions.',
	] },
	{ subtitle: 'What if most visits are scans?', paragraphs: [
		'Fans scanning tickets already have the exact code. For large volumes of independent lookups, [[DynamoDB]] can distribute the data and manage the servers for you. You plan the keys around the requests you expect.',
		'When requests change, a new field is easy to store. Finding it cheaply can require another index. PostgreSQL can sometimes combine existing indexes, as it did for Jo. It can also need a new one.',
	] },
];
export const summaries = {
	'unexpected-query': [
		'One fast search tells you that the index fits the question. All three databases can index several fields together.',
		'Before choosing a database, ask who shares the data, how often the questions change and which answers must be current as soon as you save.',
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
