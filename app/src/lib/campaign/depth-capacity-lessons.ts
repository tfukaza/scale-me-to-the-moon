import { lab, node, policy, type Lesson } from './lesson-design';
import type { Installation } from './equipment';
import { blogIndexOptions, blogLayouts } from './blog-schema';

function schema(board: Installation, engine: 'db' | 'mongo', indexed: boolean, copies = false) {
	node(board, 'app').settings.schemaStore = engine === 'db' ? 'PostgreSQL' : 'MongoDB';
	policy(board, 'blog-schema-design', engine, 'index', blogIndexOptions[Number(indexed)]);
	if (engine === 'mongo') policy(board, 'blog-schema-design', engine, 'layout', blogLayouts[copies ? 2 : 1]);
}

function packet(board: Installation, bandwidth: number, buffer: number, depth: number, threads: number) {
	policy(board, 'network-bandwidth', 'fiber', 'bandwidth', String(bandwidth));
	policy(board, 'send-buffer', 'fiber', 'buffer', String(buffer));
	policy(board, 'server-queue', 'app', 'depth', String(depth));
	policy(board, 'cpu-contention', 'app', 'threads', String(threads));
}

export const capacityLessons: Readonly<Record<string, Lesson>> = {
	'three-tier-blog': {
		...lab('What does the feed index cost an editor?',
			'The author feed asks for five posts in publication order. A compound index can retrieve those posts in order. Each publish also maintains an index entry on the same storage service.',
			'An editor imports 34 posts into a twelve-post archive. Sixteen readers browse during the import. Both runs use PostgreSQL tables with one author row per profile.',
			'Author feed lookup', ['Scan and sort', 'Maintain the index'], 'Publishes within 200 ms (%)',
			'The scan reads more records per author feed. Index maintenance extends the write queue, so the last editors can see slow acknowledgements even when their posts are saved correctly.',
			'Use the active publishing store’s inspector and follow a slow publish in the result.', (b,i) => schema(b, 'db', !!i)),
		comparison: [{metric:'Slowest completed publish (ms)',label:'Slowest publish',unit:' ms'}, {metric:'Author pages records examined per reply',label:'Records per author feed'}],
	},
	'blog-schema-design': {
		...lab('What does a post page need to read?',
			'PostgreSQL can join posts to the author by ID. MongoDB can store an author reference for the app to resolve, or copy the name into each post document. The copy saves a read per post view and adds work when a name changes.',
			'In each run the featured author attracts the same 180 readers. The active store indexes the five newest posts per author. Only the layout changes.',
			'Byline lookup', ['PostgreSQL join','MongoDB reference','MongoDB embedded name'], 'Post pages correct and on time (%)',
			'The shared database queue makes one extra lookup per post visible during this rush. Two products with the same data layout do comparable work in this model.',
			'Choose the publishing store on Node.js and examine its query layout. Check both post and feed deadlines.', (b,i) => schema(b,i ? 'mongo':'db',true,i===2)),
		comparison: [{metric:'Post pages records examined per reply', label:'Records per post'}, {metric:'Author pages correct and on time (%)', label:'Timely feeds',unit:'%'},{metric:'Post pages correct and on time (%)', label:'Timely posts',unit:'%'}],
	},
	'blog-author-rename': {
		...lab('When is a byline correction complete?',
			'An acknowledgement sets the point at which the editor expects later reads to show the change. Updating a single author profile and updating a copied name across 73 posts give that instant different meanings.',
			'Ada changes her name during ordinary browsing. Watch a specific older post just after confirmation. Both runs keep the copied names and the same author feed index.',
			'Copied byline', ['Confirm after profile write','Confirm after updating all copies'], 'Stale post pages',
			'Readers can see an older copied name after an early acknowledgement. Waiting for every copy spends the editor’s latency budget. References keep the update small and retain the extra lookup on reads.',
			'Compare the returned byline with the version expected at admission. The confirmation deadline and the reader’s freshness promise are separate obligations.',
			(board, choice) => {
				schema(board, 'mongo', true, true);
				policy(board, 'blog-author-rename', 'mongo', 'copies', choice ? 'Wait for copies' : 'Update copies in background');
			}),
		comparison: [{metric:'Writes per rename',label:'Changed records'}, {metric:'Stale post pages',label:'Stale bylines'}, {metric:'Rename acknowledgement (ms)',label:'Confirmation',unit:' ms'}],
	},
	'network-bandwidth': {
		...lab('Trace a paced request',
			'An 8 MB exposure needs link time before it can consume one CPU-second. Four slots absorb one group, provided the link drains them before the next group arrives.',
			'Four groups of four arrive 250 ms apart. First increase the link rate with CPU held fixed. Then keep the faster link and compare CPU capacity.',
			'Uplink MB/s · worker threads', ['32 · 16','128 · 16','128 · 2'], 'Requests completed',
			'A slow link leaves a full adapter at the next arrival. A small CPU pool can accept the whole batch and finish it late. The request receipts show which stage consumed the deadline.',
			'Compare a refused request with an admitted but late request before choosing the lease.', (b,i) => packet(b,i ? 128:32,4,16,i===2?2:16)),
		comparison: [{metric:'Rejected at adapter',label:'Send refusals'}, {metric:'Finished after deadline',label:'Late finishes'}, {metric:'Requests completed',label:'On time'}],
	},
	'server-queue': {
		...lab('Find which boundary rejects a request',
			'The adapter reserves space before transmission. The app’s admission limit applies after transmission and includes requests still executing. An upstream slot cannot stand in for a downstream slot.',
			'The same sixteen clients now send together. Compare four send slots with four app slots while keeping link rate and CPU capacity fixed.',
			'Send slots · app slots',['4 · 16','16 · 4','16 · 16'],'Rejected at server',
			'A refusal at the adapter has no server arrival time. A server refusal has one. A late request has both an admission and a completion timestamp.',
			'The board carries forward the earlier installation. Follow one missing result to the resource that handled it.', (b,i) => packet(b,128,i ? 16:4,i===1 ? 4:16,16)),
		comparison: [{metric:'Rejected at adapter',label:'Send refusals'}, {metric:'Rejected at server',label:'App refusals'}, {metric:'Requests completed',label:'On time'}],
	},
	'packet-budget': {
		...lab('Buy headroom within a lease',
			'The queue limits buy admission space. Bandwidth and CPU buy service rate. With a longer deadline, two installations can return every result at different costs.',
			'The full synchronized batch now has 3 seconds. Keep sixteen send slots, sixteen app slots and sixteen threads. Change only the link speed.',
			'Uplink speed', ['64 MB/s','128 MB/s'], 'Lease credits',
			'Both designs meet the deadline. Even the slower link leaves this lease one credit over budget. The last completion shows how much time is available to trade for another resource.',
			'Decide which capacity is worth keeping under the new ceiling. Inspect the lease breakdown and the slowest completed request.', (b,i) => packet(b,i ? 128:64,16,16,16)),
		comparison: [{metric:'Lease credits',label:'Credits'}, {metric:'Last completion (s)',label:'Last reply',unit:' s'}],
	},
};
