import type { Installation } from './equipment';
import type { GuideContext, GuidedScript, StoryPage } from './guided-scripts';
import { campaign } from './campaign-brief';
import { specs } from './storage-design';
import { goals } from './storage-plan';
const p = (title: string, ...paragraphs: string[]): StoryPage => ({ title, paragraphs, action: 'Next' });
const sample = (title: string, body: string, text: string, takeaway: string): StoryPage => ({
	...p(title, body),
	code: { caption: title, text, takeaway },
});
const stories: Record<string, StoryPage[]> = {
	'new-products': [
		p(
			'Back to school at Orbit Books',
			'You’re the backend engineer at Orbit Books, an online bookstore. Every fall, students like Jo come to the site with a reading list and a tight budget.',
			'Jo opens Lunar Atlas. She checks the author and page count against her course list to make sure she’s buying the right edition.',
		),
		p(
			'A bigger shopping list',
			'Until now, every item in your catalog was a book. When you designed the database, it made sense to give every product a column for the author and another for the page count.',
			'This fall, your manager wants students to be able to buy a laptop along with their textbooks. She sends you the first listing to try on the site.',
		),
		sample(
			'The first laptop listing',
			'The supplier sent the specs Jo needs to compare laptops. You import the listing into a test copy of the shop.',
			'Lunar Laptop  ·  $699\nMemory         16 GB\nScreen         14 inches',
			'The preview shows the name and price, but both specs are missing. Your table’s [[schema]], the set of columns and rules you defined for each row, has nowhere to put them.',
		),
		p(
			'What else is coming?',
			'You’re about to add columns for memory and screen size when your manager sends another file. The campus store wants to sell shirts, too. Now you need sizes and fabrics.',
			'Can you give each product its own details and still show Jo the author and page count when she comes back for Lunar Atlas?',
		),
		sample(
			'What fits in a row?',
			'With [[Category tables]], the name and price stay in one products table. Each category gets a second table for its own details.',
			'products(id, name, price)\nbooks(id, author, pages)\nshirts(id, size, material)\nlaptops(id, ram_gb, screen_inches)',
			'For the Lunar Laptop, the site matches product 42 to row 42 in laptops. Each category can require its own fields, but the site now reads two records to build one page.',
		),
		p(
			'One wide table?',
			'Nullable columns let a field stay empty. One row can hold all six attributes, though each product uses just two. Our page builder sends every slot. A flexible record can instead carry just the fields that apply. We’ll try those next.',
		),
	],
	'product-page': [
		p(
			'The first sale',
			'The laptop listings are ready. Your manager emails a back-to-school discount to every Orbit Books customer. Jo opens two laptop listings side by side just as hundreds of other students arrive.',
			'A new page request arrives every 34 ms. Can the catalog keep up without dropping any of the specs Jo needs?',
		),
		p(
			'What takes time?',
			'In this exercise each record costs 24 ms to fetch and each attribute slot costs 4 ms to send. Even empty slots cost time in this particular response format. Watch how a queue builds when requests arrive faster than pages leave.',
		),
		sample(
			'Pack one product together',
			'A [[document]] keeps related fields together, including smaller records inside it. MongoDB stores documents in a collection. Each product can carry just the fields it needs.',
			'{ id: 42, name: "Lunar Laptop",\n  attributes: { ram_gb: 16, screen_inches: 14 } }',
			'One fetch returns the page. The importer still needs to validate field names and types. A typo like rma_gb could otherwise hide the memory size.',
		),
		p(
			'Who edits the whole listing?',
			'Suppose each supplier sends Orbit Books a complete listing. The catalog team wants to save, edit and return that same nested record. In [[MongoDB]], the document is the unit the team works with. A single update can change the screen and memory together.',
			'That’s convenient while the details belong to one laptop. If a supplier changes its name, who finds and updates every document that mentions it?',
		),
		p(
			'What if finance needs a report?',
			'Finance often asks for totals by supplier. In [[PostgreSQL]], keep the price and supplier ID in ordinary columns for joins and put the varying specs in a [[JSONB]] column, a field that holds structured data.',
			'You can keep existing reports and database rules. The trade-off is that a new field inside JSONB needs its own checks if you want the database to reject a misspelled spec.',
		),
		p(
			'What does the stopwatch tell us?',
			'MongoDB belongs to one family of [[NoSQL]] databases, the document stores. For this tutorial, both stores already have the same listings. Switching layouts skips the work of moving and checking real data.',
			'Try the supplier’s document in MongoDB or keep the reports in PostgreSQL with JSONB. Both fetch one record and send two specs. How does that compare with the 34 ms between shoppers?',
		),
	],
	'supplier-edit': [
		p(
			'One supplier, a hundred pages',
			'After the sale, Jo sends Orbit Books a screenshot. Two laptops from the same supplier list different company names. Will the same company honor both warranties?',
			'Your manager explains that North Mill just changed its name to North Works. Each of its 100 product listings holds a copy of the name, and only some have been updated.',
		),
		p(
			'What should the edit promise?',
			'The supplier wants every page corrected before the shop confirms the change. Traffic is quieter now. Each update takes 3 ms. How many updates will fit in 200 ms?',
		),
		sample(
			'Who owns the name?',
			'Copy gives each reader the name immediately. Reference keeps a supplier ID instead.',
			'products[42].supplier_id = 7\nsuppliers[7].name = "North Works"',
			'A reference costs another lookup per page. A PostgreSQL foreign key can require supplier 7 to exist. With MongoDB references the application must keep that link valid.',
		),
	],
	'find-events': [
		p(
			'Was that my login?',
			'You run account history at Northstar Mail. Jo gets a sign-in alert and opens Recent activity. She wants to see her ten latest events while other customers do the same.',
		),
		p(
			'Jo knows her account number',
			'Every event has a unique ID. That makes it easy to fetch one known event. Jo has no idea which event numbers belong to her. The service has to search across users.',
		),
		p(
			'Why give history its own database?',
			'When the support team needs to join logins to account details or investigate new questions, PostgreSQL is a good starting point. An index on account and time can also find Jo’s latest ten.',
			'Northstar now records sign-ins from millions of devices. Most requests ask the same question about one account. The team wants to spread those incoming writes across machines without splitting every account across the whole fleet.',
		),
		p(
			'One familiar question, many accounts',
			'The team chose [[Cassandra]], a wide-column database that stores rows in groups called partitions. Its [[partition key]] groups rows and determines which machines hold the group. Different accounts can write in parallel when the key spreads them out.',
			'The cost is planning the table around a question. Looking up every login from one device across accounts may need a second table and a second write per login. Here one Cassandra building stands for the cluster. We measure rows and partitions visited.',
		),
		sample(
			'Keep one account together',
			'Jo supplies an account number. Which layout lets the service go straight to her group?',
			'partition Jo → login, edit, logout…\npartition Bo → edit, login…',
			'Event spreads writes across many keys. User gives one lookup for Jo’s history. User + month splits that history again, which can mean extra lookups.',
		),
	],
	'latest-events': [
		p(
			'The frequent traveler',
			'Jo now uses Northstar Mail on three devices. Her partition has 90 events. Even after finding Jo, the service sorts all 90 to display ten.',
		),
		p(
			'Why not read the first ten?',
			'Event IDs come from different devices. Their order tells us nothing about time. Can we arrange the rows when they arrive instead?',
		),
		sample(
			'Order inside a partition',
			'A [[clustering column]] determines row order within a Cassandra partition. First group by user, then put recent times first.',
			'PRIMARY KEY ((user_id), event_time, event_id)\nWITH CLUSTERING ORDER BY\n(event_time DESC, event_id ASC)',
			'The ID breaks ties. Now the service can stop after ten rows. Looking up an arbitrary event by ID alone is harder with this layout.',
		),
	],
	'archive-events': [
		p(
			'A year of history',
			'Northstar Mail keeps 365 events for Jo. One busy account now occupies an ever-growing partition. The team sets a limit of 30 events per partition for this replay.',
		),
		p(
			'Five days into a new month',
			'Jo still wants ten events. This exercise uses 30-day months and one event per account per day. Five recent events belong to this month and five to last month.',
		),
		sample(
			'Bound the group',
			'A [[time bucket]] adds a period to the key. Node.js reads the current month and goes back only if it needs more.',
			'PRIMARY KEY ((user_id, activity_month),\n             event_time, event_id)',
			'Smaller partitions cost a second visit at the boundary. A busier service might need shorter buckets.',
		),
	],
	'direct-friends': [
		p(
			'Jo joins a professional network',
			'You work on Orbit Connect. Jo wants to invite colleagues to a meetup. Opening her contacts gets slower every time the network grows, even though Jo knows only Bo and Cy.',
		),
		p(
			'Where are the two names?',
			'PostgreSQL stores a pair of IDs for each connection. Without an index the service checks every pair, including people Jo has never met.',
		),
		p(
			'Do two names justify another database?',
			'For a contact list, an index on each end of the pair lets PostgreSQL jump to Jo’s connections. Each new friendship updates those indexes, but the team can keep using its existing accounts table.',
			'This tutorial also gives you a copy of the same connections in Neo4j. In a live service, keeping a second copy would mean making sure new friendships and removals reach both stores.',
		),
		{
			...p(
				'Two ways to follow a connection',
				'Read each entry as a pair of IDs in PostgreSQL. In a [[graph database]] like Neo4j, picture each person as a dot called a node and each friendship as a line called a relationship.',
			),
			tables: {
				items: [
					{
						caption: 'Connections',
						headers: ['Person', 'Connected to'],
						rows: [
							['Jo', 'Bo'],
							['Jo', 'Cy'],
							['Bo', 'Rae'],
							['Cy', 'Rae'],
						],
					},
				],
				takeaway:
					'Start at Jo. Which two people can you reach without passing through anyone else?',
			},
		},
	],
	'mutual-friends': [
		p(
			'Who else might Jo know?',
			'Orbit Connect wants to suggest a guest Jo hasn’t invited. Bo and Cy both know Rae. A list of Jo’s existing contacts leaves Rae out.',
		),
		{
			...p(
				'Follow two connections',
				'A [[hop]] follows one relationship. A [[traversal]] repeats that step. At two hops, both paths lead to Rae. Exclude Jo and existing contacts, then show Rae once with two mutual contacts.',
			),
			paths: [
				['Jo', 'Bo', 'Rae'],
				['Jo', 'Cy', 'Rae'],
			],
		},
		p(
			'The next step changes the cost',
			'The SQL plan here finds Jo’s contacts, then searches the index again for Bo and Cy. A fixed two-step query can work well that way. What if the team also wants paths of three or more steps?',
			'Neo4j lets us follow connections from each person we reach. That makes changing the path easy. Our replay charges one step to start each neighbor list instead of another index search. Both plans still pay for every neighbor they visit.',
		),
		sample(
			'Ask for a path',
			'SQL can join the connection table to itself. Neo4j uses a language called Cypher to describe a path. Each pair of parentheses represents one person.',
			'MATCH (j:Person {name:"Jo"})--(m)--(c)\nWHERE c <> j AND NOT (j)--(c)\nRETURN c, count(DISTINCT m)',
			'Try Neo4j with one hop, then change depth. Three hops reaches farther but costs more. A cap stops after eight neighbors and can miss candidates.',
		),
	],
	'popular-friends': [
		p(
			'Bo organizes a conference',
			'At Orbit Connect, Bo adds 140 attendees. Jo still wants one strong suggestion. Expanding Bo’s entire contact list now dominates every search.',
		),
		p(
			'How much should we explore?',
			'Even a graph database has to visit relationships. The number of paths can grow with every hop. Check the steps for the same suggestion.',
		),
		p(
			'Spend a limited search budget',
			'A cap checks only the first eight connections per neighbor in this sample. It can miss someone deeper in a list. Rae is still a good answer only if the search finds her through both friends.',
		),
	],
};
const reasons: Record<string, string> = {
	'Category tables': 'Give shirts and laptops their own fields.',
	'MongoDB document': 'Try reading the supplier’s entire listing in one fetch.',
	Reference: 'Change one shared supplier record on each correction.',
	User: 'Fetch one account instead of searching across customers.',
	'Newest first': 'Stop once ten events have been read.',
	'User + month': 'Bound each partition even as the account ages.',
	'SQL index': 'Locate Jo’s contact pairs directly.',
	Neo4j: 'Follow links from each person’s record.',
	'2 hops': 'Reach people beyond Jo’s own contacts.',
	'2 hops · cap 8': 'Limit the work spent expanding Bo’s contacts.',
	Copy: 'Keep the supplier on the page for this read-heavy sale.',
	'1 hop': 'Show only Jo’s own contacts.',
};
const examples: Record<string, string[][]> = {
	'new-products': [
		['Shirt', 'Size and fabric'],
		['Laptop', 'Memory and screen'],
	],
	'product-page': [
		['Category tables', 'Two records'],
		['Wide row', 'Six attribute slots'],
	],
	'supplier-edit': [
		['One supplier', 'North Mill'],
		['100 products', 'Show North Works'],
	],
	'find-events': [
		['Known', 'Account number'],
		['Unknown', 'Event IDs'],
	],
	'latest-events': [
		['Stored', '90 events'],
		['Requested', 'Latest ten'],
	],
	'archive-events': [
		['This month', 'Five events'],
		['Last month', 'Five more needed'],
	],
	'direct-friends': [
		['Jo', 'Bo'],
		['Jo', 'Cy'],
	],
	'mutual-friends': [
		['Through Bo', 'Rae'],
		['Through Cy', 'Rae'],
	],
	'popular-friends': [
		['Bo', '142 connections'],
		['Cy', '2 connections'],
	],
};
export const guided: Record<string, GuidedScript> = {};
// Establish the decision before Measure. Save the remaining worked examples for the first retry.
const openingCounts: Record<string, number> = {
	'new-products': 4,
	'find-events': 4,
	'direct-friends': 3,
	'mutual-friends': 3,
	'product-page': stories['product-page'].length,
	'popular-friends': stories['popular-friends'].length,
};
for (const [id, pages] of Object.entries(stories)) {
	const [chapter, title, key, , choice] = specs[id],
		tool = chapter === 'history-store' ? 'cassandra' : 'app';
	const goal = goals.find((g) => g.id === id)!;
	const before = openingCounts[id] ?? 2;
	const opening = [
		...pages.slice(0, before),
		{
			...p(
				'The deadline',
				goal.objective,
				'Measure the installed design first. Check Storage work per request in the results.',
			),
			example: {
				headers: ['Request', 'Detail'],
				rows: examples[id],
				decision: 'What work does the current design do to answer this request?',
			},
			action: 'Start goal',
		},
	];
	const intro = pages.slice(before);
	const recovery: Record<string, string[][]> = {
		'product-page': [['supplier', 'Copy']],
		'latest-events': [['historyKey', 'User']],
		'archive-events': [['historyOrder', 'Newest first']],
		'direct-friends': [['depth', '1 hop']],
	};
	const owner = tool === 'app' ? 'Node.js' : 'Cassandra';
	guided[id] = {
		opening,
		lesson: [...opening, ...intro],
		guideInspector: true,
		explainSuccess: true,
		objectives: [
			{
				id: 'baseline',
				title: 'Try the current design',
				detail: 'Select [[Measure]]. Which request misses the promise?',
				cue: { kind: 'measure' },
				done: (c) => c.passed || !!c.measured,
			},
			...[
				...(id === 'mutual-friends' || id === 'popular-friends' ? [['network', 'Neo4j']] : []),
				[key, choice],
				...(recovery[id] ?? []),
			].map(([field, value], i) => ({
				id: field,
				title,
				detail: 'On [[' + owner + ']] select [[' + value + ']]. ' + reasons[value],
				intro: i || !intro.length ? undefined : intro,
				cue: {
					kind: 'inspect' as const,
					station: (b: Installation) => b.nodes.find((n) => n.tool === tool),
					point: 'policy:' + field,
					choice: value,
				},
				done: (c: GuideContext) =>
					c.passed || c.board.nodes.find((n) => n.tool === tool)?.settings[field] === value,
			})),
			{
				id: 'measure',
				title: 'Check the result',
				detail: 'Select [[Measure]] again. Compare the work per request.',
				cue: { kind: 'measure' },
				done: (c) => c.passed,
			},
		],
		complete: title,
		debrief: (c) =>
			(c.metrics['Correct within 200 ms (%)'] ?? 0).toFixed(1) + '% met the deadline. ' + results[id],
		finding: (c) =>
			c.metrics['Largest partition (events)'] > 30 && id === 'archive-events'
				? 'The replies are fast enough. How many events share the largest partition?'
				: 'Look at Storage work per request. Check whether the answer was complete before comparing service times.',
	};
}
const results: Record<string, string> = {
	'new-products': 'Jo can check laptop memory and still find the author of Lunar Atlas. Each category now has room for its own details. What happens when hundreds of students visit at once?',
	'product-page':
		'A single product record avoided a second lookup on each page. The cost of keeping copies accurate will matter when a supplier changes its name.',
	'supplier-edit':
		'One shared supplier record took one update. Each page now spends an extra read to get the current name.',
	'find-events':
		'Grouping by account spared Jo a search through other users. Finding the group still leaves the job of sorting it.',
	'latest-events': 'Storing events in time order let the service stop at ten. The partition itself still grows.',
	'archive-events':
		'Two small groups covered the month boundary. The extra lookup kept each partition within budget.',
	'direct-friends': 'A direct lookup skipped unrelated pairs. Jo can now find Bo and Cy quickly.',
	'mutual-friends': 'Following relationships beyond Jo’s contacts found Rae through two people.',
	'popular-friends':
		'Limiting expansion avoided most of Bo’s list. A different contact order could hide the best suggestion.',
};
export const campaigns = {
	'market-storage': campaign({
		title: 'Orbit Books becomes a marketplace',
		scene:
			'You expanded Orbit Books from books to laptops. Now independent sellers have joined. Jo follows a recommendation, checks a laptop, orders it and opens her account history.',
		path: 'Node.js routes each request. A failure interrupts checkout after the order write and before stock is reserved. Separate writes leave half an order. A transaction rolls both changes back together.',
		context: {
			title: 'Which services share a queue?',
			paragraphs: [
				'The order records belong in PostgreSQL. Requests now arrive 22 ms apart, up from one every 28 ms. Sharing it saves rent, but product and history reads then wait in the checkout queue. A separate store buys an independent queue. The exercise preloads each option and charges only for active stores.',
				'Jo knows her account number. Choose where Node.js sends each request, then inspect the chosen database. Which key groups her events? Which ordering lets you stop after ten?',
				'Products need laptop attributes. Recommendations must find Rae through Bo and Cy even with 140 extra contacts. More hops reach farther. A neighbor limit saves work but can hide a connection. PostgreSQL and MongoDB each cost $12/hr. Each other active store costs $10/hr.',
			],
		},
		promise: goals.find((g) => g.id === 'market-storage')!.objective,
		compare: ['Look for incomplete results as well as queues. Which workloads benefit from their own store?'],
		trial: {
			tool: 'app',
			field: 'orders',
			value: 'Transaction',
			instruction: 'Choose Transaction on Node.js. Check what survives an interruption.',
		},
		question: 'Which requests can afford to share a database?',
		success: 'Checkout rolled back safely and each route had enough capacity within budget.',
		finding: ({metrics}) => {
			if (metrics['Active storage ($/hr)'] > 34) return 'Which requests could share a store? Compare the lease with the queue time before moving them.';
			if (metrics['Events examined'] > 10) return 'Jo needs ten events. Compare how many rows the history lookup examines with how many it returns.';
			return 'Check the interrupted order and the recommendation in Storage work per request. If both are correct, compare service time with the slowest reply.';
		},
	}),
};
export const summaries = {
	'product-catalog': [
		'Memory belongs to one laptop model. A supplier name can belong to a hundred listings. Keeping specs with the product saved a read during the sale. Keeping the supplier separate made one edit enough to correct every page.',
		'NoSQL covers several database families. A document database like MongoDB lets books and laptops carry different fields. PostgreSQL can do that too with JSONB. Start by asking what shoppers read together and what the shop needs to change together.',
	],
	'history-store': [
		'Cassandra suits many independent streams of writes with predictable reads. Grouping by account and month bounded each group, but Jo’s latest ten sometimes needed two reads. For changing reports across accounts, SQL joins can save you from maintaining a table for each question.',
	],
	people: [
		'An indexed table was enough for a contact list. Following stored relationships saved repeated index searches as paths grew. Even a graph has to visit Bo’s neighbors. A cap saves work at the risk of missing a good suggestion.',
	],
	marketplace: [
		'Using several storage technologies is called polyglot persistence. Each can fit a different query, but each adds a lease, maintenance and another system to operate.',
	],
};
