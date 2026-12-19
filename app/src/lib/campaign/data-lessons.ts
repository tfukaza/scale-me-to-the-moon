import { returnsActs } from './returns-acts';
import { designFor } from './data-designs';
import { lab, type Lesson, type LessonHandoff } from './lesson-design';
import type { Tool } from './equipment';

export const dataLessons: Record<string, Lesson> = {};
export const dataHandoffs: Record<string, LessonHandoff> = {};

function comparison(id: string, tool: Tool, field: string | undefined, title: string, concept: string, options: string[], metric: string, transfer: string) {
	const design = designFor.get(id);
	if (!design) throw new Error('Missing data design for ' + id);
	dataHandoffs[id] = { tool, field };
	dataLessons[id] = lab(title, concept, 'Replay the same arrivals on both designs.', title, options, metric,
		transfer, transfer, (board, choice) => { if (id==='live-move' && !choice) board.nodes.find(n=>n.tool==='app')!.settings.routing='Hash ring';
			else if (choice) design.solve(id, board); });
}

for (const act of returnsActs)
 comparison(act.id, 'app', act.field, act.title, act.story, ['Starter', 'Reference'], act.metric, act.summary);

comparison('morning-rush', 'app', 'readTraffic', 'Who serves the morning rush?',
	'The primary saves stories and answers queries. A second database can answer queries too, once the primary sends it a copy.',
	['Primary alone', 'Read replica'], 'Public reads within 200 ms (%)', 'Trace both cables. One carries changes and the other carries queries.');
comparison('old-headline', 'app', 'readTraffic', 'Which version did Rae see?',
	'A read replica can give a fast answer that predates the latest save. Rae checks the headline before the edit reaches the copy.',
	['All reads', 'Public reads'], 'Fresh editor checks', 'Compare the version Rae gets with the version she saved.');
comparison('missing-correction', 'db', 'commit', 'When is a save safe?',
	'Confirming a local save lets Rae continue right away. The copy may still be missing her work if the primary fails.',
	['Local', 'Wait for replica'], 'Confirmed on two servers', 'Compare the time of each acknowledgement with the arrival of the copy.');
comparison('broken-connection', 'app', 'disconnected', 'What if the copy cannot answer?',
	'An edit can commit on the primary even if the app never gets confirmation. Declining it before it reaches PostgreSQL gives Rae a definite answer.',
	['Accept edits', 'Pause edits'], 'Declined before commit', 'Inspect the edit between the break and repair.');
comparison('newsroom-outage', 'replica', 'promotion', 'Who takes over?',
	'A readable copy needs permission to accept writes. Before it takes over, the system must prevent the previous writer from accepting conflicting changes.',
	['Read only', 'Promote'], 'Writer recovered', 'Check the recovered version against the last save the newsroom confirmed.');

comparison('follow-link', 'app', 'linkStore', 'How soon can we print?',
	'Waiting for the studio index adds work before confirmation. A background update lets the printer start earlier.',
	['PostgreSQL', 'DynamoDB'], 'Publishes within 60 ms (%)', 'Compare confirmation speed and dashboard visibility.');
comparison('creator-links', 'app', 'linkStore', 'Can the editor verify the link immediately?',
	'The editor needs to see the code as soon as publishing succeeds.',
	['DynamoDB', 'PostgreSQL'], 'Visible at confirmation (%)', 'Check the creator index when the store confirms the write.');
comparison('split-links', 'app', undefined, 'Where do new links land?',
	'A hash turns a code into a number that selects its shard. Different shards have their own queues and can save different links at once.',
	['One shard', 'Four shards'], 'Timely publishes (%)', 'Compare the busiest shard with the others during the rush.');
comparison('big-publisher', 'app', 'buckets', 'Which queue is growing?',
	'One busy publisher can overload a single shard. Spreading that creator’s entries across buckets makes the creator page combine several lists.',
	['One bucket', 'Four buckets'], 'Peak shard queue', 'Compare work across shards and the number of shards needed for each page.');
comparison('hot-link', 'app', 'linkCache', 'What if everyone asks for one code?',
	'Every request for the same code reaches the same shard. Reusing a saved destination can spare that shard repeated lookups.',
	['Database', 'Redis first for 0.5 s'], 'Timely redirects (%)', 'Compare Redis hits, stale destinations, deadlines and the lease.');

comparison('assemble-list', 'app', 'feedMode', 'When should we build a list?',
	'Preparing a list writes one entry per follower, even for people who never open it. Building it on demand spends work only when someone visits.',
	['On publish', 'On read'], 'List writes', 'Compare background writes with the number of lookups per visit.');
comparison('prepare-list', 'app', 'feedMode', 'What changes during a reading rush?',
	'Each visitor may need stories from several writers. Preparing lists in advance moves this repeated work away from the busiest moment.',
	['On read', 'On publish'], 'Timely current lists (%)', 'Check whether the workers finish before the readers arrive.');
comparison('delivery-backlog', 'app', 'deliveryMax', 'How much work can one story create?',
	'A writer with a large audience can fill the delivery queue with a single post. Each entry takes time even if nobody checks the list.',
	['On publish', 'On read'], 'List writes', 'Compare pending work and visits that missed the deadline.');
comparison('mixed-audience', 'app', 'directAbove', 'Do all writers need the same policy?',
	'Preparing a popular writer’s story for every follower is expensive. Fetching every local writer’s stories at each visit also adds up.',
	['Overnight design', 'Revised design'], 'Timely current lists (%)', 'Compare the number of lookups with the cost of preparing lists.');

import {specs} from './storage-design';
for(const [id,[chapter,title,key,initial,value]] of Object.entries(specs)){
 comparison(id,chapter==='history-store'?'cassandra':'app',key,title,'Follow the request through the selected storage layout.',[initial,value],id==='archive-events'?'Largest partition (events)':'Correct within 200 ms (%)','Compare the records examined and the work of maintaining each design.');
}

comparison('new-filter','app','lookup','Which trailers qualify?', 'Compare the records read for a two-field search.',
	['Filter after lookup','Intersect IDs'],'Records fetched','Check the work per search.');
comparison('daily-filter','app','lookup','Jo’s daily shortlist','A composite index stores two fields together.',
	['Separate indexes','Composite index'],'Index entries read','Compare index work and maintenance.');
comparison('move-keys','app','routing','A fifth server','A stable ring limits ownership changes.',
	['Modulo','Hash ring'],'Records moved','Count how many records change hands.');
for(const id of ['balance-ring','live-move','live-growth'])
	comparison(id,'app','routing','Sharing the ranges','Preview the difference between the biggest and smallest shares.',
		[id==='live-growth'?'Modulo':'Hash ring','Virtual nodes'],'Spread (records)','Compare the planned maps before moving records.');
