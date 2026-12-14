import type { GuideContext, GuidedScript, ScriptedObjective, StoryPage } from './guided-scripts';
import type { Installation, Tool } from './equipment';
import { recipeControl } from './inspector-profiles';
import { blogIndexOptions, blogLayouts } from './blog-schema';

const index = recipeControl('blog-schema-design', 'index');
const layout = recipeControl('blog-schema-design', 'layout');
const [scan, ordered] = blogIndexOptions;
const embedded = blogLayouts[3];
const station = (tool: Tool) => (board: Installation) => board.nodes.find(n => n.tool === tool);
const indexed = (board: Installation) => station('db')(board)?.settings[index] === ordered;
const copied = (board: Installation) => station('db')(board)?.settings[layout] === embedded;
const page = (title: string, ...paragraphs: string[]): StoryPage => ({ title, paragraphs, action: 'Next' });
const measure = (id: string, title: string, detail: string, done: (c: GuideContext) => boolean): ScriptedObjective =>
	({ id, title, detail, done: c => c.passed || done(c), cue: { kind: 'measure' } });
function change(id: string, title: string, detail: string, tool: Tool, key: string, choice: string,
	done: (c: GuideContext) => boolean, ...intro: StoryPage[]): ScriptedObjective {
	return { id, title, detail, intro: intro.length ? intro : undefined, done: c => c.passed || done(c),
		cue: { kind: 'inspect', station: station(tool), point: 'policy:' + key, choice } };
}
function lesson(opening: StoryPage[], objectives: ScriptedObjective[], debrief: GuidedScript['debrief'],
	takeaways?: GuidedScript['takeaways']): GuidedScript {
	return { opening, objectives, debrief, takeaways, guideInspector: true, explainSuccess: true,
		lesson: [...opening, ...objectives.flatMap(o => o.intro ?? [])], complete: 'Check the editor’s confirmation and both kinds of page.' };
}

const archiveRows = [['4', 'Ada', 'May 4'], ['5', 'Bo', 'May 5'], ['6', 'Cy', 'May 6'], ['7', 'Ada', 'May 7']];
const archive: StoryPage[] = [
	page('Rae opens the archive',
		'You’re the backend engineer at Moonrise News, a local newspaper. Rae, your editor, wants readers to be able to find years of reporting that only exists in print.',
		'Your team has put 12 stories online. Tonight Rae will upload 34 more in one batch. A newsletter will invite readers to explore the archive.'),
	page('Will the upload slow readers down?',
		'“Could readers slow down my upload?” Rae asks. “And would they have to wait for me?”',
		'Both jobs take turns using the same database. To see where delays could creep in, you ask Rae which pages people visit.',
		'“They often tap a writer’s name to see what else they’ve written.”'),
	page('How could one tap delay Rae’s upload?',
		'A reader finishes a story about the night sky and taps Ada’s name in the [[byline]], the line that tells you who wrote the story.',
		'Ada’s [[author page]] shows up to five of her newest stories. To build that page, the database has to find the stories Ada wrote and work out which came out most recently.',
		'While it does that, Rae’s next save waits. How many stories does the database have to check just to show five?'),
	{
		...page('How do we find Ada’s latest stories?',
			'Our database, PostgreSQL, saves each story as one row in a table called posts. One way to find Ada’s stories is to check every row, keep hers and sort them by date. Checking every row is called a [[scan]].'),
		tables: {
			items: [
				{ caption: 'Four stories from the archive', headers: ['Post', 'Writer', 'Date'], rows: archiveRows },
			],
			takeaway: 'Rae can just save each new story. But every time someone opens Ada’s page, we check Bo’s and Cy’s stories too, just to find posts 7 and 4.',
		},
	},
	{
		...page('A list for each writer',
			'PostgreSQL can build a separate [[author index]] beside the posts table. Like the index in a book, it points to where each story lives.'),
		tables: {
			inside: { label: 'Inside PostgreSQL', art: 'postgresql' },
			items: [
				{ caption: 'Author index', headers: ['Writer', 'Newest first'], rows: [['Ada', '7, 4'], ['Bo', '5'], ['Cy', '6']], highlightRows: [0] },
				{ caption: 'Posts table', headers: ['Post', 'Writer', 'Date'], rows: archiveRows, highlightRows: [0, 3] },
			],
			takeaway: 'Follow Ada’s entry to posts 7 and 4. When Rae saves post 8 by Ada, PostgreSQL also updates the index. Ada’s list becomes 8, 7, 4.',
		},
	},
	{ ...page('Will the index slow Rae down?',
		'Rae will reopen one story to verify the import while 16 readers browse.',
		'At least 95% of saves must be confirmed within [[200 ms]]. The same target applies separately to correct articles and author pages.',
		'The test starts with the index on.'),
		example: { headers: ['Design', 'Save one story', 'Find Ada’s posts'], rows: [
			['No index', '6 ms', 'Scan all posts'],
			['With index', '6 + 3 ms', 'Read Ada’s list'],
		], decision: 'These times exclude waiting in line. How will the extra work on each save affect the last story in the batch?' },
		action: 'Start goal' },
];

const surge: StoryPage[] = [
	page('Rae sends the newsletter',
		'Your import worked. Over the next few weeks Rae brings the Moonrise News archive from 46 stories to 120. She’s ready to share it.',
		'Her newsletter links to stories and author pages. This time, 180 readers arrive in under a second while Rae publishes just one story, Ada’s “Observing the moon”.'),
	{ ...page('Is the index worth it now?',
		'The author index is still off after the import. Now a scan has to cover a much larger archive.',
		'Can readers still open a story quickly if the person ahead of them asks for Ada’s latest five?'),
		example: { headers: ['At Moonrise', 'New posts', 'Readers'], rows: [
			['Import', '34', '16'],
			['Newsletter', '1', '180'],
		], decision: 'When would you rather pay for an extra index update on every save?' },
	},
	{ ...page('Keep both pages fast',
		'The deadline is still [[200 ms]]. At least 95% of each kind of page must be correct and on time. Rae also needs her new story confirmed on time and must be able to reopen it.',
		'Compare “Records per author page” with “Records per article” to see the average work behind each request.'), action: 'Start goal' },
];

export const publishingScripts: Record<string, GuidedScript> = {
	'three-tier-blog': lesson(archive, [
		measure('baseline', 'Time Rae’s import', 'Select [[Measure]]. Do the readers or Rae miss the deadline?', c => !!c.measured),
		change('scan', 'Pause index upkeep', 'On PostgreSQL choose [[No author index]]. Readers can still find Ada by scanning the posts.', 'db', index, scan,
			c => !indexed(c.board),
			page('The readers were fine. Rae waited.',
				'The importer sends one story every millisecond. Across 34 saves, those extra 3 ms per index update add up to 102 ms of database work.',
				'Only four readers opened an author page. Let’s make those four requests do more work and see if that buys Rae enough time.')),

		measure('import', 'Replay the same import', 'Select [[Measure]]. Did the slowest publish improve? Check that author pages still meet their deadline.', () => false),
	], ({ metrics }) => [
		'Removing the author index sped up writes and slowed down reads of author pages. Each save took 6 ms of database work instead of 9 ms. Across 34 saves, less work piled up in the queue.',
		'The slowest save took ' + metrics['Slowest completed publish (ms)'] + ' ms, compared with 278 ms in the indexed starter. Each author page scanned an average of ' + metrics['Author pages records examined per reply'] + ' posts instead of checking at most five. All four readers still got their lists on time.',
	].join('\n\n'), [{
		subtitle: 'When should the database do the work?',
		paragraphs: [
			'Rae can [[create]] a story, [[read]] it, [[update]] a detail or [[delete]] it. Which of those happens most often? The answer helps you decide how to organize the data.',
			'Imagine logging every click on the site. If the team reads the log once a week, it may be worth keeping [[writes]] fast and sorting later. A directory people search all day might justify extra work on every edit to speed up [[reads]].',
			'What if both need to be fast? One approach is to record changes immediately and build a separate list for readers in the background. Until that list catches up, what might a reader miss?',
		],
	}]),
	'blog-schema-design': lesson(surge, [
		measure('baseline', 'Watch the author pages', 'Select [[Measure]]. How many records does one author page examine to return five stories?', c => !!c.measured),
		change('index', 'Restore the author index', 'On PostgreSQL select [[Index newest posts by author]].', 'db', index, ordered,
			c => indexed(c.board),
			page('120 checks for five stories',
				'Remember Ada’s list? With the index, PostgreSQL can go straight to her five newest posts. This time only one new story needs a place in the list.',
				'Restore the index and check both page types. Finding five posts is a different job from showing the writer’s name on one article.')),
		measure('indexed', 'Check the articles too', 'Select [[Measure]]. Look for five records per author page. What percentage of articles arrive on time?',
			c => !!c.measured && indexed(c.measured)),
		{
			id: 'byline', title: 'What makes a correction easy?',
			detail: 'Ada wants every post to show her full name. Why can Rae fix all her bylines with one edit in this design?',
			done: c => c.passed || c.answers?.byline === 1,
			cue: { kind: 'choice', answer: 1, options: ['The index stores her name', 'Her posts share one author row', 'Each post has its own copy'], explain: [
				'The index finds recent posts by writer ID. Where does the join get the name?',
				'Every post points to Ada’s row. The next join reads her updated name.',
				'Separate copies would each need an edit. Look at what the posts table stores.',
			] },
			intro: [
				page('Why are articles still late?',
					'The index cut the author page from 120 records to five. But most readers open a single article. That still takes two records. Let’s follow a reader opening post 7 to see why.',
					'PostgreSQL is a [[relational database]]. In this design, one table holds posts and another holds the writers they refer to.'),
				{
					...page('Post 7 says “1”. Who wrote it?',
						'Each writer has a unique ID, the [[primary key]] in authors. The number in author_id points to that writer. This link is called a [[foreign key]].'),
					tables: {
						items: [
							{ caption: 'posts', headers: ['id', 'author_id'], rows: [['4', '1'], ['7', '1']] },
							{ caption: 'authors', headers: ['id', 'name'], rows: [['1', 'Ada']] },
						],
						takeaway: 'Start at post 7. Follow the 1 across to the authors table. There’s Ada. Post 4 points to that very same row.',
					},
				},
				{
					...page('Let the database match the rows',
						'A SQL [[join]] does what you just did. Node.js can ask for the post and its writer in one request. PostgreSQL matches the IDs and returns the two pieces together.'),
					code: { caption: 'One query for post 7 and its byline', text: 'SELECT posts.id, authors.name\nFROM posts\nJOIN authors ON posts.author_id = authors.id\nWHERE posts.id = 7',
						takeaway: 'The reply is “7, Ada”. Keeping one name makes corrections easy. Edit Ada’s row once and the next request for either story gets the new name.' },
				},
			],
		},
		change('embed', 'Copy the byline into each post', 'On PostgreSQL choose [[Copy author name]]. Keep the index.', 'db', layout, embedded, c => copied(c.board),
            page('Why are readers still waiting?', 'The index fixed the author page. But each article still needs two records. In this exercise each takes 3 ms, and another reader arrives every 4 ms. The queue grows even with a single SQL request.'),
            { ...page('What if each article carried its own byline?', 'Keeping Ada’s name in one place is [[normalization]]. Deliberately copying it to save work on reads is [[denormalization]]. Both layouts use PostgreSQL.'),
              tables: { items: [{ caption: 'posts with a copied name', headers: ['id','author_id','author_name'], rows: [['4','1','Ada'],['7','1','Ada']] }],
              takeaway: 'Now post 7 has everything a reader needs. If Ada corrects her name, which rows will Rae need to update?' } }),
        measure('rush', 'Replay the newsletter', 'Select [[Measure]]. Look for one record per article. Can readers and Rae now meet the deadline?', () => false),
	], () => 'The index found five recent stories quickly. Copying the byline cut each post from two records to one, so readers stopped piling up. The trade-off comes on the next correction. Every copy will need the edit.'),
};
